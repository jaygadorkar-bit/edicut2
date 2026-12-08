import { relations, sql } from "drizzle-orm";
import type { CustomQuoteOptions } from "@edicut/shared/contracts/custom-quotes";
import {
  boolean,
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  sessionVersion: uuid("session_version").defaultRandom().notNull(),
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull(),
  name: text("name"),
  phone: varchar("phone", { length: 32 }),
  country: varchar("country", { length: 120 }),
  billingEmail: varchar("billing_email", { length: 254 }),
  address: varchar("address", { length: 300 }),
  zipCode: varchar("zip_code", { length: 32 }),
  profileImageUrl: text("profile_image_url"),
  passwordHash: text("password_hash"),
  role: text("role").notNull().default("user"),
  active: boolean("active").notNull().default(true),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const adminUsers = pgTable("admin_users", {
  sessionVersion: uuid("session_version").defaultRandom().notNull(),
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  phone: varchar("phone", { length: 32 }),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappNotificationPreferences = pgTable("whatsapp_notification_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  phone: varchar("phone", { length: 16 }).notNull(),
  optedInAt: timestamp("opted_in_at", { withTimezone: true }).defaultNow().notNull(),
  optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
}, table => [
  check("whatsapp_notification_preferences_phone_check", sql`${table.phone} ~ '^[+][1-9][0-9]{6,14}$'`),
  index("whatsapp_notification_preferences_phone_idx").on(table.phone).where(sql`${table.optedOutAt} IS NULL`),
]).enableRLS();

export const whatsappNotificationSends = pgTable("whatsapp_notification_sends", {
  eventKey: varchar("event_key", { length: 90 }).primaryKey(),
  reservedAt: timestamp("reserved_at", { withTimezone: true }).defaultNow().notNull(),
  messageId: varchar("message_id", { length: 255 }),
  status: varchar("status", { length: 12 }).notNull().default("reserved"),
}, table => [
  check("whatsapp_notification_sends_status_check", sql`${table.status} IN ('reserved', 'accepted', 'unknown')`),
  index("whatsapp_notification_sends_reserved_at_idx").on(table.reservedAt),
]).enableRLS();

/** Per-admin read state for admin workspace events, keyed by event and viewer. */
export const adminWorkspaceEventReads = pgTable("admin_workspace_event_reads", {
  eventId: varchar("event_id", { length: 180 }).notNull(),
  isRead: boolean("is_read").notNull().default(true),
  readAt: timestamp("read_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  readBy: uuid("read_by").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
}, table => [
  primaryKey({ name: "admin_workspace_event_reads_pkey", columns: [table.eventId, table.readBy] }),
  index("admin_workspace_event_reads_updated_at_idx").on(table.updatedAt),
]).enableRLS();

/** Per-user read state for client workspace events, keyed by event and viewer. */
export const userWorkspaceEventReads = pgTable("user_workspace_event_reads", {
  eventId: varchar("event_id", { length: 180 }).notNull(),
  isRead: boolean("is_read").notNull().default(true),
  readAt: timestamp("read_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, table => [
  primaryKey({ name: "user_workspace_event_reads_pkey", columns: [table.eventId, table.userId] }),
  index("user_workspace_event_reads_updated_at_idx").on(table.updatedAt),
]).enableRLS();

/** Aggregated, privacy-scrubbed server exceptions used by the admin error log. */
export const applicationErrorLogs = pgTable("application_error_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull().unique(),
  errorName: varchar("error_name", { length: 120 }).notNull(),
  message: varchar("message", { length: 2000 }).notNull(),
  stack: varchar("stack", { length: 8000 }),
  route: varchar("route", { length: 256 }).notNull(),
  method: varchar("method", { length: 12 }).notNull(),
  occurrences: integer("occurrences").notNull().default(1),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("application_error_logs_last_seen_idx").on(table.lastSeenAt),
  check("application_error_logs_occurrences_check", sql`${table.occurrences} > 0`),
]).enableRLS();

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  title: text("title").notNull(),
  category: varchar("category", { length: 80 }).notNull(),
  summary: text("summary").notNull(),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  featured: boolean("featured").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("projects_owner_id_idx").on(table.ownerId),
  index("projects_featured_sort_idx").on(table.featured, table.sortOrder),
]);

export const siteSettings = pgTable("site_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  key: varchar("key", { length: 120 }).notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const siteAnalyticsInteractionsDaily = pgTable("site_analytics_interactions_daily", {
  day: date("day", { mode: "string" }).notNull(),
  pagePath: varchar("page_path", { length: 180 }).notNull(),
  region: varchar("region", { length: 32 }).notNull(),
  hoverCount: integer("hover_count").notNull().default(0),
  clickCount: integer("click_count").notNull().default(0),
  dwellMs: bigint("dwell_ms", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("site_analytics_interactions_daily_key_idx").on(table.day, table.pagePath, table.region),
  index("site_analytics_interactions_daily_day_idx").on(table.day),
  check("site_analytics_interactions_daily_path_check", sql`${table.pagePath} LIKE '/%' AND ${table.pagePath} NOT LIKE '/site/node-logmin%'`),
  check("site_analytics_interactions_daily_region_check", sql`${table.region} IN ('navigation', 'hero', 'audience', 'workflow', 'portfolio', 'pricing', 'faq', 'contact', 'support', 'footer', 'page-content')`),
  check("site_analytics_interactions_daily_counts_check", sql`${table.hoverCount} BETWEEN 0 AND 100000000 AND ${table.clickCount} BETWEEN 0 AND 100000000 AND ${table.dwellMs} BETWEEN 0 AND 9223372036854775807`),
]).enableRLS();

export const chatRooms = pgTable("chat_rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: uuid("client_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 16 }).notNull(),
  managerId: uuid("manager_id").references(() => users.id, { onDelete: "set null" }),
  directManagerId: uuid("direct_manager_id"),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true, precision: 3 }),
  lastMessagePreview: varchar("last_message_preview", { length: 180 }),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
}, table => [
  uniqueIndex("chat_rooms_manager_client_idx").on(table.clientId).where(sql`${table.kind} = 'manager'`),
  uniqueIndex("chat_rooms_direct_pair_idx").on(table.clientId, table.directManagerId).where(sql`${table.directManagerId} IS NOT NULL`),
  index("chat_rooms_client_updated_idx").on(table.clientId, table.updatedAt),
  index("chat_rooms_manager_updated_idx").on(table.managerId, table.updatedAt),
  index("chat_rooms_updated_idx").on(table.updatedAt),
  check("chat_rooms_kind_check", sql`${table.kind} IN ('manager', 'support') AND (${table.kind} = 'manager' OR ${table.managerId} IS NULL)`),
  check("chat_rooms_direct_kind_check", sql`${table.directManagerId} IS NULL OR ${table.kind} = 'support'`),
]);

