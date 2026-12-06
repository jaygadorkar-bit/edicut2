import { eq, sql } from "drizzle-orm";
import { configureGmailRuntimeEnv, sendMailViaGmail } from "@edicut/platform-core/lib/gmail";
import {
  affiliateApplications,
  customerSubscriptions,
  users,
  workspaceProjects,
} from "@edicut/db/schema";
import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { normalizeStrictEmail } from "./admin-email";
import { getGmailConfigurationStatus, getGmailRuntimeEnv } from "./admin-email.server";
import { getConfiguredContactEmail } from "./contact-email";
import { getAdminSubscriptionOrderForInvoiceEmail } from "./customer-subscriptions.server";
import { sendOrderInvoiceEmail, sendPaymentReceivedEmail } from "./order-invoice-email.server";
import { getSiteSetting, saveSiteSetting } from "./site-settings.server";
import { consumeUsageLimit } from "./usage-protection.server";
import { isWorkspaceRecordId } from "./workspace";
import { notifyWhatsAppEvent } from "./whatsapp-notifications.server";
import {
  buildEventMail,
  DEFAULT_MAIL_TEMPLATES,
  MAIL_EVENT_DEFINITION_MAP,
  sampleVariablesForEvent,
  sanitizeMailTemplatesConfig,
  type MailEventKey,
  type MailEventTemplate,
  type MailTemplatesConfig,
  type MailTemplateVariables,
} from "./mail-templates";

export const MAIL_TEMPLATES_SETTINGS_KEY = "mail_event_templates";

type RuntimeContext = SupabaseRuntimeContext & {
  cf?: {
    env?: Record<string, string | undefined>;
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void };
  };
  cloudflare?: {
    env?: Record<string, string | undefined>;
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void };
  };
};

function cloneDefaults(): MailTemplatesConfig {
  return sanitizeMailTemplatesConfig(DEFAULT_MAIL_TEMPLATES);
}

function appOrigin(context: unknown, fallback = "https://edicut.com") {
  const raw = getGmailRuntimeEnv(context).APP_URL?.trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.origin : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Automated event emails must only fire from the live EdiCut production site
 * (https://edicut.com) so local dev and Docker containers connected to the
 * shared Supabase database never send automatic emails to real customers.
 * Manual admin sends (Direct Email, Test Mail, manual Invoice/Receipt actions,
 * and manual Enquiry Replies) remain available locally when explicitly triggered.
 */
export function isLiveEdicutSiteEnvironment(context: unknown): boolean {
  const env = getGmailRuntimeEnv(context);
  const rawAppUrl = env.APP_URL?.trim();
  if (!rawAppUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawAppUrl);
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:" || (host !== "edicut.com" && host !== "www.edicut.com")) {
    return false;
  }

  if (env.NODE_ENV === "development") return false;
  if (env.DEBUG_MODE === "true") return false;
  if (env.APP_ENV === "development" || env.APP_ENV === "local") return false;

  return true;
}

function formatCurrency(cents: number, currency: string) {
  const code = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : "USD";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code,
  }).format(cents / 100);
}

function executionContextFrom(context: unknown) {
  const runtime = context as RuntimeContext | undefined;
  return runtime?.cloudflare?.ctx ?? runtime?.cf?.ctx;
}

export async function runMailTask(context: unknown, task: () => Promise<unknown>) {
  const delivery = task().catch((error) => {
    console.error("Event mail dispatch failed:", error);
  });
  const executionContext = executionContextFrom(context);
  if (executionContext?.waitUntil) {
    executionContext.waitUntil(delivery);
  } else {
    await delivery;
  }
}

export async function getMailTemplates(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
  options: { failOnError?: boolean } = {},
): Promise<MailTemplatesConfig> {
  try {
    const raw = await getSiteSetting(db, MAIL_TEMPLATES_SETTINGS_KEY, context, options);
    if (!raw) return cloneDefaults();
    return sanitizeMailTemplatesConfig(JSON.parse(raw));
  } catch (error) {
    if (options.failOnError) throw error;
    return cloneDefaults();
  }
}

