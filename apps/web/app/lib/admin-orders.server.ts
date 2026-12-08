import type { DatabaseClient } from "@edicut/db/client";
import { customerSubscriptions } from "@edicut/db/schema";
import { eq, sql } from "drizzle-orm";
import { getPageWithinRange } from "./admin-data-requirements";
import {
  clearAdminManualPaymentLink,
  deleteAdminSubscription,
  getAdminSubscriptionOrderForInvoiceEmail,
  listAdminSubscriptions,
  markManualPaymentEmailSent,
  markSubscriptionPaid,
  markSubscriptionUnpaid,
  permanentlyDeleteAdminSubscription,
  restoreAdminSubscription,
  saveAdminManualPaymentLink,
} from "./customer-subscriptions.server";
import {
  sendOrderInvoiceEmail,
  sendPaymentReceivedEmail,
} from "./order-invoice-email.server";
import { DEFAULT_MAIL_TEMPLATES } from "./mail-templates";
import {
  getMailTemplates,
  notifyOrderCancelledEvent,
  notifySubscriptionPaymentReceived,
  runMailTask,
} from "./mail-templates.server";
import { consumeUsageLimit } from "./usage-protection.server";
import { isWorkspaceRecordId, parseWorkspaceShareUrl } from "./workspace";
import { isAdminRole } from "./session.server";
import { notifyChatAccessChange } from "./chat-realtime.server";
import type { LoaderFunctionArgs } from "react-router";
import { cancelUnpaidNickyPaymentRequest, getNickyConfig } from "./nicky.server";
import { reconcileNickyPayment } from "./nicky-orders.server";

export const ADMIN_ORDER_PAGE_SIZE = 25;
export async function loadAdminOrders(
  db: DatabaseClient,
  request: Request,
  ownerId?: string,
) {
  const params = new URL(request.url).searchParams;
  const eventId = params.get("event") || undefined;
  if (
    (eventId && !isWorkspaceRecordId(eventId)) ||
    (ownerId && !isWorkspaceRecordId(ownerId))
  )
    throw new Response("Order not found.", { status: 404 });
  const rawStatus = params.get("status");
  const status =
    rawStatus === "paid"
      ? "paid"
      : rawStatus === "unpaid"
        ? "unpaid"
        : rawStatus === "trash"
          ? "trash"
          : "all";
  const [summaryRow = { total: 0, paid: 0, unpaid: 0, trashed: 0 }] = await db
    .select({
      total:
        sql<number>`count(*) FILTER (WHERE ${customerSubscriptions.deletedAt} IS NULL)`.mapWith(
          Number,
        ),
      paid: sql<number>`count(*) FILTER (WHERE ${customerSubscriptions.deletedAt} IS NULL AND ${customerSubscriptions.status} = 'paid')`.mapWith(
        Number,
      ),
      unpaid:
        sql<number>`count(*) FILTER (WHERE ${customerSubscriptions.deletedAt} IS NULL AND ${customerSubscriptions.status} = 'unpaid')`.mapWith(
          Number,
        ),
      trashed:
        sql<number>`count(*) FILTER (WHERE ${customerSubscriptions.deletedAt} IS NOT NULL)`.mapWith(
          Number,
        ),
    })
    .from(customerSubscriptions)
    .where(ownerId ? eq(customerSubscriptions.ownerId, ownerId) : undefined);
  const summary = {
    total: summaryRow.total,
    paid: summaryRow.paid,
    unpaid: summaryRow.unpaid,
    trashed: summaryRow.trashed ?? 0,
  };
  const total =
    status === "paid"
      ? summary.paid
      : status === "unpaid"
        ? summary.unpaid
        : status === "trash"
          ? summary.trashed
          : summary.total;
  const requestedPage = Math.min(
    100_000,
    Math.max(
      1,
      Number.parseInt(params.get(ownerId ? "orderPage" : "page") || "1", 10) ||
        1,
    ),
  );
  const page = eventId
    ? 1
    : getPageWithinRange(
        requestedPage,
        Math.ceil(total / ADMIN_ORDER_PAGE_SIZE),
      );
  const records = await listAdminSubscriptions(
    db,
    page,
    status,
    eventId,
    ownerId,
  );
  return {
    records: records.slice(0, ADMIN_ORDER_PAGE_SIZE),
    summary,
    page,
    status,
    eventId: eventId ?? null,
    ownerId: ownerId ?? null,
    hasNext: !eventId && records.length > ADMIN_ORDER_PAGE_SIZE,
  };
}