// The Supabase-backed assignment is the source of truth for which client
// projects a manager may access. Chat storage may live in D1, so this relation
// must not depend on the chat room mirror.
export const clientProjectManagers = pgTable("client_project_managers", {
  clientId: uuid("client_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  managerId: uuid("manager_id").references(() => users.id, { onDelete: "set null" }),
  assignedBy: uuid("assigned_by").references(() => adminUsers.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("client_project_managers_manager_idx").on(table.managerId, table.assignedAt),
]).enableRLS();

export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull().references(() => chatRooms.id, { onDelete: "cascade" }),
  actorKey: varchar("actor_key", { length: 48 }).notNull(),
  senderUserId: uuid("sender_user_id").references(() => users.id, { onDelete: "set null" }),
  senderAdminId: uuid("sender_admin_id").references(() => adminUsers.id, { onDelete: "set null" }),
  senderName: text("sender_name").notNull(),
  senderRole: varchar("sender_role", { length: 32 }).notNull(),
  body: text("body").notNull(),
  attachment: jsonb("attachment").$type<{ publicId: string; name: string; mime: string; bytes: number; provider?: "google_drive"; driveFileId?: string }>(),
  editedAt: timestamp("edited_at", { withTimezone: true, precision: 3 }),
  deletedAt: timestamp("deleted_at", { withTimezone: true, precision: 3 }),
  clientNonce: uuid("client_nonce").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
}, table => [
  uniqueIndex("chat_messages_actor_nonce_idx").on(table.actorKey, table.clientNonce),
  index("chat_messages_room_created_idx").on(table.roomId, table.createdAt, table.id),
  check("chat_messages_body_check", sql`char_length(${table.body}) <= 4000 AND (char_length(btrim(${table.body})) > 0 OR ${table.attachment} IS NOT NULL OR ${table.deletedAt} IS NOT NULL)`),
]);

export const chatReads = pgTable("chat_reads", {
  roomId: uuid("room_id").notNull().references(() => chatRooms.id, { onDelete: "cascade" }),
  actorKey: varchar("actor_key", { length: 48 }).notNull(),
  lastReadAt: timestamp("last_read_at", { withTimezone: true, precision: 3 }).notNull(),
  lastReadId: uuid("last_read_id"),
}, table => [uniqueIndex("chat_reads_room_actor_idx").on(table.roomId, table.actorKey)]);

export const supportTickets = pgTable("support_tickets", {
  roomId: uuid("room_id").primaryKey().references(() => chatRooms.id, { onDelete: "cascade" }),
  number: serial("ticket_number").notNull().unique(),
  subject: varchar("subject", { length: 160 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  priority: varchar("priority", { length: 16 }).notNull().default("normal"),
  status: varchar("status", { length: 24 }).notNull().default("waiting_support"),
  closedAt: timestamp("closed_at", { withTimezone: true, precision: 3 }),
  closedBy: varchar("closed_by", { length: 48 }),
  updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
}, table => [
  index("support_tickets_status_updated_idx").on(table.status, table.updatedAt),
  check("support_tickets_subject_check", sql`char_length(btrim(${table.subject})) BETWEEN 3 AND 160`),
  check("support_tickets_category_check", sql`${table.category} IN ('billing', 'subscription', 'project', 'technical', 'account', 'other')`),
  check("support_tickets_priority_check", sql`${table.priority} IN ('low', 'normal', 'high')`),
  check("support_tickets_status_check", sql`${table.status} IN ('waiting_support', 'waiting_customer', 'closed')`),
  check("support_tickets_closed_check", sql`(${table.status} = 'closed' AND ${table.closedAt} IS NOT NULL AND ${table.closedBy} IS NOT NULL) OR (${table.status} <> 'closed' AND ${table.closedAt} IS NULL AND ${table.closedBy} IS NULL)`),
]).enableRLS();

export const marketingAffiliates = pgTable("marketing_affiliates", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 32 }).notNull().unique(),
  commissionRateBps: integer("commission_rate_bps").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("marketing_affiliates_commission_rate_check", sql`${table.commissionRateBps} BETWEEN 0 AND 10000`),
  index("marketing_affiliates_active_code_idx").on(table.active, table.code),
]);