export async function isMailEventEnabled(
  db: DatabaseClient | null | undefined,
  eventKey: MailEventKey,
  context?: SupabaseRuntimeContext,
): Promise<boolean> {
  const templates = await getMailTemplates(db, context);
  return templates[eventKey].enabled;
}

export async function saveMailTemplate(
  db: DatabaseClient | null | undefined,
  eventKey: MailEventKey,
  template: MailEventTemplate,
  context?: SupabaseRuntimeContext,
): Promise<MailTemplatesConfig> {
  const current = await getMailTemplates(db, context, { failOnError: true });
  const next = sanitizeMailTemplatesConfig({
    ...current,
    [eventKey]: template,
  });
  await saveSiteSetting(db, MAIL_TEMPLATES_SETTINGS_KEY, JSON.stringify(next), context);
  return next;
}

export async function setMailEventEnabled(
  db: DatabaseClient | null | undefined,
  eventKey: MailEventKey,
  enabled: boolean,
  context?: SupabaseRuntimeContext,
): Promise<MailTemplatesConfig> {
  const current = await getMailTemplates(db, context, { failOnError: true });
  const next = sanitizeMailTemplatesConfig({
    ...current,
    [eventKey]: {
      ...current[eventKey],
      enabled,
    },
  });
  await saveSiteSetting(db, MAIL_TEMPLATES_SETTINGS_KEY, JSON.stringify(next), context);
  return next;
}

export async function resetMailTemplate(
  db: DatabaseClient | null | undefined,
  eventKey: MailEventKey,
  context?: SupabaseRuntimeContext,
): Promise<MailTemplatesConfig> {
  const current = await getMailTemplates(db, context, { failOnError: true });
  const next = sanitizeMailTemplatesConfig({
    ...current,
    [eventKey]: { ...MAIL_EVENT_DEFINITION_MAP[eventKey].defaultTemplate },
  });
  await saveSiteSetting(db, MAIL_TEMPLATES_SETTINGS_KEY, JSON.stringify(next), context);
  return next;
}

export async function sendTestMailTemplate({
  db,
  context,
  request,
  admin,
  eventKey,
  to,
}: {
  db: DatabaseClient;
  context: unknown;
  request: Request;
  admin: { id: string };
  eventKey: MailEventKey;
  to: string;
}) {
  const emailLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "EMAIL_SEND_LIMITER",
    key: `admin-template-test:${admin.id}`,
    localLimit: 10,
    localPeriodSeconds: 60,
  });
  if (emailLimit !== "allowed") {
    return {
      ok: false as const,
      status: emailLimit === "limited" ? 429 : 503,
      error:
        emailLimit === "limited"
          ? "Test emails are rate limited. Wait a minute and try again."
          : "Email usage protection is temporarily unavailable. Please try again shortly.",
    };
  }

  const recipient = normalizeStrictEmail(to);
  if (!recipient) {
    return { ok: false as const, status: 400, error: "Enter a valid recipient email for the test mail." };
  }

  const gmailStatus = getGmailConfigurationStatus(context);
  if (!gmailStatus.configured) {
    return {
      ok: false as const,
      status: 503,
      error: `Gmail sending is not configured (${gmailStatus.missingKeys.join(", ")} missing).`,
    };
  }

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  const template = templates[eventKey];
  const supportEmail = gmailStatus.senderEmail;
  const rendered = buildEventMail({
    eventKey,
    template,
    variables: {
      ...sampleVariablesForEvent(eventKey),
      support_email: supportEmail,
    },
    supportEmail,
  });

  try {
    configureGmailRuntimeEnv(getGmailRuntimeEnv(context));
    await sendMailViaGmail({
      to: recipient,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      fromName: "EdiCut",
      replyTo: supportEmail,
    });
    return {
      ok: true as const,
      status: 200,
      success: `Test "${MAIL_EVENT_DEFINITION_MAP[eventKey].label}" email sent to ${recipient}.`,
    };
  } catch (error) {
    console.error("Test mail template send failed:", error);
    return {
      ok: false as const,
      status: 502,
      error: error instanceof Error ? error.message : "Failed to send test email via Gmail.",
    };
  }
}

