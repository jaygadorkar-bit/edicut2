import { fetchWithTimeout } from "@edicut/shared/server-fetch";
import type { DatabaseClient } from "@edicut/db/client";
import { getTelegramTemplate } from "./telegram-templates.server";
import { renderTelegramTemplate, TELEGRAM_INBOX_LABEL, TELEGRAM_TEMPLATE_EVENTS, type TelegramTemplate, type TelegramTemplateKey, type TelegramTemplateValues } from "./telegram-templates";

const TELEGRAM_API_TIMEOUT_MS = 5_000;

export type TelegramOrderNotice = {
  orderId: string;
  kind: "subscription" | "single" | "project";
  summary: string;
  amountCents: number;
  currency: string;
};

export type TelegramContactInquiryNotice = {
  messageId: string;
};

type RuntimeContext = {
  cf?: {
    env?: Record<string, string | undefined>;
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void };
  };
  cloudflare?: {
    env?: Record<string, string | undefined>;
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void };
  };
};

function runtimeEnvironment(context?: RuntimeContext) {
  const processEnv = (globalThis.process as { env?: Record<string, string | undefined> } | undefined)?.env;
  return {
    ...processEnv,
    ...context?.cf?.env,
    ...context?.cloudflare?.env,
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function formatAmount(amountCents: number, currency: string) {
  const currencyCode = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : "USD";
  const amount = (amountCents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currencyCode} ${amount}`;
}

function renderTelegramNotice(key: TelegramTemplateKey, template: TelegramTemplate, values: TelegramTemplateValues) {
  if (!template.enabled) return null;
  const message = renderTelegramTemplate(key, template, values);
  const body = message.body.map(({ text, style }) => {
    const escaped = escapeHtml(text);
    if (style === "code") return `<code>${escaped}</code>`;
    if (style === "bold") return `<b>${escaped}</b>`;
    return escaped;
  }).join("");
  return `<b>${escapeHtml(message.title)}</b>\n${body}`;
}

export function formatTelegramOrderNotice(order: TelegramOrderNotice, template?: TelegramTemplate) {
  if (!order.orderId || !order.summary || !Number.isSafeInteger(order.amountCents) || order.amountCents < 0) {
    return null;
  }

  const amount = formatAmount(order.amountCents, order.currency);
  if (order.kind !== "project") {
    return renderTelegramNotice(order.kind, template ?? TELEGRAM_TEMPLATE_EVENTS[order.kind].defaultTemplate, {
      order_id: order.orderId,
      summary: order.summary,
      amount,
    });
  }
  return [
    "🛍️ <b>New EdiCut project request</b>",
    `Order: <code>${escapeHtml(order.orderId)}</code>`,
    `Details: ${escapeHtml(order.summary)}`,
    `Estimate: <b>${escapeHtml(amount)}</b>`,
    "Status: Quote requested",
  ].join("\n");
}

export function formatTelegramContactInquiryNotice(
  inquiry: TelegramContactInquiryNotice,
  appUrl = "https://edicut.com",
  template: TelegramTemplate = TELEGRAM_TEMPLATE_EVENTS.inquiry.defaultTemplate,
) {
  const messageId = inquiry.messageId.trim();
  if (!messageId || messageId.length > 64) return null;

  let inboxUrl: URL;
  try {
    const baseUrl = new URL(appUrl);
    if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") return null;
    inboxUrl = new URL("/dashboard/messages", baseUrl);
  } catch {
    return null;
  }

  const message = renderTelegramNotice("inquiry", template, { reference: messageId });
  return message ? `${message}\n<a href="${escapeHtml(inboxUrl.toString())}">${TELEGRAM_INBOX_LABEL}</a>` : null;
}

function telegramDestination(env: Record<string, string | undefined>) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  const validChatId = chatId && (/^-?\d+$/.test(chatId) || /^@[A-Za-z0-9_]{5,32}$/.test(chatId));
  return token && /^[0-9]+:[A-Za-z0-9_-]+$/.test(token) && chatId && validChatId ? { token, chatId } : null;
}

export function isTelegramNotificationConfigured(context?: RuntimeContext) {
  return Boolean(telegramDestination(runtimeEnvironment(context)));
}

async function sendTelegramText(env: Record<string, string | undefined>, text: string | null, failureLabel: string) {
  const destination = telegramDestination(env);
  if (!destination || !text) return false;
  const { token, chatId } = destination;

  try {
    const response = await fetchWithTimeout(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
      TELEGRAM_API_TIMEOUT_MS,
    );
    const result = await response.json() as { ok?: unknown };
    if (!response.ok || result?.ok !== true) {
      console.error(`${failureLabel} failed`, { httpStatus: response.status });
      return false;
    }
    return true;
  } catch {
    // Do not log the request URL: it contains the bot token.
    console.error(`${failureLabel} failed`);
    return false;
  }
}

export function sendTelegramOrderNotice(
  env: Record<string, string | undefined>,
  order: TelegramOrderNotice,
  template?: TelegramTemplate,
) {
  return sendTelegramText(env, formatTelegramOrderNotice(order, template), "Telegram order notification");
}

export function sendTelegramContactInquiryNotice(
  env: Record<string, string | undefined>,
  inquiry: TelegramContactInquiryNotice,
  template?: TelegramTemplate,
) {
  return sendTelegramText(
    env,
    formatTelegramContactInquiryNotice(inquiry, env.APP_URL?.trim() || "https://edicut.com", template),
    "Telegram contact inquiry notification",
  );
}

function queueTelegramNotice(context: RuntimeContext, send: (env: Record<string, string | undefined>) => Promise<boolean>) {
  const env = runtimeEnvironment(context);
  if (!telegramDestination(env)) return;
  const delivery = send(env).catch(() => {
    // A settings failure must not override a disabled template or block a submission.
    console.error("Telegram notification settings could not be loaded.");
  });
  const executionContext = context.cloudflare?.ctx ?? context.cf?.ctx;
  if (executionContext?.waitUntil) {
    executionContext.waitUntil(delivery);
  }
}

export function queueTelegramOrderNotice(context: RuntimeContext, order: TelegramOrderNotice, db: DatabaseClient) {
  queueTelegramNotice(context, async (env) => sendTelegramOrderNotice(env, order,
    order.kind === "project" ? undefined : await getTelegramTemplate(db, order.kind, context)));
}

export function queueTelegramContactInquiryNotice(context: RuntimeContext, inquiry: TelegramContactInquiryNotice, db: DatabaseClient) {
  queueTelegramNotice(context, async (env) => sendTelegramContactInquiryNotice(env, inquiry, await getTelegramTemplate(db, "inquiry", context)));
}
