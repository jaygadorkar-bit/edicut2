import type { DatabaseClient } from "@edicut/db/client";
import { customerSubscriptions, users, whatsappNotificationPreferences, whatsappNotificationSends, workspaceProjects } from "@edicut/db/schema";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getWhatsAppEnv, getWhatsAppSender, normalizeWhatsAppPhone, sendWhatsAppTemplate } from "./whatsapp-cloud.server";
import { isWorkspaceRecordId } from "./workspace";

const MONTHLY_MESSAGE_CAP = 1000;

type Notification = {
  kind: "subscription-payment" | "project-payment" | "review-ready";
  recordId: string;
  reviewId?: string;
};

export function getWhatsAppPreferenceAvailability(context: unknown) {
  const env = getWhatsAppEnv(context);
  return Boolean(getWhatsAppSender(env) && env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() && env.WHATSAPP_APP_SECRET?.trim());
}

export async function getWhatsAppPreference(db: DatabaseClient, userId: string) {
  const [preference] = await db.select({
    phone: whatsappNotificationPreferences.phone,
    optedOutAt: whatsappNotificationPreferences.optedOutAt,
  }).from(whatsappNotificationPreferences).where(eq(whatsappNotificationPreferences.userId, userId)).limit(1);
  return { phone: preference?.phone ?? "", enabled: Boolean(preference && !preference.optedOutAt) };
}

export async function saveWhatsAppOptIn(db: DatabaseClient, userId: string, phone: string) {
  await db.insert(whatsappNotificationPreferences).values({ userId, phone }).onConflictDoUpdate({
    target: whatsappNotificationPreferences.userId,
    set: { phone, optedInAt: sql`now()`, optedOutAt: null },
  });
}

export async function saveWhatsAppOptOut(db: DatabaseClient, userId: string) {
  await db.update(whatsappNotificationPreferences).set({ optedOutAt: sql`now()` }).where(and(
    eq(whatsappNotificationPreferences.userId, userId), isNull(whatsappNotificationPreferences.optedOutAt),
  ));
}

export async function applyWhatsAppStop(db: DatabaseClient, phone: string, timestamp: number) {
  await db.update(whatsappNotificationPreferences).set({ optedOutAt: sql`now()` }).where(and(
    eq(whatsappNotificationPreferences.phone, phone), isNull(whatsappNotificationPreferences.optedOutAt),
    gt(sql`to_timestamp(${timestamp}) + interval '1 second'`, whatsappNotificationPreferences.optedInAt),
  ));
}

export async function notifyWhatsAppEvent(db: DatabaseClient, context: unknown, event: Notification) {
  const env = getWhatsAppEnv(context);
  const isProduction = env.APP_ENV === "production" && /^https:\/\/(www\.)?edicut\.com\/?$/.test(env.APP_URL?.trim() ?? "")
    && env.NODE_ENV !== "development" && env.DEBUG_MODE !== "true";
  if (env.WHATSAPP_LIVE_ALERTS_ENABLED !== "true" || !isProduction || !getWhatsAppPreferenceAvailability(context)) return;

  const sender = getWhatsAppSender(env);
  const name = event.kind === "review-ready" ? env.WHATSAPP_REVIEW_TEMPLATE?.trim() : env.WHATSAPP_PAYMENT_TEMPLATE?.trim();
  const language = env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en_US";
  const eventId = event.reviewId ?? event.recordId;
  if (!sender || !name || !/^[a-z0-9_]{1,512}$/.test(name) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)
    || !isWorkspaceRecordId(event.recordId) || !isWorkspaceRecordId(eventId)) return;

  const eventKey = `${event.kind}:${eventId.toLowerCase()}`;
  const phone = await db.transaction(async (tx) => {
    // Serialize reservations across instances. The reservation commits before the network request.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('edicut.whatsapp_notification_sends', 0))`);
    const [recipient] = await tx.select({ phone: whatsappNotificationPreferences.phone })
      .from(whatsappNotificationPreferences)
      .innerJoin(users, eq(users.id, whatsappNotificationPreferences.userId))
      .where(and(eq(users.active, true), isNull(users.deletedAt), isNull(whatsappNotificationPreferences.optedOutAt),
        event.kind === "subscription-payment"
          ? sql`EXISTS (SELECT 1 FROM ${customerSubscriptions} s WHERE s.id = ${event.recordId} AND s.owner_id = ${users.id} AND s.status = 'paid' AND s.deleted_at IS NULL)`
          : sql`EXISTS (SELECT 1 FROM ${workspaceProjects} p WHERE p.id = ${event.recordId} AND p.owner_id = ${users.id} AND ${event.kind === "project-payment" ? sql`p.billing_status = 'paid'` : sql`p.status IN ('review', 'client_review')`})`,
      )).limit(1);
    const to = normalizeWhatsAppPhone(recipient?.phone ?? "");
    if (!to) return null;

    const [count] = await tx.select({ used: sql<number>`count(*)::int` }).from(whatsappNotificationSends)
      .where(sql`${whatsappNotificationSends.reservedAt} >= date_trunc('month', statement_timestamp(), 'UTC')`);
    if (count.used >= MONTHLY_MESSAGE_CAP) return null;

    const [reservation] = await tx.insert(whatsappNotificationSends).values({ eventKey, reservedAt: sql`statement_timestamp()` })
      .onConflictDoNothing().returning({ eventKey: whatsappNotificationSends.eventKey });
    return reservation ? to : null;
  });
  if (!phone) return;

  const reference = `${event.kind === "subscription-payment" ? "ORD" : "PRJ"}-${event.recordId.slice(0, 8).toUpperCase()}`;
  let messageId: string;
  try {
    messageId = await sendWhatsAppTemplate(sender, { to: phone, name, language, body: [reference] });
  } catch {
    // Meta could have accepted the request before the connection failed. Keep the reservation.
    await db.update(whatsappNotificationSends).set({ status: "unknown" }).where(eq(whatsappNotificationSends.eventKey, eventKey));
    console.error("WhatsApp message could not be confirmed.");
    return;
  }
  await db.update(whatsappNotificationSends).set({ messageId, status: "accepted" }).where(eq(whatsappNotificationSends.eventKey, eventKey));
}