export async function sendEventEmailIfEnabled(
  db: DatabaseClient | null | undefined,
  context: unknown,
  input: {
    eventKey: MailEventKey;
    to: string;
    variables: MailTemplateVariables;
    metadataRows?: Array<{ label: string; value: string }>;
    replyTo?: string;
    manual?: boolean;
  },
): Promise<{
  sent: boolean;
  reason?: "non_production" | "unconfigured" | "disabled" | "invalid_recipient";
}> {
  if (!input.manual && !isLiveEdicutSiteEnvironment(context)) {
    return { sent: false, reason: "non_production" };
  }

  const gmailStatus = getGmailConfigurationStatus(context);
  if (!gmailStatus.configured) {
    return { sent: false, reason: "unconfigured" };
  }

  const recipient = normalizeStrictEmail(input.to);
  if (!recipient) {
    return { sent: false, reason: "invalid_recipient" };
  }

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  const template = templates[input.eventKey];
  if (!template.enabled) {
    return { sent: false, reason: "disabled" };
  }

  const supportEmail = getConfiguredContactEmail(context);
  const rendered = buildEventMail({
    eventKey: input.eventKey,
    template,
    variables: {
      support_email: supportEmail,
      dashboard_url: `${appOrigin(context)}/dashboard`,
      ...input.variables,
    },
    supportEmail,
    metadataRows: input.metadataRows,
  });

  configureGmailRuntimeEnv(getGmailRuntimeEnv(context));
  await sendMailViaGmail({
    to: recipient,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    fromName: "EdiCut",
    replyTo: input.replyTo ?? supportEmail,
    autoSubmitted: !input.manual,
  });

  return { sent: true };
}

function logWhatsAppError() {
  console.error("WhatsApp notification could not be processed.");
}

export async function notifySubscriptionPaymentReceived(
  db: DatabaseClient,
  context: unknown,
  subscriptionId: string,
) {
  await notifyWhatsAppEvent(db, context, { kind: "subscription-payment", recordId: subscriptionId }).catch(logWhatsAppError);
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(subscriptionId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.payment_received.enabled) return;

  const order = await getAdminSubscriptionOrderForInvoiceEmail(db, subscriptionId);
  if (!order) return;

  const recipientEmail = normalizeStrictEmail(order.billingEmail || order.email || "");
  if (!recipientEmail) return;

  await sendPaymentReceivedEmail(context, {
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
    paidAt: order.subscription.paidAt ?? new Date(),
    template: templates.payment_received,
    autoSubmitted: true,
  });
}

