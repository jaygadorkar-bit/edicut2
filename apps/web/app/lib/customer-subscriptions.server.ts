import { and, desc, eq, getTableColumns, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { pgTable } from "drizzle-orm/pg-core";
import { customerSubscriptionBaseColumns, customerSubscriptions as subscriptions, users } from "@edicut/db/schema";
import type { DatabaseClient } from "@edicut/db/client";
import { hasReturnedRows } from "./db.server";
import { isWorkspaceRecordId, parseWorkspaceShareUrl } from "./workspace";
import { savedPackageAddOns } from "./package-addons";
import { resolveCountryCode } from "./checkout-contact";
import { isNickyPaymentUrl } from "./nicky";

export type CustomerSubscription = typeof subscriptions.$inferSelect;
export type SubscriptionPaymentFilter = "paid" | "unpaid";
export type AdminOrderFilter = SubscriptionPaymentFilter | "all" | "trash";
export type RestoreSubscriptionResult = "restored" | "conflict" | "unavailable";
export type SubscriptionInput = Pick<typeof subscriptions.$inferInsert, "ownerId" | "packageSlug" | "planName" | "addOns" | "country" | "phone" | "subtotalCents" | "discountCents" | "amountCents" | "couponCode" | "affiliateId" | "affiliateCode" | "affiliateCommissionBps"> & {
  purchaseType: "single" | "monthly";
};
const visible = isNull(subscriptions.deletedAt);
const NICKY_GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const NICKY_ASSET_ID_PATTERN = /^[a-z0-9._-]{1,64}$/iu;
const baseSubscriptions = pgTable("customer_subscriptions", customerSubscriptionBaseColumns());

// Postgres resolves all named columns before running a query. Reading the
// optional fields through the row allows both schema versions during rollout.
const nickyFields = {
  nickyPaymentRequestId: sql<string | null>`CASE WHEN ${subscriptions.paymentProvider} = 'nicky' THEN to_jsonb(${subscriptions})->>'nicky_payment_request_id' END`,
  nickyPaymentRequestShortId: sql<string | null>`CASE WHEN ${subscriptions.paymentProvider} = 'nicky' THEN to_jsonb(${subscriptions})->>'nicky_payment_request_short_id' END`,
  nickyAssetId: sql<string | null>`CASE WHEN ${subscriptions.paymentProvider} = 'nicky' THEN to_jsonb(${subscriptions})->>'nicky_asset_id' END`,
  nickyPaymentUrl: sql<string | null>`CASE WHEN ${subscriptions.paymentProvider} = 'nicky' THEN to_jsonb(${subscriptions})->>'nicky_payment_url' END`,
};
const subscriptionFields = { ...getTableColumns(baseSubscriptions), ...nickyFields };

export async function hasNickySubscriptionSchema(db: DatabaseClient) {
  const rows = await db.execute<{ ready: boolean }>(sql`
    SELECT count(*) = 4 AS ready FROM pg_attribute
    WHERE attrelid = to_regclass('customer_subscriptions') AND attnum > 0 AND NOT attisdropped
      AND attname IN ('nicky_payment_request_id', 'nicky_payment_request_short_id', 'nicky_asset_id', 'nicky_payment_url')
  `);
  return rows[0]?.ready === true;
}

export function isMissingCustomerSubscriptionSchema(error: unknown) {
  const seen = new Set<object>();
  let subscriptionContext = false;
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const detail = current as { code?: unknown; message?: unknown; cause?: unknown };
    const message = typeof detail.message === "string" ? detail.message : "";
    subscriptionContext ||= /customer_subscriptions/i.test(message);
    if (/customer_subscriptions/i.test(message)
      && (detail.code === "42P01" || /does not exist|undefined table|undefined column/i.test(message))) return true;
    if (detail.code === "42703" && subscriptionContext) return true;
    current = detail.cause;
  }
  return false;
}

export async function saveUnpaidSubscription(db: DatabaseClient, input: SubscriptionInput) {
  const { country, phone, ...rest } = input;
  const pricingChanged = sql`(
    ${subscriptions.subtotalCents} IS DISTINCT FROM ${rest.subtotalCents}
    OR ${subscriptions.discountCents} IS DISTINCT FROM ${rest.discountCents ?? 0}
    OR ${subscriptions.amountCents} IS DISTINCT FROM ${rest.amountCents}
    OR ${subscriptions.couponCode} IS DISTINCT FROM ${rest.couponCode ?? null}
    OR ${subscriptions.addOns} IS DISTINCT FROM ${JSON.stringify(rest.addOns ?? [])}::jsonb
  )`;
  const updateSet: Record<string, unknown> = {
    ...rest,
    manualPaymentUrl: sql`CASE WHEN ${pricingChanged} THEN NULL ELSE ${subscriptions.manualPaymentUrl} END`,
    manualPaymentLinkUpdatedAt: sql`CASE WHEN ${pricingChanged} THEN NULL ELSE ${subscriptions.manualPaymentLinkUpdatedAt} END`,
    manualPaymentEmailSentAt: sql`CASE WHEN ${pricingChanged} THEN NULL ELSE ${subscriptions.manualPaymentEmailSentAt} END`,
    updatedAt: new Date(),
  };
  if (country !== undefined && country !== null) updateSet.country = country;
  if (phone !== undefined && phone !== null) updateSet.phone = phone;
  const [saved] = await db.insert(baseSubscriptions).values(input).onConflictDoUpdate({
    target: [subscriptions.ownerId, subscriptions.packageSlug],
    targetWhere: sql`${subscriptions.status} = 'unpaid' AND ${subscriptions.deletedAt} IS NULL`,
    set: updateSet,
    setWhere: isNull(subscriptions.paymentProvider),
  }).returning(getTableColumns(baseSubscriptions));
  if (!saved) throw new Error("A payment request is already in progress.");
  return saved;
}