function resolveOrderEmailContext(
  order: NonNullable<Awaited<ReturnType<typeof getAdminSubscriptionOrderForInvoiceEmail>>>,
) {
  const recipientEmail = (order.billingEmail || order.email || "").trim().toLowerCase();
  if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    return null;
  }
  return {
    recipientEmail,
    baseInput: {
      orderId: order.subscription.id,
      recipientEmail,
      customerName: order.name,
      accountEmail: order.email,
      billingEmail: order.billingEmail,
      country: order.subscription.country || order.accountCountry,
      phone: order.subscription.phone || order.accountPhone,
      address: order.address,
      zipCode: order.zipCode,
      planName: order.subscription.planName,
      purchaseType: order.subscription.purchaseType,
      addOns: order.subscription.addOns,
      subtotalCents: order.subscription.subtotalCents,
      discountCents: order.subscription.discountCents,
      amountCents: order.subscription.amountCents,
      currency: order.subscription.currency,
      couponCode: order.subscription.couponCode,
      createdAt: order.subscription.createdAt,
    },
  };
}

async function checkOrderEmailRateLimit(
  context: LoaderFunctionArgs["context"],
  adminId: string,
  request?: Request,
) {
  if (!request) return null;
  const emailLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "EMAIL_SEND_LIMITER",
    key: `admin-order-email:${adminId}`,
    localLimit: 10,
    localPeriodSeconds: 60,
  });
  if (emailLimit !== "allowed") {
    return {
      error:
        emailLimit === "limited"
          ? "Order emails are limited to ten per minute. Wait a minute and try again."
          : "Email usage protection is temporarily unavailable. Please try again shortly.",
    };
  }
  return null;
}

type AdminOrderMutationResult =
  | { error: string; success?: undefined; warning?: undefined }
  | { success: string; warning?: string; error?: undefined };

