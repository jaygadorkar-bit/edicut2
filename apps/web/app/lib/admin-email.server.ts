import { and, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { configureGmailRuntimeEnv, sendMailViaGmail, testGmailConnection } from "@edicut/platform-core/lib/gmail";
import {
  adminSentEmails,
  contactEmailBlacklist,
  contactMessages,
  marketingTextMaterials,
  users,
} from "@edicut/db/schema";
import type { DatabaseClient } from "@edicut/db/client";
import { getConfiguredContactEmail } from "./contact-email";
import { getContactInboxRecordFilter } from "./contact-message-filters.server";
import { consumeUsageLimit } from "./usage-protection.server";
import { isWorkspaceRecordId } from "./workspace";
import {
  ADMIN_EMAIL_AUDIENCES,
  buildAdminDirectEmail,
  parseAdminDirectEmailForm,
  type AdminEmailAudience,
} from "./admin-email";

export type AdminEmailHistoryFilter = "all" | AdminEmailAudience;

export type AdminEmailQuickContact = {
  email: string;
  name: string;
  source: "client" | "enquiry";
};

export type AdminSentEmailRecord = typeof adminSentEmails.$inferSelect;

type RuntimeEnvContext = {
  cf?: { env?: Record<string, string | undefined> };
  cloudflare?: { env?: Record<string, string | undefined> };
  env?: Record<string, string | undefined>;
};

const REQUIRED_GMAIL_KEYS = [
  "GMAIL_SENDER_EMAIL",
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
] as const;

export function getGmailRuntimeEnv(context: unknown) {
  const runtimeContext = context as RuntimeEnvContext | undefined;
  const processEnv = (globalThis.process as { env?: Record<string, string | undefined> } | undefined)?.env;
  const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  return {
    ...viteEnv,
    ...processEnv,
    ...runtimeContext?.env,
    ...runtimeContext?.cf?.env,
    ...runtimeContext?.cloudflare?.env,
  };
}

export function getGmailConfigurationStatus(context: unknown) {
  const env = getGmailRuntimeEnv(context);
  const missingKeys = REQUIRED_GMAIL_KEYS.filter((key) => !env[key]?.trim());
  return {
    configured: missingKeys.length === 0,
    senderEmail: getConfiguredContactEmail(context),
    missingKeys: [...missingKeys],
  };
}

export function isMissingAdminEmailSchema(error: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const detail = current as { code?: unknown; message?: unknown; cause?: unknown };
    const message = typeof detail.message === "string" ? detail.message : "";
    const referencesTable = /admin_sent_emails/i.test(message);
    if (
      referencesTable &&
      (detail.code === "42P01" || detail.code === "42703" || /does not exist|undefined table|undefined column/i.test(message))
    ) {
      return true;
    }
    current = detail.cause;
  }
  return false;
}

function isMissingOptionalTable(error: unknown, tablePattern: RegExp): boolean {
  const visited = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const detail = current as { code?: unknown; message?: unknown; cause?: unknown };
    const message = typeof detail.message === "string" ? detail.message : "";
    if (
      tablePattern.test(message) &&
      (detail.code === "42P01" || detail.code === "42703" || /does not exist|undefined table|undefined column/i.test(message))
    ) {
      return true;
    }
    current = detail.cause;
  }
  return false;
}

export function normalizeHistoryFilter(value: string | null): AdminEmailHistoryFilter {
  return ADMIN_EMAIL_AUDIENCES.includes(value as AdminEmailAudience) ? (value as AdminEmailAudience) : "all";
}

