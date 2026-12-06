import { fetchWithTimeout } from "@edicut/shared/server-fetch";

const GMAIL_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

let runtimeEnv: Record<string, string | undefined> = {};

export function configureGmailRuntimeEnv(env: Record<string, string | undefined>) {
  runtimeEnv = { ...runtimeEnv, ...env };
}

function requireEnv(name: string) {
  const processEnv: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env;
  const value = runtimeEnv[name] ?? processEnv[name];
  if (!value) {
    throw new Error(`Missing required Gmail configuration: ${name}`);
  }

  return value;
}

async function getGoogleAccessToken() {
  const clientId = requireEnv("GMAIL_CLIENT_ID");
  const clientSecret = requireEnv("GMAIL_CLIENT_SECRET");
  const refreshToken = requireEnv("GMAIL_REFRESH_TOKEN");

  const response = await fetchWithTimeout(GMAIL_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }).toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to refresh Gmail access token: ${errorText}`);
  }

  const data = (await response.json()) as { access_token?: string };

  if (!data.access_token) {
    throw new Error("Gmail access token response did not include an access token.");
  }

  return data.access_token;
}

function toBase64Url(input: string) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export type GmailInlineImage = {
  contentId: string;
  mimeType: "image/png" | "image/jpeg" | "image/gif";
  contentBase64: string;
  filename?: string;
};

function sanitizeHeaderValue(value: string, label: string) {
  const cleaned = value.trim();
  if (!cleaned || /[\r\n]/.test(cleaned)) {
    throw new Error(`Invalid email ${label}.`);
  }
  return cleaned;
}

function encodeSubjectHeader(subject: string) {
  const clean = sanitizeHeaderValue(subject, "subject");
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function encodeBase64Lines(input: string) {
  return (
    Buffer.from(input, "utf8")
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") ?? ""
  );
}

function formatAddressHeader(email: string, displayName?: string) {
  const cleanEmail = sanitizeHeaderValue(email, "address");
  if (cleanEmail.includes("<") && cleanEmail.includes(">")) return cleanEmail;
  const cleanName = displayName?.replace(/[\r\n"]/g, "").trim();
  if (!cleanName) return cleanEmail;
  const encodedName = /^[\x20-\x7E]*$/.test(cleanName)
    ? `"${cleanName}"`
    : `=?UTF-8?B?${Buffer.from(cleanName, "utf8").toString("base64")}?=`;
  return `${encodedName} <${cleanEmail}>`;
}

function htmlToPlainText(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&rarr;/gi, "->")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function randomBoundary(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildMessageId(senderEmail: string) {
  const domainPart = senderEmail.split("@")[1]?.replace(/[^a-z0-9.-]/gi, "") || "edicut.com";
  const token =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 12)}`;
  return `<${token}@${domainPart}>`;
}

function buildMimeMessage({
  senderEmail,
  fromName,
  replyTo,
  to,
  subject,
  html,
  text,
  inlineImages,
  autoSubmitted,
}: {
  senderEmail: string;
  fromName?: string;
  replyTo?: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  inlineImages?: GmailInlineImage[];
  autoSubmitted?: boolean;
}) {
  const fromHeader = formatAddressHeader(senderEmail, fromName);
  const toHeader = sanitizeHeaderValue(to, "recipient");
  const subjectHeader = encodeSubjectHeader(subject);
  const dateHeader = new Date().toUTCString().replace("GMT", "+0000");
  const messageIdHeader = buildMessageId(senderEmail);
  const plainText = (text?.trim() || htmlToPlainText(html) || "View this message in an HTML-capable email client.").replace(/\r?\n/g, "\r\n");

  const altBoundary = randomBoundary("edicut_alt");
  const alternativeLines = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodeBase64Lines(plainText),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodeBase64Lines(html.replace(/\r?\n/g, "\r\n")),
    `--${altBoundary}--`,
  ];

  const commonHeaders = [
    `From: ${fromHeader}`,
    `To: ${toHeader}`,
    ...(replyTo ? [`Reply-To: ${formatAddressHeader(replyTo, fromName)}`] : []),
    `Date: ${dateHeader}`,
    `Message-ID: ${messageIdHeader}`,
    "MIME-Version: 1.0",
    ...(autoSubmitted ? ["Auto-Submitted: auto-generated"] : []),
    `Subject: ${subjectHeader}`,
  ];

  if (!inlineImages?.length) {
    return [
      ...commonHeaders,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      "",
      ...alternativeLines,
    ].join("\r\n");
  }

  const relatedBoundary = randomBoundary("edicut_rel");
  const lines = [
    ...commonHeaders,
    `Content-Type: multipart/related; boundary="${relatedBoundary}"; type="multipart/alternative"`,
    "",
    `--${relatedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    ...alternativeLines,
  ];

  for (const image of inlineImages) {
    const cid = image.contentId.replace(/[\r\n<>]/g, "");
    const filename = (image.filename || `${cid}.png`).replace(/[\r\n"]/g, "");
    const wrappedBase64 =
      image.contentBase64
        .replace(/\s+/g, "")
        .match(/.{1,76}/g)
        ?.join("\r\n") ?? "";
    lines.push(
      `--${relatedBoundary}`,
      `Content-Type: ${image.mimeType}; name="${filename}"`,
      "Content-Transfer-Encoding: base64",
      `Content-ID: <${cid}>`,
      `X-Attachment-Id: ${cid}`,
      `Content-Disposition: inline; filename="${filename}"`,
      "",
      wrappedBase64,
    );
  }

  lines.push(`--${relatedBoundary}--`);
  return lines.join("\r\n");
}

export async function sendMailViaGmail({
  to,
  subject,
  html,
  text,
  fromName = "EdiCut",
  replyTo,
  inlineImages,
  autoSubmitted,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  replyTo?: string;
  inlineImages?: GmailInlineImage[];
  autoSubmitted?: boolean;
}) {
  try {
    const senderEmail = requireEnv("GMAIL_SENDER_EMAIL");
    const accessToken = await getGoogleAccessToken();

    const mimeMessage = buildMimeMessage({
      senderEmail,
      fromName,
      replyTo,
      to,
      subject,
      html,
      text,
      inlineImages,
      autoSubmitted,
    });

    const response = await fetchWithTimeout(GMAIL_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        raw: toBase64Url(mimeMessage),
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gmail API Send Error:", errorText);
      throw new Error(`Failed to send Gmail message. Status: ${response.status}. Check server logs for details.`);
    }

    return { success: true };
  } catch (error) {
    console.error("Gmail API Utility Error:", error);
    throw error;
  }
}

/**
 * Utility to verify if the Gmail configuration is working.
 * Can be called from an admin action or script.
 */
export async function testGmailConnection() {
  try {
    requireEnv("GMAIL_SENDER_EMAIL");
    await getGoogleAccessToken();
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