export async function getOwnedSubscription(db: DatabaseClient, ownerId: string, id: string, packageSlug: string) {
  if (!isWorkspaceRecordId(id)) return null;
  const [record] = await db.select(subscriptionFields).from(baseSubscriptions).where(and(
    eq(subscriptions.id, id), eq(subscriptions.ownerId, ownerId), eq(subscriptions.packageSlug, packageSlug), visible,
  )).limit(1);
  return record ?? null;
}

export async function getOwnedUnpaidSubscriptionById(db: DatabaseClient, ownerId: string, id: string) {
  if (!isWorkspaceRecordId(id)) return null;
  const [record] = await db.select(subscriptionFields).from(baseSubscriptions).where(and(
    eq(subscriptions.id, id), eq(subscriptions.ownerId, ownerId), eq(subscriptions.status, "unpaid"), visible,
  )).limit(1);
  return record ?? null;
}

export async function getUnpaidSubscriptionForPackage(db: DatabaseClient, ownerId: string, packageSlug: string) {
  const [record] = await db.select({ id: subscriptions.id, paymentProvider: subscriptions.paymentProvider }).from(subscriptions).where(and(
    eq(subscriptions.ownerId, ownerId), eq(subscriptions.packageSlug, packageSlug),
    eq(subscriptions.status, "unpaid"), visible,
  )).limit(1);
  return record ?? null;
}

export async function getUnpaidSubscriptionByNickyRequestId(db: DatabaseClient, requestId: string) {
  if (!NICKY_GUID_PATTERN.test(requestId)) return null;
  const [record] = await db.select().from(subscriptions).where(and(
    eq(subscriptions.nickyPaymentRequestId, requestId), eq(subscriptions.paymentProvider, "nicky"),
    eq(subscriptions.status, "unpaid"), visible,
  )).limit(1);
  return record ?? null;
}

export async function listPendingNickySubscriptionsForSweep(db: DatabaseClient, limit = 20) {
  const safeLimit = Math.max(1, Math.min(25, Math.trunc(limit)));
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return db.select().from(subscriptions).where(and(
    eq(subscriptions.status, "unpaid"),
    visible,
    eq(subscriptions.paymentProvider, "nicky"),
    isNotNull(subscriptions.nickyPaymentRequestId),
    isNotNull(subscriptions.nickyPaymentRequestShortId),
    isNotNull(subscriptions.nickyAssetId),
    gte(subscriptions.updatedAt, cutoff),
  )).orderBy(desc(subscriptions.updatedAt)).limit(safeLimit);
}

