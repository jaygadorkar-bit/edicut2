import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { getWhatsAppSender, getWhatsAppWebhookChallenge, normalizeWhatsAppPhone, readSignedWhatsAppWebhook, sendWhatsAppTemplate } from "./whatsapp-cloud.server";

const appSecret = "test-app-secret";

function webhook(body: string, signedBody = body) {
  const signature = createHmac("sha256", appSecret).update(signedBody).digest("hex");
  return new Request("https://example.com/api/whatsapp/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${signature}` },
    body,
  });
}

describe("WhatsApp Cloud API", () => {
  it("requires credentials and an international recipient number", () => {
    expect(getWhatsAppSender({ WHATSAPP_ACCESS_TOKEN: "test" })).toBeNull();
    expect(normalizeWhatsAppPhone("01711111111")).toBeNull();
    expect(normalizeWhatsAppPhone("+880 1711-111111")).toBe("+8801711111111");
  });

  it("posts the selected template and returns Meta’s message ID", async () => {
    const sender = getWhatsAppSender({ WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "test" })!;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ messages: [{ id: "wamid.test" }] }));
    await expect(sendWhatsAppTemplate(sender, { to: "+12025550100", name: "payment_received", language: "en_US", body: ["ORD-1234"] }, fetcher)).resolves.toBe("wamid.test");
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v23.0/123/messages");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test");
    expect(JSON.parse(String(init?.body))).toMatchObject({ to: "12025550100", type: "template", template: {
      name: "payment_received", language: { code: "en_US" }, components: [{ type: "body", parameters: [{ type: "text", text: "ORD-1234" }] }],
    } });
  });

  it("verifies the callback challenge and the exact signed bytes", async () => {
    const url = new URL("https://example.com/?hub.mode=subscribe&hub.verify_token=setup&hub.challenge=1234");
    expect(getWhatsAppWebhookChallenge(url, "setup")).toBe("1234");
    expect(getWhatsAppWebhookChallenge(url, "else!")).toBeNull();
    await expect(readSignedWhatsAppWebhook(webhook('{"text":"ভিডিও"}'), appSecret)).resolves.toEqual({ text: "ভিডিও" });
    await expect(readSignedWhatsAppWebhook(webhook('{"value":1}', '{"value":2}'), appSecret)).rejects.toMatchObject({ status: 401 });
    await expect(readSignedWhatsAppWebhook(webhook("x".repeat(262145)), appSecret)).rejects.toMatchObject({ status: 413 });
  });
});