export const affiliateApplications = pgTable("affiliate_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  channelUrl: varchar("channel_url", { length: 512 }),
  audience: text("audience"),
  promotionPlan: text("promotion_plan").notNull(),
  whatsappPhone: varchar("whatsapp_phone", { length: 32 }),
  socialMedia: text("social_media"),
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  reviewNote: varchar("review_note", { length: 2000 }),
  reviewedBy: uuid("reviewed_by").references(() => adminUsers.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("affiliate_applications_status_created_idx").on(table.status, table.createdAt),
  check("affiliate_applications_status_check", sql`${table.status} IN ('pending', 'approved', 'rejected')`),
  check("affiliate_applications_content_check", sql`(${table.channelUrl} IS NULL OR length(btrim(${table.channelUrl})) BETWEEN 8 AND 512) AND (${table.audience} IS NULL OR length(btrim(${table.audience})) BETWEEN 2 AND 4000) AND length(btrim(${table.promotionPlan})) BETWEEN 2 AND 4000 AND (${table.whatsappPhone} IS NULL OR ${table.whatsappPhone} ~ '^\\+[1-9][0-9]{6,14}$') AND (${table.socialMedia} IS NULL OR length(${table.socialMedia}) <= 2000)`),
]).enableRLS();

export const affiliateVisits = pgTable("affiliate_visits", {
  id: uuid("id").defaultRandom().primaryKey(),
  affiliateId: uuid("affiliate_id").notNull().references(() => marketingAffiliates.id, { onDelete: "cascade" }),
  campaign: varchar("campaign", { length: 48 }),
  landingPath: varchar("landing_path", { length: 512 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("affiliate_visits_affiliate_created_idx").on(table.affiliateId, table.createdAt),
  check("affiliate_visits_landing_path_check", sql`${table.landingPath} LIKE '/%' AND ${table.landingPath} NOT LIKE '//%'`),
]).enableRLS();

export const affiliatePayouts = pgTable("affiliate_payouts", {
  id: uuid("id").defaultRandom().primaryKey(),
  affiliateId: uuid("affiliate_id").notNull().references(() => marketingAffiliates.id, { onDelete: "restrict" }),
  amountCents: integer("amount_cents").notNull(),
  method: varchar("method", { length: 16 }).notNull(),
  destination: varchar("destination", { length: 254 }).notNull(),
  status: varchar("status", { length: 16 }).notNull().default("requested"),
  reference: varchar("reference", { length: 254 }),
  note: varchar("note", { length: 2000 }),
  reviewedBy: uuid("reviewed_by").references(() => adminUsers.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("affiliate_payouts_affiliate_created_idx").on(table.affiliateId, table.createdAt),
  index("affiliate_payouts_status_created_idx").on(table.status, table.createdAt),
  check("affiliate_payouts_amount_check", sql`${table.amountCents} > 0`),
  check("affiliate_payouts_method_check", sql`${table.method} IN ('paypal', 'manual')`),
  check("affiliate_payouts_status_check", sql`${table.status} IN ('requested', 'approved', 'paid', 'rejected', 'cancelled')`),
  check("affiliate_payouts_terminal_fields_check", sql`(${table.status} = 'paid' AND ${table.paidAt} IS NOT NULL AND length(btrim(coalesce(${table.reference}, ''))) > 0) OR (${table.status} <> 'paid' AND ${table.paidAt} IS NULL)`),
]).enableRLS();

export const affiliatePayoutItems = pgTable("affiliate_payout_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  payoutId: uuid("payout_id").notNull().references(() => affiliatePayouts.id, { onDelete: "cascade" }),
  sourceType: varchar("source_type", { length: 16 }).notNull(),
  sourceId: uuid("source_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  reserved: boolean("reserved").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("affiliate_payout_items_payout_idx").on(table.payoutId),
  uniqueIndex("affiliate_payout_items_source_reserved_idx").on(table.sourceType, table.sourceId).where(sql`${table.reserved} = true`),
  check("affiliate_payout_items_source_check", sql`${table.sourceType} IN ('project', 'subscription') AND ${table.amountCents} > 0`),
]).enableRLS();

// Checkout records are separate from editing orders. Provider payment references
// remain attached to an order so signed gateway callbacks can be matched safely.
// This column set also lets checkout write orders before the Nicky migration.
export const customerSubscriptionBaseColumns = () => ({
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purchaseType: varchar("purchase_type", { length: 16 }).notNull().default("monthly"),
  packageSlug: varchar("package_slug", { length: 120 }).notNull(),
  planName: varchar("plan_name", { length: 120 }).notNull(),
  addOns: jsonb("add_ons").$type<{ id: "thumbnail" | "short-form"; label: string; amountCents: number }[]>().notNull().default(sql`'[]'::jsonb`),
  country: varchar("country", { length: 2 }),
  phone: varchar("phone", { length: 16 }),
  subtotalCents: integer("subtotal_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  amountCents: integer("amount_cents").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  couponCode: varchar("coupon_code", { length: 32 }),
  affiliateId: uuid("affiliate_id").references(() => marketingAffiliates.id, { onDelete: "set null" }),
  affiliateCode: varchar("affiliate_code", { length: 32 }),
  affiliateCommissionBps: integer("affiliate_commission_bps").notNull().default(0),
  status: varchar("status", { length: 16 }).notNull().default("unpaid"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  paidBy: uuid("paid_by").references(() => adminUsers.id),
  paymentProvider: varchar("payment_provider", { length: 16 }),
  manualPaymentUrl: varchar("manual_payment_url", { length: 2048 }),
  manualPaymentLinkUpdatedAt: timestamp("manual_payment_link_updated_at", { withTimezone: true }),
  manualPaymentEmailSentAt: timestamp("manual_payment_email_sent_at", { withTimezone: true }),
  cryptomusInvoiceUuid: varchar("cryptomus_invoice_uuid", { length: 64 }),
  cryptomusPaymentUrl: varchar("cryptomus_payment_url", { length: 512 }),
  cryptomusInvoiceExpiresAt: timestamp("cryptomus_invoice_expires_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const customerSubscriptions = pgTable("customer_subscriptions", {
  ...customerSubscriptionBaseColumns(),
  nickyPaymentRequestId: varchar("nicky_payment_request_id", { length: 64 }),
  nickyPaymentRequestShortId: varchar("nicky_payment_request_short_id", { length: 64 }),
  nickyAssetId: varchar("nicky_asset_id", { length: 64 }),
  nickyPaymentUrl: varchar("nicky_payment_url", { length: 512 }),
}, (table) => [
  index("customer_subscriptions_owner_created_idx").on(table.ownerId, table.createdAt),
  index("customer_subscriptions_created_idx").on(table.createdAt),
  index("customer_subscriptions_affiliate_status_idx").on(table.affiliateId, table.status),
  uniqueIndex("customer_subscriptions_unpaid_plan_idx").on(table.ownerId, table.packageSlug)
    .where(sql`${table.status} = 'unpaid' AND ${table.deletedAt} IS NULL`),
  uniqueIndex("customer_subscriptions_paid_coupon_idx").on(table.ownerId, table.couponCode)
    .where(sql`${table.status} = 'paid' AND ${table.couponCode} IS NOT NULL`),
  check("customer_subscriptions_amount_check", sql`${table.subtotalCents} > 0 AND ${table.discountCents} >= 0 AND ${table.amountCents} >= 0 AND ${table.amountCents} = ${table.subtotalCents} - ${table.discountCents}`),
  check("customer_subscriptions_purchase_type_check", sql`${table.purchaseType} IN ('single', 'monthly')`),
  check("customer_subscriptions_add_ons_check", sql`jsonb_typeof(${table.addOns}) = 'array' AND jsonb_array_length(${table.addOns}) <= 2`),
  check("customer_subscriptions_payment_provider_check", sql`${table.paymentProvider} IS NULL OR ${table.paymentProvider} IN ('cryptomus', 'nicky')`),
  check("customer_subscriptions_manual_payment_url_check", sql`${table.manualPaymentUrl} IS NULL OR (${table.paymentProvider} IS NULL AND ${table.manualPaymentUrl} ~* '^https://')`),
  check("customer_subscriptions_cryptomus_invoice_check", sql`(${table.paymentProvider} IS NULL AND ${table.cryptomusInvoiceUuid} IS NULL AND ${table.cryptomusPaymentUrl} IS NULL AND ${table.cryptomusInvoiceExpiresAt} IS NULL) OR (${table.paymentProvider} = 'cryptomus' AND ((${table.cryptomusInvoiceUuid} IS NULL AND ${table.cryptomusPaymentUrl} IS NULL AND ${table.cryptomusInvoiceExpiresAt} IS NULL) OR (${table.cryptomusInvoiceUuid} IS NOT NULL AND ${table.cryptomusPaymentUrl} IS NOT NULL AND ${table.cryptomusInvoiceExpiresAt} IS NOT NULL))) OR (${table.paymentProvider} = 'nicky' AND ${table.cryptomusInvoiceUuid} IS NULL AND ${table.cryptomusPaymentUrl} IS NULL AND ${table.cryptomusInvoiceExpiresAt} IS NULL)`),
  check("customer_subscriptions_nicky_request_check", sql`
    (${table.nickyPaymentRequestId} IS NULL AND ${table.nickyPaymentRequestShortId} IS NULL AND ${table.nickyAssetId} IS NULL AND ${table.nickyPaymentUrl} IS NULL)
    OR (${table.paymentProvider} IS NOT DISTINCT FROM 'nicky' AND ${table.currency} = 'USD'
      AND ${table.nickyPaymentRequestId} IS NOT NULL AND ${table.nickyPaymentRequestShortId} IS NOT NULL
      AND ${table.nickyAssetId} IS NOT NULL AND ${table.nickyPaymentUrl} IS NOT NULL
      AND ${table.nickyPaymentUrl} ~ '^https://pay[.]nicky[.]me/payment-order/[a-zA-Z0-9]{3,32}[?]paymentId=[a-zA-Z0-9]{3,32}$')
  `),
  check("customer_subscriptions_status_check", sql`(${table.status} = 'unpaid' AND ${table.paidAt} IS NULL AND ${table.paidBy} IS NULL) OR (${table.status} = 'paid' AND ${table.paidAt} IS NOT NULL AND ${table.deletedAt} IS NULL AND (${table.paidBy} IS NOT NULL OR (${table.paymentProvider} = 'cryptomus' AND ${table.cryptomusInvoiceUuid} IS NOT NULL) OR (${table.paymentProvider} = 'nicky' AND ${table.nickyPaymentRequestId} IS NOT NULL)))`),
  uniqueIndex("customer_subscriptions_cryptomus_invoice_idx").on(table.cryptomusInvoiceUuid)
    .where(sql`${table.cryptomusInvoiceUuid} IS NOT NULL`),
  uniqueIndex("customer_subscriptions_nicky_request_idx").on(table.nickyPaymentRequestId)
    .where(sql`${table.nickyPaymentRequestId} IS NOT NULL`),
]);

export const affiliateOrderAttributions = pgTable("affiliate_order_attributions", {
  subscriptionId: uuid("subscription_id").primaryKey().references(() => customerSubscriptions.id, { onDelete: "cascade" }),
  visitId: uuid("visit_id").references(() => affiliateVisits.id, { onDelete: "set null" }),
  campaign: varchar("campaign", { length: 48 }),
  affiliateId: uuid("affiliate_id").notNull().references(() => marketingAffiliates.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [index("affiliate_order_attributions_affiliate_idx").on(table.affiliateId, table.createdAt)]).enableRLS();

export const contactMessages = pgTable("contact_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  projectType: varchar("project_type", { length: 120 }),
  monthlyVolume: varchar("monthly_volume", { length: 120 }),
  message: text("message").notNull(),
  status: varchar("status", { length: 32 }).notNull().default("new"),
  lastReply: text("last_reply"),
  repliedAt: timestamp("replied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("contact_messages_status_created_idx").on(table.status, table.createdAt.desc()),
]);

export const contactEmailBlacklist = pgTable("contact_email_blacklist", {
  email: varchar("email", { length: 254 }).primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  check("contact_email_blacklist_email_normalized_check", sql`${table.email} = lower(btrim(${table.email}))`),
]).enableRLS();

export const marketingTextMaterials = pgTable("marketing_text_materials", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: varchar("title", { length: 120 }).notNull(),
  category: varchar("category", { length: 24 }).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  check("marketing_text_materials_title_check", sql`length(btrim(${table.title})) BETWEEN 1 AND 120`),
  check("marketing_text_materials_content_check", sql`length(btrim(${table.content})) BETWEEN 1 AND 20000`),
  check("marketing_text_materials_category_check", sql`${table.category} IN ('client-outreach', 'social-caption', 'email', 'ad-copy', 'other')`),
  index("marketing_text_materials_updated_idx").on(table.updatedAt.desc()),
]).enableRLS();

export const adminSentEmails = pgTable("admin_sent_emails", {
  id: uuid("id").defaultRandom().primaryKey(),
  sentBy: uuid("sent_by").references(() => adminUsers.id, { onDelete: "set null" }),
  senderEmail: varchar("sender_email", { length: 254 }).notNull(),
  recipientEmail: varchar("recipient_email", { length: 254 }).notNull(),
  recipientName: varchar("recipient_name", { length: 120 }),
  audience: varchar("audience", { length: 24 }).notNull().default("general"),
  channelName: varchar("channel_name", { length: 120 }),
  channelUrl: varchar("channel_url", { length: 512 }),
  subject: varchar("subject", { length: 160 }).notNull(),
  body: text("body").notNull(),
  emailStyle: varchar("email_style", { length: 16 }).notNull().default("personal"),
  ctaLabel: varchar("cta_label", { length: 60 }),
  ctaUrl: varchar("cta_url", { length: 512 }),
  replyTo: varchar("reply_to", { length: 254 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("admin_sent_emails_created_idx").on(table.createdAt.desc()),
  index("admin_sent_emails_audience_created_idx").on(table.audience, table.createdAt.desc()),
  index("admin_sent_emails_recipient_idx").on(table.recipientEmail),
  check("admin_sent_emails_audience_check", sql`${table.audience} IN ('youtube_creator', 'general', 'client')`),
  check("admin_sent_emails_style_check", sql`${table.emailStyle} IN ('personal', 'branded')`),
  check("admin_sent_emails_subject_check", sql`length(btrim(${table.subject})) BETWEEN 1 AND 160`),
  check("admin_sent_emails_body_check", sql`length(btrim(${table.body})) BETWEEN 2 AND 10000`),
]).enableRLS();

// Quote requests have their own lifecycle and are accessible only through the
// authenticated server routes, separate from contact enquiries and purchases.
export const customQuotes = pgTable("custom_quotes", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestToken: uuid("request_token").notNull(),
  title: varchar("title", { length: 120 }).notNull(),
  customerName: varchar("customer_name", { length: 120 }).notNull(),
  customerEmail: varchar("customer_email", { length: 254 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  preferredContact: varchar("preferred_contact", { length: 16 }).notNull().default("email"),
  options: jsonb("options").$type<CustomQuoteOptions>().notNull(),
  status: varchar("status", { length: 16 }).notNull().default("new"),
  internalNotes: text("internal_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("custom_quotes_owner_token_idx").on(table.ownerId, table.requestToken),
  index("custom_quotes_owner_created_idx").on(table.ownerId, table.createdAt, table.id),
  index("custom_quotes_status_created_idx").on(table.status, table.createdAt, table.id),
  index("custom_quotes_created_idx").on(table.createdAt, table.id),
  check("custom_quotes_status_check", sql`${table.status} IN ('new', 'reviewing', 'contacted', 'closed')`),
  check("custom_quotes_contact_check", sql`${table.preferredContact} IN ('email', 'whatsapp') AND (${table.preferredContact} <> 'whatsapp' OR coalesce(length(${table.phone}), 0) > 0)`),
  check("custom_quotes_options_check", sql`jsonb_typeof(${table.options}) = 'object'`),
]).enableRLS();

export const marketingCoupons = pgTable("marketing_coupons", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  affiliateId: uuid("affiliate_id").references(() => marketingAffiliates.id, { onDelete: "cascade" }),
  discountType: varchar("discount_type", { length: 16 }).notNull(),
  // Percent coupons store whole percentage points; fixed coupons store USD cents.
  discountValue: integer("discount_value").notNull(),
  minimumSubtotalCents: integer("minimum_subtotal_cents"),
  maxRedemptions: integer("max_redemptions"),
  redemptionCount: integer("redemption_count").notNull().default(0),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("marketing_coupons_discount_type_check", sql`${table.discountType} IN ('percent', 'fixed')`),
  check("marketing_coupons_discount_value_check", sql`(${table.discountType} = 'percent' AND ${table.discountValue} BETWEEN 1 AND 100) OR (${table.discountType} = 'fixed' AND ${table.discountValue} > 0)`),
  check("marketing_coupons_redemption_count_check", sql`${table.redemptionCount} >= 0`),
  check("marketing_coupons_max_redemptions_check", sql`${table.maxRedemptions} IS NULL OR ${table.maxRedemptions} > 0`),
  check("marketing_coupons_minimum_subtotal_check", sql`${table.minimumSubtotalCents} IS NULL OR ${table.minimumSubtotalCents} > 0`),
  uniqueIndex("marketing_coupons_affiliate_unique_idx").on(table.affiliateId).where(sql`${table.affiliateId} IS NOT NULL`),
  index("marketing_coupons_active_expiry_idx").on(table.active, table.expiresAt),
]);

// Customer work is intentionally separate from `projects`, which stores the
// public portfolio entries shown on the marketing site.
export const creatorProfiles = pgTable("creator_profiles", {
  ownerId: uuid("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  details: jsonb("details").$type<Record<string, string>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Balances are initialized only from a verified paid purchase. Each debit and
// project creation share one statement, including the unique replay token.
export const purchaseEntitlements = pgTable("purchase_entitlements", {
  subscriptionId: uuid("subscription_id").primaryKey().references(() => customerSubscriptions.id, { onDelete: "restrict" }),
  grantedUnits: integer("granted_units").notNull(),
  usedUnits: integer("used_units").notNull().default(0),
}, table => [check("purchase_entitlements_balance_check", sql`${table.grantedUnits} > 0 AND ${table.usedUnits} >= 0 AND ${table.usedUnits} <= ${table.grantedUnits}`)]);

export const workspaceProjects = pgTable("workspace_projects", {
  reviewRevision: integer("review_revision").notNull().default(0),
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 120 }).notNull(),
  channelName: varchar("channel_name", { length: 120 }).notNull(),
  packageSlug: varchar("package_slug", { length: 120 }).notNull(),
  category: varchar("category", { length: 80 }),
  cadence: varchar("cadence", { length: 120 }),
  deadline: varchar("deadline", { length: 10 }),
  notes: text("notes"),
  status: varchar("status", { length: 32 }).notNull().default("intake"),
  billingName: varchar("billing_name", { length: 120 }),
  billingEmail: varchar("billing_email", { length: 254 }),
  billingCompany: varchar("billing_company", { length: 120 }),
  billingCountry: varchar("billing_country", { length: 120 }),
  finalAmountCents: integer("final_amount_cents"),
  invoiceUrl: text("invoice_url"),
  estimatedAmountCents: integer("estimated_amount_cents").notNull().default(0),
  couponId: uuid("coupon_id").references(() => marketingCoupons.id, { onDelete: "set null" }),
  couponCode: varchar("coupon_code", { length: 32 }),
  discountAmountCents: integer("discount_amount_cents").notNull().default(0),
  affiliateId: uuid("affiliate_id").references(() => marketingAffiliates.id, { onDelete: "set null" }),
  affiliateCode: varchar("affiliate_code", { length: 32 }),
  affiliateCommissionBps: integer("affiliate_commission_bps").notNull().default(0),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  billingStatus: varchar("billing_status", { length: 32 }).notNull().default("quote_requested"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (table) => [
  index("workspace_projects_owner_updated_idx").on(table.ownerId, table.updatedAt),
  index("workspace_projects_owner_status_idx").on(table.ownerId, table.status),
  uniqueIndex("workspace_projects_owner_coupon_unique_idx").on(table.ownerId, table.couponId).where(sql`${table.couponId} IS NOT NULL`),
  index("workspace_projects_affiliate_status_idx").on(table.affiliateId, table.billingStatus),
]);

export const projectIntakes = pgTable("project_intakes", {
  projectId: uuid("project_id").primaryKey().references(() => workspaceProjects.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subscriptionId: uuid("subscription_id").notNull().references(() => customerSubscriptions.id, { onDelete: "restrict" }),
  requestToken: uuid("request_token").notNull(),
  reservedUnits: integer("reserved_units").notNull(),
  brief: jsonb("brief").$type<Record<string, string | number>>().notNull(),
  channelSnapshot: jsonb("channel_snapshot").$type<Record<string, string>>().notNull(),
}, table => [
  uniqueIndex("project_intakes_owner_token_idx").on(table.ownerId, table.requestToken),
  index("project_intakes_subscription_idx").on(table.subscriptionId),
  check("project_intakes_reserved_check", sql`${table.reservedUnits} >= 0`),
]);

export const workspaceProjectFiles = pgTable("workspace_project_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id")
    .notNull()
    .references(() => workspaceProjects.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 16 }).notNull().default("source"),
  fileName: varchar("file_name", { length: 160 }).notNull(),
  shareUrl: text("share_url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("workspace_project_files_owner_project_idx").on(table.ownerId, table.projectId, table.createdAt),
]);

export const workspaceProjectReviews = pgTable("workspace_project_reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id")
    .notNull()
    .references(() => workspaceProjects.id, { onDelete: "cascade" }),
  decision: varchar("decision", { length: 32 }).notNull(),
  feedback: text("feedback"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("workspace_project_reviews_owner_project_idx").on(table.ownerId, table.projectId, table.createdAt),
]);

export const projectReviewMembers = pgTable("project_review_members", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => workspaceProjects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("project_review_members_project_user_idx").on(table.projectId, table.userId), index("project_review_members_user_idx").on(table.userId)]).enableRLS();

export const projectReviewVersions = pgTable("project_review_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => workspaceProjects.id, { onDelete: "cascade" }),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  authorName: varchar("author_name", { length: 120 }).notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  note: text("note").notNull().default(""),
  publicId: varchar("public_id", { length: 240 }).notNull(),
  mime: varchar("mime", { length: 40 }).notNull(),
  bytes: bigint("bytes", {mode:"number"}).notNull(),
  provider: varchar("provider",{length:20}).notNull().default("cloudinary"),
  youtubeId: varchar("youtube_id",{length:11}),
  driveFileId: varchar("drive_file_id",{length:240}),
  durationMs: integer("duration_ms").notNull(),
  decision: varchar("decision", { length: 24 }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("project_review_versions_project_created_idx").on(table.projectId, table.createdAt, table.id),
  uniqueIndex("project_review_versions_public_id_idx").on(table.publicId),
  check("project_review_versions_media_check", sql`${table.mime} IN ('video/mp4', 'video/webm') AND ${table.bytes} BETWEEN 1 AND 10737418240 AND ${table.durationMs} BETWEEN 1 AND 21600000`),
  check("project_review_versions_provider_check",sql`(${table.provider}='cloudinary' AND ${table.youtubeId} IS NULL AND ${table.driveFileId} IS NULL AND ${table.bytes}<=52428800) OR (${table.provider}='youtube' AND ${table.youtubeId} IS NOT NULL AND ${table.driveFileId} IS NULL AND ${table.youtubeId} ~ '^[A-Za-z0-9_-]{11}$') OR (${table.provider}='google_drive' AND ${table.youtubeId} IS NULL AND ${table.driveFileId} ~ '^[A-Za-z0-9_-]{10,240}$')`),
  check("project_review_versions_decision_check", sql`${table.decision} IN ('pending', 'approved', 'changes_requested')`),
]).enableRLS();

export const videoStorageConnections = pgTable("video_storage_connections",{
  provider:varchar("provider",{length:20}).primaryKey(),
  channelId:varchar("channel_id",{length:32}).notNull(),
  channelName:varchar("channel_name",{length:160}).notNull(),
  refreshToken:text("refresh_token").notNull(),
  connectedBy:uuid("connected_by").references(()=>adminUsers.id,{onDelete:"set null"}),
  connectedAt:timestamp("connected_at",{withTimezone:true}).defaultNow().notNull(),
},table=>[check("video_storage_connections_provider_check",sql`${table.provider} IN ('youtube','google_drive')`)]).enableRLS();

export const projectReviewUploads = pgTable("project_review_uploads",{
  id:uuid("id").primaryKey(),projectId:uuid("project_id").notNull().references(()=>workspaceProjects.id,{onDelete:"cascade"}),
  actorKey:varchar("actor_key",{length:64}).notNull(),title:varchar("title",{length:100}).notNull(),note:text("note").notNull().default(""),
  mime:varchar("mime",{length:40}).notNull(),bytes:bigint("bytes",{mode:"number"}).notNull(),durationMs:integer("duration_ms").notNull(),
  channelId:varchar("channel_id",{length:32}),sessionUri:text("session_uri"),videoId:varchar("video_id",{length:11}),
  provider:varchar("provider",{length:20}).notNull().default("youtube"),driveFileId:varchar("drive_file_id",{length:240}),
  receivedBytes:bigint("received_bytes",{mode:"number"}).notNull().default(0),status:varchar("status",{length:16}).notNull().default("starting"),
  leaseUntil:timestamp("lease_until",{withTimezone:true}),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull().default(sql`now()+interval '1 day'`),
  createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
},table=>[index("project_review_uploads_actor_expiry_idx").on(table.actorKey,table.expiresAt),index("project_review_uploads_project_idx").on(table.projectId),
  check("project_review_uploads_media_check",sql`${table.mime} IN ('video/mp4','video/webm') AND ${table.bytes} BETWEEN 16 AND 10737418240 AND ${table.durationMs} BETWEEN 1 AND 21600000 AND ${table.receivedBytes} BETWEEN 0 AND ${table.bytes}`),
  check("project_review_uploads_status_check",sql`${table.status} IN ('starting','uploading','uploaded','saved','failed')`),
  check("project_review_uploads_provider_check",sql`${table.provider} IN ('youtube','google_drive')`),
]).enableRLS();

export const chatAttachmentUploads = pgTable("chat_attachment_uploads", {
  id: uuid("id").primaryKey(),
  clientId: uuid("client_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  // Production chat may live in D1, so PostgreSQL cannot enforce this room link.
  roomId: uuid("room_id").notNull(),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  mime: varchar("mime", { length: 64 }).notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull(),
  sessionUri: text("session_uri"),
  driveFileId: varchar("drive_file_id", { length: 240 }),
  receivedBytes: bigint("received_bytes", { mode: "number" }).notNull().default(0),
  status: varchar("status", { length: 16 }).notNull().default("starting"),
  messageId: uuid("message_id"),
  clientNonce: uuid("client_nonce"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`now() + interval '1 day'`),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("chat_attachment_uploads_client_expiry_idx").on(table.clientId, table.expiresAt),
  index("chat_attachment_uploads_room_idx").on(table.roomId),
  uniqueIndex("chat_attachment_uploads_drive_file_idx").on(table.driveFileId).where(sql`${table.driveFileId} IS NOT NULL`),
  check("chat_attachment_uploads_media_check", sql`${table.mime} IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf','video/mp4','video/webm') AND ${table.bytes} BETWEEN 1 AND 10737418240 AND ${table.receivedBytes} BETWEEN 0 AND ${table.bytes}`),
  check("chat_attachment_uploads_status_check", sql`${table.status} IN ('starting','uploading','uploaded','sending','saved','failed','deleted')`),
]).enableRLS();

export const projectSourceUploads = pgTable("project_source_uploads", {
  id: uuid("id").primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => workspaceProjects.id, { onDelete: "cascade" }),
  projectFileId: uuid("project_file_id").references(() => workspaceProjectFiles.id, { onDelete: "set null" }),
  subscriptionId: uuid("subscription_id").references(() => customerSubscriptions.id, { onDelete: "set null" }),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  fileName: varchar("file_name", { length: 200 }).notNull(),
  mime: varchar("mime", { length: 120 }).notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull(),
  sessionUri: text("session_uri"),
  driveFileId: varchar("drive_file_id", { length: 240 }),
  driveVerified: boolean("drive_verified").notNull().default(false),
  receivedBytes: bigint("received_bytes", { mode: "number" }).notNull().default(0),
  status: varchar("status", { length: 16 }).notNull().default("starting"),
  paymentConfirmed: boolean("payment_confirmed").notNull().default(false),
  paymentVerificationSource: varchar("payment_verification_source", { length: 160 }),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`now() + interval '1 day'`),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("project_source_uploads_owner_created_idx").on(table.ownerId, table.createdAt),
  index("project_source_uploads_project_idx").on(table.projectId, table.createdAt),
  uniqueIndex("project_source_uploads_drive_file_idx").on(table.driveFileId).where(sql`${table.driveFileId} IS NOT NULL`),
  check("project_source_uploads_size_check", sql`${table.bytes} BETWEEN 1 AND 10737418240 AND ${table.receivedBytes} BETWEEN 0 AND ${table.bytes}`),
  check("project_source_uploads_status_check", sql`${table.status} IN ('starting','uploading','uploaded','saved','failed','deleted')`),
]).enableRLS();

export const projectFileUploadAudits = pgTable("project_file_upload_audits", {
  id: uuid("id").defaultRandom().primaryKey(),
  uploadId: uuid("upload_id").references(() => projectSourceUploads.id, { onDelete: "set null" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => workspaceProjects.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  actorRole: varchar("actor_role", { length: 32 }).notNull(),
  eventType: varchar("event_type", { length: 32 }).notNull(),
  status: varchar("status", { length: 24 }).notNull(),
  fileName: varchar("file_name", { length: 200 }).notNull(),
  mime: varchar("mime", { length: 120 }).notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull(),
  storageProvider: varchar("storage_provider", { length: 32 }).notNull().default("google_drive"),
  driveFileId: varchar("drive_file_id", { length: 240 }),
  paymentConfirmed: boolean("payment_confirmed").notNull().default(false),
  paymentSource: varchar("payment_source", { length: 160 }),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("project_file_upload_audits_project_created_idx").on(table.projectId, table.createdAt),
  index("project_file_upload_audits_owner_created_idx").on(table.ownerId, table.createdAt),
  index("project_file_upload_audits_upload_idx").on(table.uploadId, table.createdAt),
]).enableRLS();

export const projectReviewComments = pgTable("project_review_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  versionId: uuid("version_id").notNull().references(() => projectReviewVersions.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  authorName: varchar("author_name", { length: 120 }).notNull(),
  authorRole: varchar("author_role", { length: 24 }).notNull(),
  body: text("body").notNull(),
  timestampMs: integer("timestamp_ms"),
  endMs: integer("end_ms"),
  annotation: jsonb("annotation").$type<{ x: number; y: number; width: number; height: number } | null>(),
  category: varchar("category", { length: 16 }).notNull().default("change"),
  priority: varchar("priority", { length: 16 }).notNull().default("normal"),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("project_review_comments_version_created_idx").on(table.versionId, table.createdAt, table.id),
  index("project_review_comments_parent_idx").on(table.parentId),
  check("project_review_comments_body_check", sql`length(${table.body}) BETWEEN 1 AND 4000`),
  check("project_review_comments_time_check", sql`(${table.timestampMs} IS NULL AND ${table.endMs} IS NULL AND ${table.annotation} IS NULL) OR (${table.timestampMs} IS NOT NULL AND ${table.timestampMs} BETWEEN 0 AND 21600000 AND (${table.endMs} IS NULL OR ${table.endMs} BETWEEN ${table.timestampMs} AND 21600000))`),
  check("project_review_comments_category_check", sql`${table.category} IN ('change', 'question', 'praise') AND ${table.priority} IN ('normal', 'high')`),
]).enableRLS();

export const projectMessages = pgTable("project_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => workspaceProjects.id, { onDelete: "cascade" }),
  actorKey: varchar("actor_key", { length: 64 }).notNull(),
  authorName: varchar("author_name", { length: 120 }).notNull(),
  authorRole: varchar("author_role", { length: 24 }).notNull(),
  body: text("body").notNull(),
  voice: jsonb("voice").$type<{ driveFileId: string; mime: string; bytes: number; durationMs: number; digest: string } | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("project_messages_project_created_idx").on(table.projectId, table.createdAt, table.id),
  check("project_messages_body_check", sql`length(${table.body}) BETWEEN 1 AND 4000`),
]).enableRLS();

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
}));

export const projectsRelations = relations(projects, ({ one }) => ({
  owner: one(users, {
    fields: [projects.ownerId],
    references: [users.id],
  }),
}));
