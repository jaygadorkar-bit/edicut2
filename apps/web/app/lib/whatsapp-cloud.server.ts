import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";

type RuntimeEnv = Record<string, string | undefined>;
type RuntimeContext = {
  cf?: { env?: RuntimeEnv };
  cloudflare?: { env?: RuntimeEnv };
};

const MAX_WEBHOOK_BYTES = 256 * 1024;

export function getWhatsAppEnv(context: unknown): RuntimeEnv {
  const runtime = context as RuntimeContext | undefined;
  return runtime?.cloudflare?.env ?? runtime?.cf?.env ?? globalThis.process?.env ?? {};
}

export function getWhatsAppSender(env: RuntimeEnv) {
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim();
  const version = env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v23.0";
  if (!/^\d+$/.test(phoneNumberId) || !token || !/^v\d+\.0$/.test(version)) return null;
  return { phoneNumberId, token, version };
}

export function normalizeWhatsAppPhone(value: string) {
  const normalized = value.trim().replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(normalized) ? normalized : null;
}

export async function sendWhatsAppTemplate(
  sender: NonNullable<ReturnType<typeof getWhatsAppSender>>,
  input: { to: string; name: string; language: string; body: string[] },
  fetcher: typeof fetch = fetch,
) {
  const to = normalizeWhatsAppPhone(input.to);
  if (!to || !/^[a-z0-9_]{1,512}$/.test(input.name) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(input.language)) {
    throw new Error("Invalid WhatsApp template destination or configuration.");
  }

  const response = await fetcher(`https://graph.facebook.com/${sender.version}/${sender.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sender.token}`, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: to.slice(1),
      type: "template",
      template: {
        name: input.name,
        language: { code: input.language },
        ...(input.body.length ? { components: [{
          type: "body",
          parameters: input.body.map((text) => ({ type: "text", text })),
        }] } : {}),
      },
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`WhatsApp API returned HTTP ${response.status}.`);
  }
  const result = await response.json() as { messages?: Array<{ id?: unknown }> };
  const id = result.messages?.[0]?.id;
  if (typeof id !== "string" || !id || id.length > 255) throw new Error("WhatsApp API did not return a message ID.");
  return id;
}

export function getWhatsAppWebhookChallenge(url: URL, verifyToken: string) {
  const challenge = url.searchParams.get("hub.challenge");
  const received = Buffer.from(url.searchParams.get("hub.verify_token") ?? "");
  const expected = Buffer.from(verifyToken);
  if (!verifyToken || url.searchParams.get("hub.mode") !== "subscribe" || !challenge) return null;
  return received.length === expected.length && timingSafeEqual(expected, received) ? challenge : null;
}

export async function readSignedWhatsAppWebhook(request: Request, appSecret: string): Promise<unknown> {
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  if (!appSecret || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    throw new Response("Invalid webhook signature.", { status: 401 });
  }
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new Response("Expected JSON.", { status: 415 });
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_WEBHOOK_BYTES) {
        await reader.cancel();
        throw new Response("Webhook body is too large.", { status: 413 });
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = Buffer.concat(chunks, size);
  const expected = createHmac("sha256", appSecret).update(body).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"))) {
    throw new Response("Invalid webhook signature.", { status: 401 });
  }
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new Response("Invalid JSON.", { status: 400 });
  }
}