export async function releaseCancelledNickyPaymentRequest(
  db: DatabaseClient,
  ownerId: string,
  id: string,
  cancelledNickyRequestShortId?: string,
) {
  if (!isWorkspaceRecordId(id)) return false;
  const cancelledRequest = cancelledNickyRequestShortId && /^[a-z0-9]{3,32}$/iu.test(cancelledNickyRequestShortId)
    ? and(
      eq(subscriptions.nickyPaymentRequestShortId, cancelledNickyRequestShortId),
      isNotNull(subscriptions.nickyPaymentRequestId),
    )
    : undefined;
  const staleClaim = and(
    isNull(subscriptions.nickyPaymentRequestId),
    lte(subscriptions.updatedAt, new Date(Date.now() - 10 * 60 * 1000)),
  );
  const result = await db.update(subscriptions).set({
    paymentProvider: null,
    nickyPaymentRequestId: null,
    nickyPaymentRequestShortId: null,
    nickyAssetId: null,
    nickyPaymentUrl: null,
    updatedAt: new Date(),
  }).where(and(
    eq(subscriptions.id, id),
    eq(subscriptions.ownerId, ownerId),
    eq(subscriptions.status, "unpaid"),
    eq(subscriptions.paymentProvider, "nicky"),
    visible,
    cancelledRequest ? or(cancelledRequest, staleClaim) : staleClaim,
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function claimCryptomusInvoice(db: DatabaseClient, id: string, amountCents: number) {
  if (!isWorkspaceRecordId(id) || !Number.isSafeInteger(amountCents) || amountCents < 1) return false;
  const result = await db.update(subscriptions).set({
    paymentProvider: "cryptomus",
    manualPaymentUrl: null,
    manualPaymentLinkUpdatedAt: null,
    manualPaymentEmailSentAt: null,
    updatedAt: new Date(),
  }).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), eq(subscriptions.amountCents, amountCents),
    visible, isNull(subscriptions.paymentProvider), isNull(subscriptions.cryptomusInvoiceUuid),
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function saveCryptomusInvoice(db: DatabaseClient, input: {
  id: string;
  amountCents: number;
  invoiceUuid: string;
  paymentUrl: string;
  expiresAt: Date;
  refresh?: boolean;
}) {
  const { id, amountCents, invoiceUuid, paymentUrl, expiresAt, refresh = false } = input;
  if (!isWorkspaceRecordId(id) || !/^[0-9a-f-]{36}$/iu.test(invoiceUuid)
    || !Number.isSafeInteger(amountCents) || amountCents < 1
    || !paymentUrl.startsWith("https://pay.cryptomus.com/")
    || Number.isNaN(expiresAt.valueOf()) || expiresAt.valueOf() <= Date.now()) return false;
  const result = await db.update(subscriptions).set({
    cryptomusInvoiceUuid: invoiceUuid,
    cryptomusPaymentUrl: paymentUrl,
    cryptomusInvoiceExpiresAt: expiresAt,
    updatedAt: new Date(),
  }).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), eq(subscriptions.amountCents, amountCents),
    eq(subscriptions.paymentProvider, "cryptomus"), visible,
    refresh
      ? or(
        and(eq(subscriptions.cryptomusInvoiceUuid, invoiceUuid), lte(subscriptions.cryptomusInvoiceExpiresAt, new Date())),
        and(isNull(subscriptions.cryptomusInvoiceUuid), isNull(subscriptions.cryptomusPaymentUrl), isNull(subscriptions.cryptomusInvoiceExpiresAt), lte(subscriptions.updatedAt, new Date(Date.now() - 60 * 60 * 1000))),
      )
      : and(isNull(subscriptions.cryptomusInvoiceUuid), isNull(subscriptions.cryptomusPaymentUrl), isNull(subscriptions.cryptomusInvoiceExpiresAt)),
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function claimNickyPaymentRequest(db: DatabaseClient, id: string, amountCents: number) {
  if (!isWorkspaceRecordId(id) || !Number.isSafeInteger(amountCents) || amountCents < 1) return null;
  const now = new Date();
  const recoverableClaim = and(
    eq(subscriptions.paymentProvider, "nicky"),
    isNull(subscriptions.nickyPaymentRequestId),
    isNull(subscriptions.nickyPaymentRequestShortId),
    isNull(subscriptions.nickyAssetId),
    isNull(subscriptions.nickyPaymentUrl),
    lte(subscriptions.updatedAt, new Date(Date.now() - 10 * 60 * 1000)),
  );
  const result = await db.update(subscriptions).set({
    paymentProvider: "nicky",
    manualPaymentUrl: null,
    manualPaymentLinkUpdatedAt: null,
    manualPaymentEmailSentAt: null,
    updatedAt: now,
  }).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), eq(subscriptions.amountCents, amountCents),
    eq(subscriptions.currency, "USD"), isNull(subscriptions.manualPaymentUrl), visible,
    or(
      and(isNull(subscriptions.paymentProvider), isNull(subscriptions.cryptomusInvoiceUuid), isNull(subscriptions.nickyPaymentRequestId)),
      recoverableClaim,
    ),
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result) ? now : null;
}

export async function saveNickyPaymentRequest(db: DatabaseClient, input: {
  id: string;
  claimedAt: Date;
  amountCents: number;
  requestId: string;
  requestShortId: string;
  assetId: string;
  paymentUrl: string;
}) {
  const { id, claimedAt, amountCents, requestId, requestShortId, assetId, paymentUrl } = input;
  if (!isWorkspaceRecordId(id) || !NICKY_GUID_PATTERN.test(requestId)
    || !/^[a-z0-9]{3,32}$/iu.test(requestShortId) || !NICKY_ASSET_ID_PATTERN.test(assetId)
    || !Number.isSafeInteger(amountCents) || amountCents < 1 || !isNickyPaymentUrl(paymentUrl)) return false;
  const result = await db.update(subscriptions).set({
    nickyPaymentRequestId: requestId,
    nickyPaymentRequestShortId: requestShortId,
    nickyAssetId: assetId,
    nickyPaymentUrl: paymentUrl,
    updatedAt: new Date(),
  }).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), eq(subscriptions.amountCents, amountCents),
    eq(subscriptions.paymentProvider, "nicky"), eq(subscriptions.updatedAt, claimedAt), visible,
    isNull(subscriptions.nickyPaymentRequestId), isNull(subscriptions.nickyPaymentRequestShortId),
    isNull(subscriptions.nickyAssetId), isNull(subscriptions.nickyPaymentUrl),
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export function listCustomerSubscriptions(db: DatabaseClient, ownerId: string, page = 1, eventId?: string) {
  return db.select(subscriptionFields).from(baseSubscriptions).where(and(eq(subscriptions.ownerId, ownerId), visible, eventId ? eq(subscriptions.id, eventId) : undefined))
    .orderBy(desc(subscriptions.createdAt), desc(subscriptions.id)).limit(26).offset((page - 1) * 25);
}

export async function getLatestCustomerContact(db: DatabaseClient, ownerId: string) {
  const [contact] = await db.select({ country: subscriptions.country, phone: subscriptions.phone }).from(subscriptions)
    .where(and(eq(subscriptions.ownerId, ownerId), visible, isNotNull(subscriptions.country), isNotNull(subscriptions.phone)))
    .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.createdAt), desc(subscriptions.id)).limit(1);
  return contact ?? null;
}