export async function notifyProjectBillingEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    projectId: string;
    event: "quote_approved" | "invoice_sent" | "payment_received";
    invoiceUrl?: string | null;
    amountCents?: number | null;
    currency?: string | null;
  },
) {
  if (input.event === "payment_received") {
    await notifyWhatsAppEvent(db, context, { kind: "project-payment", recordId: input.projectId }).catch(logWhatsAppError);
  }
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.projectId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates[input.event].enabled) return;

  const [row] = await db
    .select({
      id: workspaceProjects.id,
      title: workspaceProjects.title,
      channelName: workspaceProjects.channelName,
      billingEmail: workspaceProjects.billingEmail,
      billingName: workspaceProjects.billingName,
      finalAmountCents: workspaceProjects.finalAmountCents,
      invoiceUrl: workspaceProjects.invoiceUrl,
      currency: workspaceProjects.currency,
      userEmail: users.email,
      userBillingEmail: users.billingEmail,
      userName: users.name,
    })
    .from(workspaceProjects)
    .innerJoin(users, eq(workspaceProjects.ownerId, users.id))
    .where(eq(workspaceProjects.id, input.projectId))
    .limit(1);

  if (!row) return;
  const recipient = row.billingEmail || row.userBillingEmail || row.userEmail;
  if (!recipient) return;

  const amountCents = input.amountCents ?? row.finalAmountCents ?? 0;
  const currency = input.currency || row.currency || "USD";
  const amountText = amountCents > 0 ? formatCurrency(amountCents, currency) : "Custom quote";
  const origin = appOrigin(context);
  const paymentUrl = input.invoiceUrl ?? row.invoiceUrl ?? `${origin}/dashboard/projects/${row.id}`;
  const orderUrl = `${origin}/dashboard/projects/${row.id}`;

  await sendEventEmailIfEnabled(db, context, {
    eventKey: input.event,
    to: recipient,
    variables: {
      name: row.billingName || row.userName || "there",
      plan: row.title,
      amount: amountText,
      reference: `PRJ-${row.id.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}`,
      order_id: row.id.slice(0, 8),
      payment_url: paymentUrl,
      order_url: orderUrl,
      project_url: orderUrl,
      dashboard_url: `${origin}/dashboard`,
    },
    metadataRows: [
      { label: "Project", value: row.title },
      { label: "Channel", value: row.channelName },
      { label: "Amount", value: amountText },
    ],
  });
}

export async function notifyProjectLifecycleEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    projectId: string;
    event: "editing_started" | "video_complete" | "video_ready_for_review";
    versionTitle?: string;
    reviewId?: string;
  },
) {
  if (input.event === "video_ready_for_review" && input.reviewId) {
    await notifyWhatsAppEvent(db, context, { kind: "review-ready", recordId: input.projectId, reviewId: input.reviewId }).catch(logWhatsAppError);
  }
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.projectId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates[input.event].enabled) return;

  const [row] = await db
    .select({
      id: workspaceProjects.id,
      title: workspaceProjects.title,
      channelName: workspaceProjects.channelName,
      userName: users.name,
      userEmail: users.email,
      userBillingEmail: users.billingEmail,
    })
    .from(workspaceProjects)
    .innerJoin(users, eq(workspaceProjects.ownerId, users.id))
    .where(eq(workspaceProjects.id, input.projectId))
    .limit(1);

  if (!row) return;
  const recipient = row.userBillingEmail || row.userEmail;
  if (!recipient) return;

  const origin = appOrigin(context);
  const projectUrl = `${origin}/dashboard/projects/${row.id}`;

  await sendEventEmailIfEnabled(db, context, {
    eventKey: input.event,
    to: recipient,
    variables: {
      name: row.userName || "there",
      project_title: row.title,
      channel: row.channelName || "your channel",
      version_title: input.versionTitle || "New review cut",
      project_url: projectUrl,
      dashboard_url: `${origin}/dashboard`,
    },
    metadataRows: [
      { label: "Project", value: row.title },
      { label: "Channel", value: row.channelName || "—" },
      ...(input.versionTitle ? [{ label: "Version", value: input.versionTitle }] : []),
    ],
  });
}