export async function loadAdminEmailWorkspace(
  db: DatabaseClient,
  context: unknown,
  {
    audienceFilter = "all",
    search = "",
  }: { audienceFilter?: AdminEmailHistoryFilter; search?: string } = {},
) {
  const gmailStatus = getGmailConfigurationStatus(context);
  const cleanSearch = search.trim().slice(0, 120);

  let sentEmails: AdminSentEmailRecord[] = [];
  let historyAvailable = true;

  try {
    const conditions = [];
    if (audienceFilter !== "all") {
      conditions.push(eq(adminSentEmails.audience, audienceFilter));
    }
    if (cleanSearch) {
      const escapedSearch = cleanSearch.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${escapedSearch}%`;
      conditions.push(
        or(
          ilike(adminSentEmails.recipientEmail, pattern),
          ilike(adminSentEmails.recipientName, pattern),
          ilike(adminSentEmails.channelName, pattern),
          ilike(adminSentEmails.subject, pattern),
        ),
      );
    }

    sentEmails = await db
      .select()
      .from(adminSentEmails)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(adminSentEmails.createdAt))
      .limit(30);
  } catch (error) {
    if (isMissingAdminEmailSchema(error)) {
      historyAvailable = false;
    } else {
      throw error;
    }
  }

  const [clientRows, enquiryRows, blacklistRows, noteRows] = await Promise.all([
    db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(and(eq(users.role, "user"), eq(users.active, true), isNull(users.deletedAt)))
      .orderBy(desc(users.createdAt))
      .limit(30),
    db
      .select({ email: contactMessages.email, name: contactMessages.name })
      .from(contactMessages)
      .where(getContactInboxRecordFilter())
      .orderBy(desc(contactMessages.createdAt))
      .limit(30),
    db
      .select({ email: contactEmailBlacklist.email })
      .from(contactEmailBlacklist)
      .catch((error) => {
        if (isMissingOptionalTable(error, /contact_email_blacklist/i)) return [];
        throw error;
      }),
    db
      .select({
        id: marketingTextMaterials.id,
        title: marketingTextMaterials.title,
        category: marketingTextMaterials.category,
        content: marketingTextMaterials.content,
      })
      .from(marketingTextMaterials)
      .where(inArray(marketingTextMaterials.category, ["client-outreach", "email"]))
      .orderBy(desc(marketingTextMaterials.updatedAt))
      .limit(20)
      .catch((error) => {
        if (isMissingOptionalTable(error, /marketing_text_materials/i)) return [];
        throw error;
      }),
  ]);

  const contactsByEmail = new Map<string, AdminEmailQuickContact>();
  for (const row of clientRows) {
    const email = row.email.trim().toLowerCase();
    if (!email || contactsByEmail.has(email)) continue;
    contactsByEmail.set(email, {
      email,
      name: row.name?.trim() || email,
      source: "client",
    });
  }
  for (const row of enquiryRows) {
    const email = row.email.trim().toLowerCase();
    if (!email || contactsByEmail.has(email)) continue;
    contactsByEmail.set(email, {
      email,
      name: row.name?.trim() || email,
      source: "enquiry",
    });
  }

  return {
    gmailStatus,
    sentEmails,
    historyAvailable,
    quickContacts: Array.from(contactsByEmail.values()),
    blacklistedEmails: blacklistRows.map((row) => row.email.trim().toLowerCase()),
    savedNotes: noteRows,
  };
}

export async function sendAdminDirectEmail({
  db,
  context,
  request,
  admin,
  formData,
}: {
  db: DatabaseClient;
  context: unknown;
  request: Request;
  admin: { id: string };
  formData: FormData;
}) {
  const emailLimit = await consumeUsageLimit({
    context,
    request,
    bindingName: "EMAIL_SEND_LIMITER",
    key: `admin-direct-email:${admin.id}`,
    localLimit: 10,
    localPeriodSeconds: 60,
  });
  if (emailLimit !== "allowed") {
    return {
      ok: false as const,
      status: emailLimit === "limited" ? 429 : 503,
      error:
        emailLimit === "limited"
          ? "Direct emails are limited to two per minute. Wait a minute and try again."
          : "Email usage protection is temporarily unavailable. Please try again shortly.",
    };
  }

  const parsed = parseAdminDirectEmailForm(formData);
  if (!parsed.ok) {
    return { ok: false as const, status: 400, error: parsed.error };
  }

  const gmailStatus = getGmailConfigurationStatus(context);
  if (!gmailStatus.configured) {
    return {
      ok: false as const,
      status: 503,
      error: `Gmail sending is not configured (${gmailStatus.missingKeys.join(", ")} missing).`,
    };
  }

  const {
    to,
    recipientName,
    audience,
    channelName,
    channelUrl,
    fromName,
    replyTo,
    subject,
    message,
    emailStyle,
    ctaLabel,
    ctaUrl,
  } = parsed.data;

  const { html, text } = buildAdminDirectEmail({
    recipientName,
    subject,
    message,
    fromName,
    emailStyle,
    ctaLabel,
    ctaUrl,
  });

  try {
    configureGmailRuntimeEnv(getGmailRuntimeEnv(context));
    await sendMailViaGmail({
      to,
      subject,
      html,
      text,
      fromName,
      replyTo: replyTo ?? gmailStatus.senderEmail,
    });
  } catch (error) {
    console.error("Admin direct email send error:", error);
    return { ok: false as const, status: 502, error: "Failed to send email via Gmail. Check your mail configuration and try again." };
  }

  let historyRecorded = true;
  try {
    await db.insert(adminSentEmails).values({
      sentBy: admin.id,
      senderEmail: gmailStatus.senderEmail,
      recipientEmail: to,
      recipientName,
      audience,
      channelName,
      channelUrl,
      subject,
      body: message,
      emailStyle,
      ctaLabel,
      ctaUrl,
      replyTo: replyTo ?? null,
    });
  } catch (error) {
    if (isMissingAdminEmailSchema(error)) {
      historyRecorded = false;
    } else {
      console.error("Admin sent email log insert error:", error);
      historyRecorded = false;
    }
  }

  return {
    ok: true as const,
    status: 200,
    recipientEmail: to,
    historyRecorded,
    success: `Email sent to ${to}.`,
  };
}

export async function deleteAdminSentEmail(db: DatabaseClient, id: string) {
  if (!isWorkspaceRecordId(id)) {
    return { ok: false as const, error: "Choose a valid sent email record." };
  }
  try {
    const deleted = await db
      .delete(adminSentEmails)
      .where(eq(adminSentEmails.id, id))
      .returning({ id: adminSentEmails.id });
    if (!deleted.length) {
      return { ok: false as const, error: "Sent email record not found." };
    }
    return { ok: true as const, success: "Removed email log entry." };
  } catch (error) {
    if (isMissingAdminEmailSchema(error)) {
      return { ok: false as const, error: "Sent email history table is not migrated yet." };
    }
    throw error;
  }
}

export async function verifyAdminGmailConnection(context: unknown) {
  configureGmailRuntimeEnv(getGmailRuntimeEnv(context));
  return testGmailConnection();
}