export type UserBillingProfile = {
  fullName: string;
  email: string;
  country: string;
  phone: string;
  address: string;
  zipCode: string;
};

export async function getUserBillingProfile(db: DatabaseClient, userId: string): Promise<UserBillingProfile | null> {
  if (!isWorkspaceRecordId(userId) || typeof db.select !== "function") return null;
  const [profile] = await db.select({
    name: users.name,
    email: users.email,
    billingEmail: users.billingEmail,
    country: users.country,
    phone: users.phone,
    address: users.address,
    zipCode: users.zipCode,
  }).from(users).where(eq(users.id, userId)).limit(1);
  if (!profile) return null;
  return {
    fullName: profile.name ?? "",
    email: profile.billingEmail || profile.email || "",
    country: resolveCountryCode(profile.country),
    phone: profile.phone ?? "",
    address: profile.address ?? "",
    zipCode: profile.zipCode ?? "",
  };
}

export function listAdminSubscriptions(db: DatabaseClient, page = 1, status: AdminOrderFilter = "unpaid", eventId?: string, ownerId?: string) {
  const scope = status === "trash" ? isNotNull(subscriptions.deletedAt) : visible;
  const order = status === "trash"
    ? [desc(subscriptions.deletedAt), desc(subscriptions.createdAt), desc(subscriptions.id)]
    : [desc(subscriptions.createdAt), desc(subscriptions.id)];
  return db.select({ subscription: subscriptionFields, name: users.name, email: users.email,
    billingEmail: users.billingEmail, accountCountry: users.country, accountPhone: users.phone, address: users.address, zipCode: users.zipCode,
    isClient: sql<boolean>`${users.role} IN ('user','customer') AND ${users.deletedAt} IS NULL`,
  }).from(subscriptions)
    .innerJoin(users, eq(subscriptions.ownerId, users.id)).where(and(scope,
      ownerId ? eq(subscriptions.ownerId, ownerId) : undefined,
      eventId ? eq(subscriptions.id, eventId) : status === "all" || status === "trash" ? undefined : eq(subscriptions.status, status)))
    .orderBy(...order).limit(26).offset((page - 1) * 25);
}

export async function getAdminSubscriptionOrderForInvoiceEmail(db: DatabaseClient, id: string) {
  if (!isWorkspaceRecordId(id)) return null;
  const [row] = await db.select({
    subscription: subscriptionFields,
    name: users.name,
    email: users.email,
    billingEmail: users.billingEmail,
    accountCountry: users.country,
    accountPhone: users.phone,
    address: users.address,
    zipCode: users.zipCode,
  }).from(subscriptions)
    .innerJoin(users, eq(subscriptions.ownerId, users.id))
    .where(and(eq(subscriptions.id, id), visible))
    .limit(1);
  return row ?? null;
}