export async function notifyRevisionRequestedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    projectId: string;
    feedback?: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.projectId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.revision_requested.enabled) return;

  const [project] = await db
    .select({
      id: workspaceProjects.id,
      title: workspaceProjects.title,
      channelName: workspaceProjects.channelName,
      clientName: users.name,
      ownerId: workspaceProjects.ownerId,
    })
    .from(workspaceProjects)
    .innerJoin(users, eq(workspaceProjects.ownerId, users.id))
    .where(eq(workspaceProjects.id, input.projectId))
    .limit(1);

  if (!project) return;

  const staffResult = await db.execute(sql`
    SELECT DISTINCT u.email, u.name
    FROM users u
    WHERE u.active AND u.deleted_at IS NULL AND u.role IN ('editor', 'project_manager')
      AND (
        EXISTS (
          SELECT 1 FROM project_review_members m
          WHERE m.project_id = ${input.projectId}::uuid AND m.user_id = u.id
        )
        OR EXISTS (
          SELECT 1 FROM client_project_managers cpm
          WHERE cpm.client_id = ${project.ownerId}::uuid AND cpm.manager_id = u.id
        )
      )
    LIMIT 10
  `);

  const staffRows = Array.isArray(staffResult)
    ? (staffResult as Array<{ email?: string; name?: string | null }>)
    : (staffResult as { rows?: Array<{ email?: string; name?: string | null }> }).rows ?? [];

  const recipients = new Map<string, string>();
  for (const member of staffRows) {
    const email = normalizeStrictEmail(String(member.email || ""));
    if (email) recipients.set(email, member.name?.trim() || "Team");
  }
  if (recipients.size === 0) {
    const fallbackEmail = normalizeStrictEmail(getConfiguredContactEmail(context));
    if (fallbackEmail) recipients.set(fallbackEmail, "EdiCut Studio");
  }

  const origin = appOrigin(context);
  const projectUrl = `${origin}/dashboard/projects/${project.id}`;
  const feedbackText = input.feedback?.trim() || "See timestamped comments in video review.";

  for (const [to, recipientName] of recipients.entries()) {
    await sendEventEmailIfEnabled(db, context, {
      eventKey: "revision_requested",
      to,
      variables: {
        name: recipientName,
        client_name: project.clientName || "Client",
        project_title: project.title,
        channel: project.channelName || "Channel",
        feedback: feedbackText,
        project_url: projectUrl,
      },
      metadataRows: [
        { label: "Project", value: project.title },
        { label: "Client", value: project.clientName || "Client" },
      ],
    });
  }
}

export async function notifyStaffAssignedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    projectId: string;
    assigneeUserId: string;
    roleLabel: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.projectId) || !isWorkspaceRecordId(input.assigneeUserId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.editor_assigned.enabled) return;

  const [[project], [assignee]] = await Promise.all([
    db
      .select({
        id: workspaceProjects.id,
        title: workspaceProjects.title,
        channelName: workspaceProjects.channelName,
      })
      .from(workspaceProjects)
      .where(eq(workspaceProjects.id, input.projectId))
      .limit(1),
    db
      .select({
        email: users.email,
        name: users.name,
      })
      .from(users)
      .where(eq(users.id, input.assigneeUserId))
      .limit(1),
  ]);

  if (!project || !assignee?.email) return;

  const origin = appOrigin(context);
  await sendEventEmailIfEnabled(db, context, {
    eventKey: "editor_assigned",
    to: assignee.email,
    variables: {
      name: assignee.name || "there",
      role: input.roleLabel,
      project_title: project.title,
      channel: project.channelName || "Channel",
      project_url: `${origin}/dashboard/projects/${project.id}`,
    },
    metadataRows: [
      { label: "Project", value: project.title },
      { label: "Role", value: input.roleLabel },
    ],
  });
}

export async function notifyQuoteRequestedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    quoteId: string;
    customerName: string;
    customerEmail: string;
    title: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;

  await sendEventEmailIfEnabled(db, context, {
    eventKey: "quote_requested",
    to: input.customerEmail,
    variables: {
      name: input.customerName || "there",
      quote_title: input.title,
      reference: `QT-${input.quoteId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}`,
    },
    metadataRows: [
      { label: "Quote request", value: input.title },
      { label: "Reference", value: `QT-${input.quoteId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase()}` },
    ],
  });
}

export async function notifySubscriptionInvoiceSent(
  db: DatabaseClient,
  context: unknown,
  input: {
    subscriptionId: string;
    paymentUrl: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.subscriptionId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.invoice_sent.enabled) return;

  const order = await getAdminSubscriptionOrderForInvoiceEmail(db, input.subscriptionId);
  if (!order) return;

  const recipientEmail = normalizeStrictEmail(order.billingEmail || order.email || "");
  if (!recipientEmail) return;

  await sendOrderInvoiceEmail(context, {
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
    paymentUrl: input.paymentUrl,
    template: templates.invoice_sent,
    autoSubmitted: true,
  });
}

