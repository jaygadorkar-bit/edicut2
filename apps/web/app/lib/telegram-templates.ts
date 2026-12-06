export type TelegramTemplate = { enabled: boolean; title: string; body: string };

export const TELEGRAM_TEMPLATE_TITLE_LIMIT = 120;
export const TELEGRAM_TEMPLATE_BODY_LIMIT = 1500;
export const TELEGRAM_MESSAGE_LIMIT = 4096;
export const TELEGRAM_INBOX_LABEL = "Open the admin inbox";

const fields = {
  order_id: { label: "Order reference", sample: "order-123", maxLength: 80, style: "code" },
  summary: { label: "Order details", sample: "", maxLength: 600, style: "text" },
  amount: { label: "Amount due", sample: "USD 80.00", maxLength: 50, style: "bold" },
  reference: { label: "Enquiry reference", sample: "enquiry-456", maxLength: 64, style: "code" },
} as const;
type Field = keyof typeof fields;
export type TelegramTemplateValues = Partial<Record<Field, string>>;
const orderFields = ["order_id", "summary", "amount"] as const;
const orderBody = "Order: {{order_id}}\nDetails: {{summary}}\nAmount due: {{amount}}\nStatus: Awaiting payment";

export const TELEGRAM_TEMPLATE_EVENTS = {
  subscription: {
    label: "Monthly package order",
    description: "Sent when a customer requests a monthly package.",
    fields: orderFields,
    defaultTemplate: { enabled: true, title: "🛍️ New EdiCut monthly package order request", body: orderBody },
    sample: { summary: "Monthly editing package: Creator", amount: "USD 300.00" },
  },
  single: {
    label: "Single-video order",
    description: "Sent when a customer requests a single-video edit.",
    fields: orderFields,
    defaultTemplate: { enabled: true, title: "🛍️ New EdiCut single-video order request", body: orderBody },
    sample: { summary: "Single video edit: Creator Video" },
  },
  inquiry: {
    label: "Contact enquiry",
    description: "Sent when an enquiry reaches the admin inbox. Includes its reference and inbox link.",
    fields: ["reference"],
    defaultTemplate: { enabled: true, title: "📬 New EdiCut contact inquiry", body: "Reference: {{reference}}" },
    sample: {},
  },
} as const satisfies Record<string, {
  label: string; description: string; fields: readonly Field[]; defaultTemplate: TelegramTemplate; sample: TelegramTemplateValues;
}>;

export type TelegramTemplateKey = keyof typeof TELEGRAM_TEMPLATE_EVENTS;
export const TELEGRAM_TEMPLATE_KEYS = Object.keys(TELEGRAM_TEMPLATE_EVENTS) as TelegramTemplateKey[];

export function isTelegramTemplateKey(value: unknown): value is TelegramTemplateKey {
  return typeof value === "string" && Object.hasOwn(TELEGRAM_TEMPLATE_EVENTS, value);
}

function allowedFields(key: TelegramTemplateKey): readonly Field[] {
  return TELEGRAM_TEMPLATE_EVENTS[key].fields;
}

export function telegramTemplateFields(key: TelegramTemplateKey) {
  return allowedFields(key).map(name => ({ name, label: fields[name].label }));
}

const placeholderPattern = /\{\{\s*([a-z_]+)\s*\}\}/g;

export function telegramTemplateError(key: TelegramTemplateKey, title: string, body: string) {
  if (!title.trim() || title.length > TELEGRAM_TEMPLATE_TITLE_LIMIT || /[\r\n\0]/.test(title)) {
    return `Enter a title on one line, up to ${TELEGRAM_TEMPLATE_TITLE_LIMIT} characters.`;
  }
  if (!body.trim() || body.length > TELEGRAM_TEMPLATE_BODY_LIMIT || body.includes("\0")) {
    return `Enter a message up to ${TELEGRAM_TEMPLATE_BODY_LIMIT.toLocaleString("en-US")} characters.`;
  }

  const text = `${title}\n${body}`;
  const available = new Set<string>(allowedFields(key));
  for (const [, name] of text.matchAll(placeholderPattern)) {
    if (!available.has(name)) return `{{${name}}} is unavailable for this event. Choose a variable from the list.`;
  }
  if (/\{\{|\}\}/.test(text.replace(placeholderPattern, ""))) {
    return "Write variables with two braces on each side, as shown in the list.";
  }
  const longestMessage = text.replace(placeholderPattern, (_, name: Field) => "x".repeat(fields[name].maxLength));
  const linkLength = key === "inquiry" ? TELEGRAM_INBOX_LABEL.length + 1 : 0;
  if (longestMessage.length + linkLength > TELEGRAM_MESSAGE_LIMIT) {
    return "Shorten the message or remove repeated variables so it fits in one Telegram message.";
  }
  return null;
}

export function parseTelegramTemplate(key: TelegramTemplateKey, value: unknown): TelegramTemplate | null {
  if (!value || typeof value !== "object" || !("enabled" in value) || !("title" in value) || !("body" in value)
    || typeof value.enabled !== "boolean" || typeof value.title !== "string" || typeof value.body !== "string") return null;
  const title = value.title.trim(), body = value.body.replace(/\r\n?/g, "\n").trim();
  return telegramTemplateError(key, title, body) ? null : { enabled: value.enabled, title, body };
}

export type TelegramTextPart = { text: string; style: "text" | "code" | "bold" };

export function renderTelegramTemplate(key: TelegramTemplateKey, template: TelegramTemplate, values?: TelegramTemplateValues) {
  const event = TELEGRAM_TEMPLATE_EVENTS[key];
  const available = new Set<string>(allowedFields(key));
  const previewValues: TelegramTemplateValues = event.sample;
  function parts(text: string): TelegramTextPart[] {
    const result: TelegramTextPart[] = [];
    let offset = 0;
    for (const match of text.matchAll(placeholderPattern)) {
      const [token, name] = match;
      if (!available.has(name)) continue;
      const field = name as Field;
      const definition = fields[field];
      const supplied = values ? values[field] ?? "" : previewValues[field] ?? definition.sample;
      const value = supplied.slice(0, definition.maxLength).replace(/[\uD800-\uDBFF]$/, "");
      if (match.index > offset) result.push({ text: text.slice(offset, match.index), style: "text" });
      result.push({ text: value, style: definition.style });
      offset = match.index + token.length;
    }
    if (offset < text.length) result.push({ text: text.slice(offset), style: "text" });
    return result;
  }

  return { title: parts(template.title).map(part => part.text).join(""), body: parts(template.body) };
}
