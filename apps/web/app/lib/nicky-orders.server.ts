import type { DatabaseClient } from "@edicut/db/client";
import { getUnpaidSubscriptionByNickyRequestId, markSubscriptionPaidByNicky, type CustomerSubscription } from "./customer-subscriptions.server";
import { notifySubscriptionPaymentReceived, runMailTask } from "./mail-templates.server";
import { isNickyPaymentFullySettled, type NickyConfig } from "./nicky.server";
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