export async function notifySubscriptionPaymentFailed(
  db: DatabaseClient,
  context: unknown,
  input: {
    subscriptionId: string;
    statusReason: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.subscriptionId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.payment_failed.enabled) return;

  const order = await getAdminSubscriptionOrderForInvoiceEmail(db, input.subscriptionId);
  if (!order) return;

  const recipientEmail = normalizeStrictEmail(order.billingEmail || order.email || "");
  if (!recipientEmail) return;

  const origin = appOrigin(context);
  const amount = formatCurrency(order.subscription.amountCents, order.subscription.currency);

  await sendEventEmailIfEnabled(db, context, {
    eventKey: "payment_failed",
    to: recipientEmail,
    variables: {
      name: order.name || "there",
      plan: order.subscription.planName,
      amount,
      status_reason: input.statusReason,
      order_id: order.subscription.id.slice(0, 8),
      order_url: `${origin}/dashboard/subscriptions?event=${encodeURIComponent(order.subscription.id)}`,
    },
    metadataRows: [
      { label: "Package", value: order.subscription.planName },
      { label: "Amount", value: amount },
      { label: "Issue", value: input.statusReason },
    ],
  });
}

export async function notifyOrderCancelledEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    subscriptionId: string;
    reason: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.subscriptionId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.order_cancelled.enabled) return;

  const [row] = await db
    .select({
      id: customerSubscriptions.id,
      planName: customerSubscriptions.planName,
      amountCents: customerSubscriptions.amountCents,
      currency: customerSubscriptions.currency,
      name: users.name,
      email: users.email,
      billingEmail: users.billingEmail,
    })
    .from(customerSubscriptions)
    .innerJoin(users, eq(customerSubscriptions.ownerId, users.id))
    .where(eq(customerSubscriptions.id, input.subscriptionId))
    .limit(1);

  if (!row) return;
  const recipientEmail = normalizeStrictEmail(row.billingEmail || row.email || "");
  if (!recipientEmail) return;

  const origin = appOrigin(context);
  const amount = formatCurrency(row.amountCents, row.currency);

  await sendEventEmailIfEnabled(db, context, {
    eventKey: "order_cancelled",
    to: recipientEmail,
    variables: {
      name: row.name || "there",
      plan: row.planName,
      amount,
      order_id: row.id.slice(0, 8),
      reason: input.reason,
      pricing_url: `${origin}/pricing`,
    },
    metadataRows: [
      { label: "Package", value: row.planName },
      { label: "Amount", value: amount },
      { label: "Status", value: input.reason },
    ],
  });
}

export async function notifyOrderCreatedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    subscriptionId: string;
    ownerId?: string;
    customerName?: string | null;
    recipientEmail?: string | null;
    planName: string;
    amountCents: number;
    currency: string;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;

  let customerName = input.customerName?.trim() || "";
  let recipientEmail = normalizeStrictEmail(input.recipientEmail || "");

  if ((!recipientEmail || !customerName) && input.ownerId && isWorkspaceRecordId(input.ownerId)) {
    const [owner] = await db
      .select({ name: users.name, email: users.email, billingEmail: users.billingEmail })
      .from(users)
      .where(eq(users.id, input.ownerId))
      .limit(1);
    if (owner) {
      if (!customerName) customerName = owner.name?.trim() || "";
      if (!recipientEmail) {
        recipientEmail = normalizeStrictEmail(owner.billingEmail || owner.email || "");
      }
    }
  }

  const origin = appOrigin(context);
  const amount = formatCurrency(input.amountCents, input.currency);

  if (recipientEmail) {
    await sendEventEmailIfEnabled(db, context, {
      eventKey: "order_created",
      to: recipientEmail,
      variables: {
        name: customerName || "there",
        plan: input.planName,
        amount,
        order_id: input.subscriptionId.slice(0, 8),
        order_url: `${origin}/dashboard/subscriptions?event=${encodeURIComponent(input.subscriptionId)}`,
      },
      metadataRows: [
        { label: "Package", value: input.planName },
        { label: "Total", value: amount },
        { label: "Order ID", value: input.subscriptionId.slice(0, 8) },
      ],
    });
  }

  const studioEmail = getConfiguredContactEmail(context);
  if (studioEmail) {
    await sendEventEmailIfEnabled(db, context, {
      eventKey: "admin_new_order",
      to: studioEmail,
      variables: {
        customer_name: customerName || "Customer",
        customer_email: recipientEmail || "Not provided",
        plan: input.planName,
        amount,
        order_id: input.subscriptionId.slice(0, 8),
        admin_orders_url: `${origin}/site/node-logmin/orders?event=${encodeURIComponent(input.subscriptionId)}`,
      },
      metadataRows: [
        { label: "Customer", value: customerName || "Customer" },
        { label: "Package", value: input.planName },
        { label: "Amount", value: amount },
      ],
    });
  }
}

