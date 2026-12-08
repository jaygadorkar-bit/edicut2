import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import { getDbFromContext } from "../lib/db.server";
import { getWhatsAppEnv, getWhatsAppWebhookChallenge, normalizeWhatsAppPhone, readSignedWhatsAppWebhook } from "../lib/whatsapp-cloud.server";
import { applyWhatsAppStop } from "../lib/whatsapp-notifications.server";

const callback = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.unknown() })) })),
});
const changeValue = z.object({
  metadata: z.object({ phone_number_id: z.string() }),
  messages: z.array(z.unknown()).optional(),
});
const inboundText = z.object({
  from: z.string().regex(/^[1-9]\d{6,14}$/),
  timestamp: z.string().regex(/^\d{1,10}$/),
  type: z.literal("text"),
  text: z.object({ body: z.string() }),
});
const headers = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" };

export function loader({ request, context }: LoaderFunctionArgs) {
  const token = getWhatsAppEnv(context).WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ?? "";
  const challenge = getWhatsAppWebhookChallenge(new URL(request.url), token);
  return new Response(challenge ?? "Webhook verification failed.", { status: challenge === null ? 403 : 200, headers });
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, POST" } });
  const env = getWhatsAppEnv(context);
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const appSecret = env.WHATSAPP_APP_SECRET?.trim();
  if (!phoneNumberId || !appSecret) return new Response(null, { status: 503, headers });

  const payload = callback.safeParse(await readSignedWhatsAppWebhook(request, appSecret));
  if (!payload.success) return new Response(null, { status: 400, headers });

  const optOuts = new Map<string, number>();
  for (const entry of payload.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== "messages") continue;
      const value = changeValue.safeParse(change.value);
      if (!value.success || value.data.metadata.phone_number_id !== phoneNumberId) continue;
      for (const item of value.data.messages ?? []) {
        const message = inboundText.safeParse(item);
        if (!message.success || !/^(stop|unsubscribe)$/i.test(message.data.text.body.trim())) continue;
        const phone = normalizeWhatsAppPhone(`+${message.data.from}`);
        const timestamp = Number(message.data.timestamp);
        if (phone) optOuts.set(phone, Math.max(timestamp, optOuts.get(phone) ?? 0));
      }
    }
  }

  if (optOuts.size) {
    try {
      const db = getDbFromContext(context);
      for (const [phone, timestamp] of optOuts) await applyWhatsAppStop(db, phone, timestamp);
    } catch {
      console.error("WhatsApp opt-out could not be saved.");
      return new Response(null, { status: 500, headers });
    }
  }
  return new Response(null, { status: 200, headers });
}