export async function saveAdminManualPaymentLink(db: DatabaseClient, id: string, paymentUrl: string, expectedUpdatedAt: string) {
  const expected = new Date(expectedUpdatedAt);
  const safeUrl = parseWorkspaceShareUrl(paymentUrl);
  if (!isWorkspaceRecordId(id) || !safeUrl || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  const unchanged = sql`date_trunc('milliseconds', ${subscriptions.updatedAt}) = ${expected.toISOString()}::timestamptz`;
  const now = new Date();
  const result = await db.update(subscriptions).set({
    manualPaymentUrl: safeUrl,
    manualPaymentLinkUpdatedAt: now,
    manualPaymentEmailSentAt: sql`CASE WHEN ${subscriptions.manualPaymentUrl} IS DISTINCT FROM ${safeUrl} THEN NULL ELSE ${subscriptions.manualPaymentEmailSentAt} END`,
    updatedAt: now,
  }).where(and(
    eq(subscriptions.id, id),
    eq(subscriptions.status, "unpaid"),
    isNull(subscriptions.paymentProvider),
    unchanged,
    visible,
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function clearAdminManualPaymentLink(db: DatabaseClient, id: string, expectedUpdatedAt: string) {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  const unchanged = sql`date_trunc('milliseconds', ${subscriptions.updatedAt}) = ${expected.toISOString()}::timestamptz`;
  const result = await db.update(subscriptions).set({
    manualPaymentUrl: null,
    manualPaymentLinkUpdatedAt: null,
    manualPaymentEmailSentAt: null,
    updatedAt: new Date(),
  }).where(and(
    eq(subscriptions.id, id),
    eq(subscriptions.status, "unpaid"),
    isNull(subscriptions.paymentProvider),
    unchanged,
    visible,
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function markManualPaymentEmailSent(db: DatabaseClient, id: string) {
  if (!isWorkspaceRecordId(id)) return false;
  const now = new Date();
  const result = await db.update(subscriptions).set({
    manualPaymentEmailSentAt: now,
    updatedAt: now,
  }).where(and(
    eq(subscriptions.id, id),
    eq(subscriptions.status, "unpaid"),
    isNull(subscriptions.paymentProvider),
    isNotNull(subscriptions.manualPaymentUrl),
    visible,
  )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export function listAdminSubscriptionsForExport(db: DatabaseClient, status: SubscriptionPaymentFilter | "all" = "all") {
  return db.select({ subscription: subscriptionFields, name: users.name, email: users.email }).from(subscriptions)
    .innerJoin(users, eq(subscriptions.ownerId, users.id))
    .where(status === "all" ? visible : and(visible, eq(subscriptions.status, status)))
    .orderBy(desc(subscriptions.createdAt), desc(subscriptions.id));
}

type AdminSubscriptionExportRow = { subscription: CustomerSubscription; name: string | null; email: string };

function csvCell(value: unknown) {
  const text = value instanceof Date ? value.toISOString() : String(value ?? "");
  const safeText = /^[\s\u0000-\u001F]*[=+\-@]/u.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

export function adminSubscriptionsCsv(rows: AdminSubscriptionExportRow[]) {
  const columns = [
    "Order ID", "Customer Name", "Customer Email", "Plan", "Package", "Order Type",
    "Amount", "Currency", "Payment Status", "Country Code", "Phone", "Coupon Code",
    "Add-ons", "Selected At", "Paid At",
  ];
  const records = rows.map(({ subscription: record, name, email }) => {
    const addOns = savedPackageAddOns(record.addOns).map(item => `${item.label} (${(item.amountCents / 100).toFixed(2)} ${record.currency})`).join("; ");
    return [
      record.id, name, email, record.planName, record.packageSlug, record.purchaseType,
      (record.amountCents / 100).toFixed(2), record.currency, record.status, record.country,
      record.phone, record.couponCode, addOns, record.createdAt, record.paidAt,
    ];
  });
  return `\uFEFF${[columns, ...records].map(row => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export async function deleteUnpaidSubscription(db: DatabaseClient, ownerId: string, id: string, cancelledNickyRequestShortId?: string) {
  if (!isWorkspaceRecordId(id)) return false;
  const expiredCryptomus = and(
    eq(subscriptions.paymentProvider, "cryptomus"),
    or(
      lte(subscriptions.cryptomusInvoiceExpiresAt, new Date()),
      and(isNull(subscriptions.cryptomusInvoiceExpiresAt), lte(subscriptions.updatedAt, new Date(Date.now() - 12 * 60 * 60 * 1000))),
    ),
  );
  const cancelledNicky = cancelledNickyRequestShortId && /^[a-z0-9]{3,32}$/iu.test(cancelledNickyRequestShortId)
    ? and(
      eq(subscriptions.paymentProvider, "nicky"),
      eq(subscriptions.nickyPaymentRequestShortId, cancelledNickyRequestShortId),
      isNotNull(subscriptions.nickyPaymentRequestId),
    )
    : undefined;
  const staleNickyClaim = and(
    eq(subscriptions.paymentProvider, "nicky"), isNull(nickyFields.nickyPaymentRequestId),
    lte(subscriptions.updatedAt, new Date(Date.now() - 10 * 60 * 1000)),
  );
  const result = await db.update(subscriptions).set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(subscriptions.id, id), eq(subscriptions.ownerId, ownerId), eq(subscriptions.status, "unpaid"), or(isNull(subscriptions.paymentProvider), expiredCryptomus, cancelledNicky, staleNickyClaim), visible))
    .returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function markSubscriptionPaid(db: DatabaseClient, id: string, adminId: string, expectedUpdatedAt: string) {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  // Compare at millisecond precision because JS Dates cannot retain Postgres's
  // microseconds. This guard prevents confirming a changed contact/price record.
  const unchanged = sql`date_trunc('milliseconds', ${subscriptions.updatedAt}) = ${expected.toISOString()}::timestamptz`;
  const [record] = await db.select({ couponCode: subscriptions.couponCode }).from(subscriptions).where(and(eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), unchanged, visible)).limit(1);
  if (!record) return false;
  if (record.couponCode) {
    // Redeem and record payment in one statement. A failed status transition or
    // uniqueness constraint rolls back the coupon counter as well.
    const result = await db.execute(sql`
      WITH target AS MATERIALIZED (
        SELECT * FROM customer_subscriptions WHERE id = ${id} AND status = 'unpaid' AND deleted_at IS NULL
          AND date_trunc('milliseconds', updated_at) = ${expected.toISOString()}::timestamptz FOR UPDATE
      ), redeemed AS (
        UPDATE marketing_coupons c SET redemption_count = c.redemption_count + 1, updated_at = now()
        FROM target t WHERE c.code = t.coupon_code AND c.active = true
          AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.expires_at IS NULL OR c.expires_at > now())
          AND (c.max_redemptions IS NULL OR c.redemption_count < c.max_redemptions)
          AND NOT EXISTS (SELECT 1 FROM customer_subscriptions p WHERE p.owner_id = t.owner_id AND p.coupon_code = t.coupon_code AND p.status = 'paid')
          AND NOT EXISTS (SELECT 1 FROM workspace_projects p WHERE p.owner_id = t.owner_id AND p.coupon_id = c.id)
        RETURNING c.code
      ) UPDATE customer_subscriptions s SET status = 'paid', paid_at = now(), paid_by = ${adminId}, updated_at = now()
        FROM target t, redeemed r WHERE s.id = t.id AND s.coupon_code = r.code RETURNING s.id
    `);
    return hasReturnedRows(result);
  }
  const result = await db.update(subscriptions).set({ status: "paid", paidAt: new Date(), paidBy: adminId, updatedAt: new Date() })
    .where(and(eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), isNull(subscriptions.couponCode), unchanged, visible))
    .returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function markSubscriptionPaidByCryptomus(db: DatabaseClient, input: {
  id: string;
  invoiceUuid: string;
  amountCents: number;
}) {
  const { id, invoiceUuid, amountCents } = input;
  if (!isWorkspaceRecordId(id) || !/^[0-9a-f-]{36}$/iu.test(invoiceUuid)
    || !Number.isSafeInteger(amountCents) || amountCents < 1) return false;
  const [record] = await db.select({ couponCode: subscriptions.couponCode }).from(subscriptions).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), visible,
    eq(subscriptions.paymentProvider, "cryptomus"), eq(subscriptions.cryptomusInvoiceUuid, invoiceUuid),
    eq(subscriptions.amountCents, amountCents),
  )).limit(1);
  if (!record) return false;

  if (record.couponCode) {
    const result = await db.execute(sql`
      WITH target AS MATERIALIZED (
        SELECT * FROM customer_subscriptions WHERE id = ${id} AND status = 'unpaid' AND deleted_at IS NULL
          AND payment_provider = 'cryptomus' AND cryptomus_invoice_uuid = ${invoiceUuid}
          AND amount_cents = ${amountCents} FOR UPDATE
      ), redeemed AS (
        UPDATE marketing_coupons c SET redemption_count = c.redemption_count + 1, updated_at = now()
        FROM target t WHERE c.code = t.coupon_code AND c.active = true
          AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.expires_at IS NULL OR c.expires_at > now())
          AND (c.max_redemptions IS NULL OR c.redemption_count < c.max_redemptions)
          AND NOT EXISTS (SELECT 1 FROM customer_subscriptions p WHERE p.owner_id = t.owner_id AND p.coupon_code = t.coupon_code AND p.status = 'paid')
          AND NOT EXISTS (SELECT 1 FROM workspace_projects p WHERE p.owner_id = t.owner_id AND p.coupon_id = c.id)
        RETURNING c.code
      ) UPDATE customer_subscriptions s SET status = 'paid', paid_at = now(), paid_by = NULL, updated_at = now()
        FROM target t, redeemed r WHERE s.id = t.id AND s.coupon_code = r.code RETURNING s.id
    `);
    return hasReturnedRows(result);
  }
  const result = await db.update(subscriptions).set({ status: "paid", paidAt: new Date(), paidBy: null, updatedAt: new Date() })
    .where(and(
      eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), visible,
      eq(subscriptions.paymentProvider, "cryptomus"), eq(subscriptions.cryptomusInvoiceUuid, invoiceUuid),
      eq(subscriptions.amountCents, amountCents), isNull(subscriptions.couponCode),
    )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function markSubscriptionPaidByNicky(db: DatabaseClient, input: {
  id: string;
  requestId: string;
  requestShortId: string;
  assetId: string;
  amountCents: number;
}) {
  const { id, requestId, requestShortId, assetId, amountCents } = input;
  if (!isWorkspaceRecordId(id) || !NICKY_GUID_PATTERN.test(requestId)
    || !/^[a-z0-9]{3,32}$/iu.test(requestShortId) || !NICKY_ASSET_ID_PATTERN.test(assetId)
    || !Number.isSafeInteger(amountCents) || amountCents < 1) return false;
  const [record] = await db.select().from(subscriptions).where(and(
    eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), visible,
    eq(subscriptions.paymentProvider, "nicky"), eq(subscriptions.nickyPaymentRequestId, requestId),
    eq(subscriptions.nickyPaymentRequestShortId, requestShortId), eq(subscriptions.nickyAssetId, assetId),
    eq(subscriptions.amountCents, amountCents),
  )).limit(1);
  if (!record) return false;

  if (record.couponCode) {
    const result = await db.execute(sql`
      WITH target AS MATERIALIZED (
        SELECT * FROM customer_subscriptions WHERE id = ${id} AND status = 'unpaid' AND deleted_at IS NULL
          AND payment_provider = 'nicky' AND nicky_payment_request_id = ${requestId}
          AND nicky_payment_request_short_id = ${requestShortId} AND nicky_asset_id = ${assetId}
          AND amount_cents = ${amountCents} AND currency = 'USD' FOR UPDATE
      ), redeemed AS (
        -- The customer has already paid the saved price. Later coupon edits
        -- affect new quotes and must not leave those funds unrecorded.
        UPDATE marketing_coupons c SET redemption_count = c.redemption_count + 1, updated_at = now()
        FROM target t WHERE c.code = t.coupon_code
      ) UPDATE customer_subscriptions s SET status = 'paid', paid_at = now(), paid_by = NULL, updated_at = now()
        FROM target t WHERE s.id = t.id RETURNING s.id
    `);
    return hasReturnedRows(result);
  }
  const result = await db.update(subscriptions).set({ status: "paid", paidAt: new Date(), paidBy: null, updatedAt: new Date() })
    .where(and(
      eq(subscriptions.id, id), eq(subscriptions.status, "unpaid"), visible,
      eq(subscriptions.paymentProvider, "nicky"), eq(subscriptions.nickyPaymentRequestId, requestId),
      eq(subscriptions.nickyPaymentRequestShortId, requestShortId), eq(subscriptions.nickyAssetId, assetId),
      eq(subscriptions.amountCents, amountCents), eq(subscriptions.currency, "USD"), isNull(subscriptions.couponCode),
    )).returning({ id: subscriptions.id });
  return hasReturnedRows(result);
}

export async function markSubscriptionUnpaid(db: DatabaseClient, id: string, expectedUpdatedAt: string) {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  // Lock the purchase and balance before checking for project work. Project
  // creation takes these locks in the same order, so a concurrent reservation
  // cannot slip between the safety check and this status change.
  const result = await db.execute(sql`
    WITH target AS MATERIALIZED (
      SELECT s.id, s.coupon_code FROM customer_subscriptions s
      WHERE s.id = ${id} AND s.status = 'paid' AND s.deleted_at IS NULL AND (s.payment_provider IS NULL OR s.paid_by IS NOT NULL)
        AND date_trunc('milliseconds', s.updated_at) = ${expected.toISOString()}::timestamptz
      FOR UPDATE OF s
    ), locked_entitlements AS MATERIALIZED (
      SELECT e.subscription_id, e.used_units FROM purchase_entitlements e
      JOIN target t ON t.id = e.subscription_id FOR UPDATE OF e
    ), released AS (
      UPDATE marketing_coupons c SET redemption_count = c.redemption_count - 1, updated_at = now()
      FROM target t WHERE c.code = t.coupon_code AND t.coupon_code IS NOT NULL AND c.redemption_count > 0
        AND NOT EXISTS (SELECT 1 FROM locked_entitlements e WHERE e.used_units > 0)
        AND NOT EXISTS (SELECT 1 FROM project_intakes p WHERE p.subscription_id = t.id)
      RETURNING c.code
    ), changed AS (
      UPDATE customer_subscriptions s SET status = 'unpaid', paid_at = NULL, paid_by = NULL, updated_at = now()
      FROM target t WHERE s.id = t.id
        AND NOT EXISTS (SELECT 1 FROM locked_entitlements e WHERE e.used_units > 0)
        AND NOT EXISTS (SELECT 1 FROM project_intakes p WHERE p.subscription_id = t.id)
        AND (t.coupon_code IS NULL OR EXISTS (SELECT 1 FROM released r WHERE r.code = t.coupon_code))
      RETURNING s.id
    ) SELECT id FROM changed
  `);
  return hasReturnedRows(result);
}

export async function deleteAdminSubscription(db: DatabaseClient, id: string, expectedUpdatedAt: string, cancelledNickyRequestShortId?: string) {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  const safeCancelledNickyShortId = cancelledNickyRequestShortId && /^[a-z0-9]{3,32}$/iu.test(cancelledNickyRequestShortId)
    ? cancelledNickyRequestShortId
    : null;
  // Keep the record in Trash for restore/audit history and allow expired
  // unpaid Cryptomus invoices to be trashed too. Paid coupon redemptions
  // are released only when the soft delete can safely remove customer access.
  const result = await db.execute(sql`
    WITH target AS MATERIALIZED (
      SELECT s.id, s.status, s.coupon_code FROM customer_subscriptions s
      WHERE s.id = ${id} AND s.deleted_at IS NULL
        AND (
          s.payment_provider IS NULL OR (
            s.status = 'unpaid' AND s.payment_provider = 'cryptomus' AND (
              s.cryptomus_invoice_expires_at <= now()
              OR (s.cryptomus_invoice_expires_at IS NULL AND s.updated_at <= now() - interval '12 hours')
            )
          ) OR (
            s.status = 'unpaid' AND s.payment_provider = 'nicky' AND (
              (to_jsonb(s)->>'nicky_payment_request_short_id' = ${safeCancelledNickyShortId})
              OR (to_jsonb(s)->>'nicky_payment_request_id' IS NULL AND s.updated_at <= now() - interval '10 minutes')
            )
          )
        )
        AND date_trunc('milliseconds', s.updated_at) = ${expected.toISOString()}::timestamptz
      FOR UPDATE OF s
    ), locked_entitlements AS MATERIALIZED (
      SELECT e.subscription_id, e.used_units FROM purchase_entitlements e
      JOIN target t ON t.id = e.subscription_id FOR UPDATE OF e
    ), released AS (
      UPDATE marketing_coupons c SET redemption_count = c.redemption_count - 1, updated_at = now()
      FROM target t WHERE t.status = 'paid' AND c.code = t.coupon_code AND t.coupon_code IS NOT NULL AND c.redemption_count > 0
        AND NOT EXISTS (SELECT 1 FROM locked_entitlements e WHERE e.used_units > 0)
        AND NOT EXISTS (SELECT 1 FROM project_intakes p WHERE p.subscription_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM affiliate_payout_items a WHERE a.source_type = 'subscription' AND a.source_id = t.id)
      RETURNING c.code
    ), changed AS (
      UPDATE customer_subscriptions s SET status = 'unpaid', paid_at = NULL, paid_by = NULL, deleted_at = now(), updated_at = now()
      FROM target t WHERE s.id = t.id
        AND NOT EXISTS (SELECT 1 FROM locked_entitlements e WHERE e.used_units > 0)
        AND NOT EXISTS (SELECT 1 FROM project_intakes p WHERE p.subscription_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM affiliate_payout_items a WHERE a.source_type = 'subscription' AND a.source_id = t.id)
        AND (t.status = 'unpaid' OR t.coupon_code IS NULL OR EXISTS (SELECT 1 FROM released r WHERE r.code = t.coupon_code))
      RETURNING s.id
    ) SELECT id FROM changed
  `);
  return hasReturnedRows(result);
}

function isUniqueConstraintError(error: unknown) {
  let current: unknown = error;
  while (current && typeof current === "object") {
    if ("code" in current && (current as { code?: unknown }).code === "23505") {
      return true;
    }
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export async function restoreAdminSubscription(db: DatabaseClient, id: string, expectedUpdatedAt: string): Promise<RestoreSubscriptionResult> {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) {
    return "unavailable";
  }
  try {
    const result = await db.execute(sql`
      WITH target AS MATERIALIZED (
      SELECT s.id, s.owner_id, s.package_slug FROM customer_subscriptions s
        WHERE s.id = ${id} AND s.deleted_at IS NOT NULL AND s.status = 'unpaid'
          AND s.payment_provider IS DISTINCT FROM 'nicky'
          AND date_trunc('milliseconds', s.updated_at) = ${expected.toISOString()}::timestamptz
        FOR UPDATE OF s
      ), changed AS (
        UPDATE customer_subscriptions s SET deleted_at = NULL, updated_at = now()
        FROM target t
        WHERE s.id = t.id
          AND NOT EXISTS (
            SELECT 1 FROM customer_subscriptions active
            WHERE active.owner_id = t.owner_id
              AND active.package_slug = t.package_slug
              AND active.status = 'unpaid'
              AND active.deleted_at IS NULL
              AND active.id <> t.id
          )
        RETURNING s.id
      ) SELECT id FROM changed
    `);
    if (hasReturnedRows(result)) return "restored";
    const [existing] = await db
      .select({ id: subscriptions.id, deletedAt: subscriptions.deletedAt, updatedAt: subscriptions.updatedAt, paymentProvider: subscriptions.paymentProvider })
      .from(subscriptions)
      .where(eq(subscriptions.id, id))
      .limit(1);
    if (
      existing?.deletedAt && existing.paymentProvider !== "nicky" &&
      new Date(existing.updatedAt).getTime() === expected.getTime()
    ) {
      return "conflict";
    }
    return "unavailable";
  } catch (error) {
    if (isUniqueConstraintError(error)) return "conflict";
    throw error;
  }
}

export async function permanentlyDeleteAdminSubscription(db: DatabaseClient, id: string, expectedUpdatedAt: string) {
  const expected = new Date(expectedUpdatedAt);
  if (!isWorkspaceRecordId(id) || Number.isNaN(expected.valueOf()) || expected.toISOString() !== expectedUpdatedAt) return false;
  return db.transaction(async (tx) => {
    const eligible = await tx.execute(sql`
      WITH target AS MATERIALIZED (
        SELECT s.id FROM customer_subscriptions s
        WHERE s.id = ${id} AND s.deleted_at IS NOT NULL AND s.status = 'unpaid'
          AND date_trunc('milliseconds', s.updated_at) = ${expected.toISOString()}::timestamptz
        FOR UPDATE OF s
      ), locked_entitlements AS MATERIALIZED (
        SELECT e.subscription_id, e.used_units FROM purchase_entitlements e
        JOIN target t ON t.id = e.subscription_id FOR UPDATE OF e
      )
      SELECT t.id FROM target t
      WHERE NOT EXISTS (SELECT 1 FROM locked_entitlements e WHERE e.used_units > 0)
        AND NOT EXISTS (SELECT 1 FROM project_intakes p WHERE p.subscription_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM affiliate_payout_items a WHERE a.source_type = 'subscription' AND a.source_id = t.id)
    `);
    if (!hasReturnedRows(eligible)) return false;

    await tx.execute(sql`
      DELETE FROM purchase_entitlements
      WHERE subscription_id = ${id} AND used_units = 0
    `);
    const deleted = await tx.execute(sql`
      DELETE FROM customer_subscriptions
      WHERE id = ${id} AND deleted_at IS NOT NULL AND status = 'unpaid'
      RETURNING id
    `);
    return hasReturnedRows(deleted);
  });
}

// Mutating browser requests must originate on this site. Form submissions from
// older clients without an Origin still honor Fetch Metadata when present.
export { isSameSiteMutation } from "./mutation-request.server";

export async function readSubscriptionForm(request: Request, maximumBytes: number): Promise<FormData | null> {
  if (request.method !== "POST" || !request.headers.get("Content-Type")?.toLowerCase().startsWith("application/x-www-form-urlencoded") || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumBytes) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const form = new FormData();
    for (const [key, value] of new URLSearchParams(text)) form.append(key, value);
    return form;
  } finally { reader.releaseLock(); }
}

export function subscriptionPage(request: Request) {
  const value = new URL(request.url).searchParams.get("page") ?? "1";
  return /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
}

export function subscriptionPaymentFilter(request: Request): SubscriptionPaymentFilter {
  return new URL(request.url).searchParams.get("status") === "paid" ? "paid" : "unpaid";
}