export async function notifyProjectSubmittedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    projectId: string;
    title: string;
    deadline: string | null;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.projectId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.project_submitted.enabled) return;

  const [project] = await db
    .select({
      channelName: workspaceProjects.channelName,
      ownerName: users.name,
      ownerEmail: users.email,
      ownerBillingEmail: users.billingEmail,
    })
    .from(workspaceProjects)
    .innerJoin(users, eq(workspaceProjects.ownerId, users.id))
    .where(eq(workspaceProjects.id, input.projectId))
    .limit(1);

  const recipient = project?.ownerBillingEmail || project?.ownerEmail;
  if (!recipient) return;

  const origin = appOrigin(context);
  await sendEventEmailIfEnabled(db, context, {
    eventKey: "project_submitted",
    to: recipient,
    variables: {
      name: project?.ownerName || "there",
      project_title: input.title,
      channel: project?.channelName || "your channel",
      deadline: input.deadline || "Standard turnaround",
      project_url: `${origin}/dashboard/projects/${input.projectId}`,
    },
    metadataRows: [
      { label: "Project", value: input.title },
      { label: "Channel", value: project?.channelName || "—" },
      { label: "Target delivery", value: input.deadline || "Standard turnaround" },
    ],
  });
}

export async function notifyEnquiryReceivedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    to: string;
    name: string;
    projectType?: string | null;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;

  await sendEventEmailIfEnabled(db, context, {
    eventKey: "enquiry_received",
    to: input.to,
    variables: {
      name: input.name || "there",
      project_type: input.projectType?.trim() || "your video project",
    },
  });
}

export async function notifyAffiliateReviewedEvent(
  db: DatabaseClient,
  context: unknown,
  input: {
    applicationId: string;
    decision: "approved" | "rejected";
    referralCode?: string | null;
    note?: string | null;
  },
) {
  if (!isLiveEdicutSiteEnvironment(context)) return;
  if (!getGmailConfigurationStatus(context).configured) return;
  if (!isWorkspaceRecordId(input.applicationId)) return;

  const templates = await getMailTemplates(db, context as SupabaseRuntimeContext);
  if (!templates.affiliate_reviewed.enabled) return;

  const [row] = await db
    .select({
      email: users.email,
      name: users.name,
    })
    .from(affiliateApplications)
    .innerJoin(users, eq(affiliateApplications.userId, users.id))
    .where(eq(affiliateApplications.id, input.applicationId))
    .limit(1);

  if (!row?.email) return;

  const origin = appOrigin(context);
  await sendEventEmailIfEnabled(db, context, {
    eventKey: "affiliate_reviewed",
    to: row.email,
    variables: {
      name: row.name || "there",
      decision: input.decision,
      referral_code: input.referralCode?.trim() || "Not assigned",
      note:
        input.note?.trim() ||
        (input.decision === "approved"
          ? "Your affiliate account is now active in your EdiCut dashboard."
          : "Thank you for applying to the EdiCut partner program."),
      dashboard_url: `${origin}/dashboard`,
    },
  });
}
