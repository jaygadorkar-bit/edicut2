import type { DatabaseClient } from "@edicut/db/client";
import {
  getUnpaidSubscriptionByNickyRequestId,
  listPendingNickySubscriptionsForSweep,
  markSubscriptionPaidByNicky,
  type CustomerSubscription,
} from "./customer-subscriptions.server";
import { notifySubscriptionPaymentReceived, runMailTask } from "./mail-templates.server";
import { getNickyConfig, isNickyPaymentFullySettled, type NickyConfig } from "./nicky.server";
import { queueTelegramOrderNotice } from "./telegram-notifications.server";

export async function reconcileNickyPayment(db: DatabaseClient, context: unknown, config: NickyConfig, saved: CustomerSubscription) {
  const { id, nickyPaymentRequestId: requestId, nickyPaymentRequestShortId: requestShortId, nickyAssetId: assetId, amountCents } = saved;
  if (saved.paymentProvider !== "nicky" || saved.status !== "unpaid" || saved.currency !== "USD"
    || !requestId || !requestShortId || !assetId) return false;

  if (!await isNickyPaymentFullySettled({ config, orderId: id, requestId, requestShortId, assetId, amountCents })) return false;

  const paid = await markSubscriptionPaidByNicky(db, { id, requestId, requestShortId, assetId, amountCents });
  if (paid) {
    queueTelegramOrderNotice(context as Parameters<typeof queueTelegramOrderNotice>[0], {
      orderId: id,
      kind: saved.purchaseType === "monthly" ? "subscription" : "single",
      summary: `Payment received via Nicky — ${saved.planName}`,
      amountCents,
      currency: saved.currency,
    }, db);
    await runMailTask(context, () => notifySubscriptionPaymentReceived(db, context, id));
  } else if (await getUnpaidSubscriptionByNickyRequestId(db, requestId)) {
    throw new Error("A settled Nicky payment still needs to be recorded.");
  }
  return true;
}

export async function reconcilePendingNickyPayments(db: DatabaseClient, context: unknown, limit = 20) {
  let config: NickyConfig | null;
  try {
    config = getNickyConfig(context as Parameters<typeof getNickyConfig>[0]);
  } catch {
    return { checked: 0, settled: 0, errors: 0 };
  }
  if (!config) return { checked: 0, settled: 0, errors: 0 };

  const pending = await listPendingNickySubscriptionsForSweep(db, limit);
  let settled = 0;
  let errors = 0;
  for (const order of pending) {
    try {
      if (await reconcileNickyPayment(db, context, config, order)) settled += 1;
    } catch (error) {
      errors += 1;
      console.error("Nicky scheduled reconciliation failed for order", order.id, error instanceof Error ? error.message : String(error));
    }
  }
  return { checked: pending.length, settled, errors };
}