export async function mutateAdminOrder(
  db: DatabaseClient,
  context: LoaderFunctionArgs["context"],
  admin: { id: string; role: string; active: boolean },
  form: FormData,
  request?: Request,
): Promise<AdminOrderMutationResult> {
  if (!admin.active || !isAdminRole(admin.role))
    throw new Response("Permission denied", { status: 403 });
  const intent = String(form.get("intent") || ""),
    subscriptionId = String(form.get("subscriptionId") || ""),
    expectedUpdatedAt = String(form.get("expectedUpdatedAt") || "");
  try {
    let updated: boolean, success: string, error: string;
    if (intent === "mark-paid") {
      updated = await markSubscriptionPaid(
        db,
        subscriptionId,
        admin.id,
        expectedUpdatedAt,
      );
      success = "Payment recorded for this order.";
      error =
        "This order changed, was already paid or removed, or its coupon is no longer available. Refresh and check its status.";
      if (updated) {
        await runMailTask(context, () =>
          notifySubscriptionPaymentReceived(db, context, subscriptionId),
        );
      }
    } else if (intent === "mark-unpaid") {
      updated = await markSubscriptionUnpaid(
        db,
        subscriptionId,
        expectedUpdatedAt,
      );
      success = "Order marked unpaid. Paid access has been removed.";
      error =
        "This order changed or has already been used for project work. Refresh and review its activity before changing payment status.";
      if (updated) {
        await runMailTask(context, () =>
          notifyOrderCancelledEvent(db, context, {
            subscriptionId,
            reason: "Marked unpaid by administrator",
          }),
        );
      }
    } else if (intent === "reconcile-nicky-payment") {
      const selected = await getAdminSubscriptionOrderForInvoiceEmail(db, subscriptionId);
      const selectedRecord = selected?.subscription;
      if (!selectedRecord || selectedRecord.paymentProvider !== "nicky") {
        return { error: "This order is not linked to a Nicky payment request." };
      }
      if (selectedRecord.status === "paid") {
        return { success: "Payment is already recorded for this order." };
      }
      if (!selectedRecord.nickyPaymentRequestId || !selectedRecord.nickyPaymentRequestShortId || !selectedRecord.nickyAssetId) {
        return { error: "This order does not have a saved Nicky payment link yet." };
      }
      const config = getNickyConfig(context);
      if (!config) {
        return { error: "Nicky payment settings are not configured on this environment." };
      }
      const settled = await reconcileNickyPayment(db, context, config, selectedRecord);
      if (!settled) {
        return { success: "Checked Nicky: payment is still pending." };
      }
      updated = true;
      success = "Nicky confirmed settlement and payment has been recorded.";
      error = "This order could not be reconciled.";
    } else if (intent === "delete-purchase") {
      const selected = await getAdminSubscriptionOrderForInvoiceEmail(db, subscriptionId);
      const selectedRecord = selected?.subscription;
      let cancelledNickyRequestShortId: string | undefined;
      if (selectedRecord?.status === "unpaid" && selectedRecord.paymentProvider === "nicky" && selectedRecord.nickyPaymentRequestId && selectedRecord.nickyPaymentRequestShortId && selectedRecord.nickyAssetId) {
        if (new Date(selectedRecord.updatedAt).toISOString() !== expectedUpdatedAt) {
          return { error: "This order changed. Refresh and check its status before canceling the payment request." };
        }
        const config = getNickyConfig(context);
        if (!config || !await cancelUnpaidNickyPaymentRequest({
          config, orderId: selectedRecord.id, requestId: selectedRecord.nickyPaymentRequestId,
          requestShortId: selectedRecord.nickyPaymentRequestShortId, assetId: selectedRecord.nickyAssetId,
          amountCents: selectedRecord.amountCents,
        })) {
          return { error: "This Nicky request could not be canceled. Check its payment history before trying again." };
        }
        cancelledNickyRequestShortId = selectedRecord.nickyPaymentRequestShortId;
      }
      updated = await deleteAdminSubscription(db, subscriptionId, expectedUpdatedAt, cancelledNickyRequestShortId);
      success = "Order moved to trash and removed from the client's portal.";
      error =
        "This order changed, has an active payment request, has reserved affiliate payouts, or has already been used for project work.";
      if (updated) {
        await runMailTask(context, () =>
          notifyOrderCancelledEvent(db, context, {
            subscriptionId,
            reason: "Order cancelled and removed from active billing",
          }),
        );
      }
    } else if (intent === "restore-purchase") {
      const outcome = await restoreAdminSubscription(
        db,
        subscriptionId,
        expectedUpdatedAt,
      );
      if (outcome === "conflict") {
        return {
          error:
            "This client already has another active unpaid order for the same package. Delete or trash the newer duplicate before restoring this order.",
        };
      }
      updated = outcome === "restored";
      success = "Order restored to active orders and the client's portal.";
      error =
        "This order changed or is no longer in trash. Refresh and check its status.";
    } else if (intent === "permanently-delete-purchase") {
      updated = await permanentlyDeleteAdminSubscription(
        db,
        subscriptionId,
        expectedUpdatedAt,
      );
      success = "Order permanently deleted.";
      error =
        "This order changed, is no longer in trash, or is linked to project work or affiliate payouts and cannot be permanently deleted.";
    } else if (intent === "save-payment-link") {
      const paymentUrl = parseWorkspaceShareUrl(String(form.get("paymentUrl") || ""));
      if (!paymentUrl) {
        return { error: "Paste a valid HTTPS payment link (https://...)." };
      }
      updated = await saveAdminManualPaymentLink(
        db,
        subscriptionId,
        paymentUrl,
        expectedUpdatedAt,
      );
      success = "Payment link saved. You can now send the invoice email notification.";
      error =
        "This order changed, uses Cryptomus, or is no longer unpaid. Refresh and check its status.";
    } else if (intent === "clear-payment-link") {
      updated = await clearAdminManualPaymentLink(
        db,
        subscriptionId,
        expectedUpdatedAt,
      );
      success = "Manual payment link removed from this order.";
      error =
        "This order changed, uses Cryptomus, or is no longer unpaid. Refresh and check its status.";
    } else if (intent === "send-payment-link-email") {
      const rateLimitError = await checkOrderEmailRateLimit(context, admin.id, request);
      if (rateLimitError) return rateLimitError;

      const order = await getAdminSubscriptionOrderForInvoiceEmail(db, subscriptionId);
      if (!order || order.subscription.status !== "unpaid" || order.subscription.paymentProvider !== null) {
        return {
          error:
            "This order could not be found, uses Cryptomus, or is already paid. Refresh and check its status.",
        };
      }

      const rawInputUrl = String(form.get("paymentUrl") || "").trim();
      const submittedUrl = rawInputUrl ? parseWorkspaceShareUrl(rawInputUrl) : null;
      if (rawInputUrl && !submittedUrl) {
        return { error: "Paste a valid HTTPS payment link (https://...) before sending the email." };
      }
      const effectiveUrl = submittedUrl || order.subscription.manualPaymentUrl;
      if (!effectiveUrl) {
        return { error: "Paste and save a valid HTTPS payment link before sending the invoice email." };
      }

      const resolvedEmail = resolveOrderEmailContext(order);
      if (!resolvedEmail) {
        return { error: "Customer does not have a valid email address on file." };
      }

      if (effectiveUrl !== order.subscription.manualPaymentUrl) {
        const saved = await saveAdminManualPaymentLink(
          db,
          subscriptionId,
          effectiveUrl,
          expectedUpdatedAt,
        );
        if (!saved) {
          return {
            error:
              "This order changed before the payment link could be saved. Refresh and try again.",
          };
        }
      }

      const mailTemplates = await getMailTemplates(db, context as never).catch(() => DEFAULT_MAIL_TEMPLATES);
      if (!mailTemplates.invoice_sent.enabled) {
        return {
          error:
            "Invoice sent emails are currently turned off in Mail Templates. Enable the Invoice sent event to send this email.",
        };
      }

      try {
        await sendOrderInvoiceEmail(context, {
          ...resolvedEmail.baseInput,
          paymentUrl: effectiveUrl,
          template: mailTemplates.invoice_sent,
        });
      } catch (emailError) {
        console.error("Failed to send order invoice email:", emailError);
        const detail =
          emailError instanceof Error ? emailError.message : "Failed to send invoice email.";
        return {
          error: `Payment link is saved, but the invoice email could not be sent: ${detail}`,
        };
      }

      updated = await markManualPaymentEmailSent(db, subscriptionId);
      success = `Invoice with payment link emailed to ${resolvedEmail.recipientEmail}.`;
      error =
        "The invoice email was sent, but the order timestamp could not be updated. Refresh to confirm.";
    } else if (intent === "send-payment-confirmation-email") {
      const rateLimitError = await checkOrderEmailRateLimit(context, admin.id, request);
      if (rateLimitError) return rateLimitError;

      const order = await getAdminSubscriptionOrderForInvoiceEmail(db, subscriptionId);
      if (!order || order.subscription.status !== "paid") {
        return {
          error:
            "This order could not be found, is in trash, or is not marked as paid yet. Refresh and check its status.",
        };
      }

      const resolvedEmail = resolveOrderEmailContext(order);
      if (!resolvedEmail) {
        return { error: "Customer does not have a valid email address on file." };
      }

      const mailTemplates = await getMailTemplates(db, context as never).catch(() => DEFAULT_MAIL_TEMPLATES);
      if (!mailTemplates.payment_received.enabled) {
        return {
          error:
            "Payment received emails are currently turned off in Mail Templates. Enable the Payment received event to send this email.",
        };
      }

      try {
        await sendPaymentReceivedEmail(context, {
          ...resolvedEmail.baseInput,
          paidAt: order.subscription.paidAt,
          template: mailTemplates.payment_received,
        });
      } catch (emailError) {
        console.error("Failed to send payment confirmation email:", emailError);
        const detail =
          emailError instanceof Error ? emailError.message : "Failed to send payment confirmation email.";
        return {
          error: `Payment confirmation email could not be sent: ${detail}`,
        };
      }

      return {
        success: `Payment received confirmation emailed to ${resolvedEmail.recipientEmail}.`,
      };
    } else return { error: "This order action is not available." };
    if (!updated) return { error };
    try {
      await notifyChatAccessChange(db, context, { subscriptionId });
    } catch {
      return {
        success,
        warning:
          "The order is saved. Live access notifications could not be delivered; refresh the affected workspace.",
      };
    }
    return { success };
  } catch {
    console.error("Unable to update admin order");
    return { error: "This order could not be updated. Refresh and try again." };
  }
}
