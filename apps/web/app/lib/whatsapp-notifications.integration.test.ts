import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import type { DatabaseClient } from "@edicut/db/client";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { ActionFunctionArgs } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { action as receiveWhatsAppWebhook } from "../routes/api-whatsapp-webhook";
import * as dbRuntime from "./db.server";
import { getWhatsAppPreference, notifyWhatsAppEvent, saveWhatsAppOptIn } from "./whatsapp-notifications.server";

const connection = process.env.WHATSAPP_TEST_DATABASE_URL;
const userId = "11111111-1111-4111-8111-111111111111";
const projectId = "22222222-2222-4222-8222-222222222222";
const orderId = "33333333-3333-4333-8333-333333333333";
const reviewId = "44444444-4444-4444-8444-444444444444";
const env = {
  APP_ENV: "production", APP_URL: "https://edicut.com",
  WHATSAPP_LIVE_ALERTS_ENABLED: "true", WHATSAPP_PHONE_NUMBER_ID: "123",
  WHATSAPP_ACCESS_TOKEN: "test", WHATSAPP_APP_SECRET: "test-secret", WHATSAPP_WEBHOOK_VERIFY_TOKEN: "test-verify",
  WHATSAPP_PAYMENT_TEMPLATE: "payment_received", WHATSAPP_REVIEW_TEMPLATE: "video_ready",
};
const context = { cloudflare: { env } } as unknown as ActionFunctionArgs["context"];

describe.skipIf(!connection)("WhatsApp notification database boundaries", () => {
  let client: ReturnType<typeof postgres>;
  let db: DatabaseClient;
  const send = vi.fn<typeof fetch>();

  beforeAll(async () => {
    const target = new URL(connection!);
    if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.pathname !== "/edicut_whatsapp_test") {
      throw new Error("WhatsApp tests require a disposable local database.");
    }
    client = postgres(connection!, { max: 5, onnotice: () => {} });
    db = drizzle(client) as unknown as DatabaseClient;
    await client.unsafe(`CREATE TABLE IF NOT EXISTS users (id uuid PRIMARY KEY, active boolean NOT NULL, deleted_at timestamptz);
      CREATE TABLE IF NOT EXISTS customer_subscriptions (id uuid PRIMARY KEY, owner_id uuid REFERENCES users(id), status text, deleted_at timestamptz);
      CREATE TABLE IF NOT EXISTS workspace_projects (id uuid PRIMARY KEY, owner_id uuid REFERENCES users(id), status text, billing_status text);`);
    const migration = readFileSync(new URL("../../../../supabase/migrations/20261206145218_whatsapp_notifications.sql", import.meta.url), "utf8");
    await client.unsafe(migration);
  });

  beforeEach(async () => {
    await client.unsafe("TRUNCATE whatsapp_notification_sends, whatsapp_notification_preferences, customer_subscriptions, workspace_projects, users");
    await client`INSERT INTO users (id, active) VALUES (${userId}, true)`;
    await client`INSERT INTO workspace_projects VALUES (${projectId}, ${userId}, 'review', 'paid')`;
    await client`INSERT INTO customer_subscriptions (id, owner_id, status) VALUES (${orderId}, ${userId}, 'paid')`;
    send.mockReset().mockImplementation(async () => Response.json({ messages: [{ id: "wamid.test" }] }));
    vi.stubGlobal("fetch", send);
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(async () => { await client?.end(); });

  it("requires consent and live configuration, then deduplicates concurrent sends", async () => {
    const event = { kind: "subscription-payment", recordId: orderId } as const;
    await notifyWhatsAppEvent(db, context, event);
    expect(send).not.toHaveBeenCalled();
    await saveWhatsAppOptIn(db, userId, "+12025550100");
    await notifyWhatsAppEvent(db, { cloudflare: { env: { ...env, WHATSAPP_LIVE_ALERTS_ENABLED: "false" } } }, event);
    await notifyWhatsAppEvent(db, { cloudflare: { env: { ...env, APP_URL: "http://localhost:3002" } } }, event);
    expect(send).not.toHaveBeenCalled();
    await Promise.all([notifyWhatsAppEvent(db, context, event), notifyWhatsAppEvent(db, context, event)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await client`SELECT status, message_id FROM whatsapp_notification_sends`).toEqual([{ status: "accepted", message_id: "wamid.test" }]);
  });

  it("enforces the monthly cap across concurrent events and ignores prior-month attempts", async () => {
    await saveWhatsAppOptIn(db, userId, "+12025550100");
    await client`INSERT INTO whatsapp_notification_sends (event_key) SELECT 'fixture-' || number FROM generate_series(1, 999) AS number`;
    await client`INSERT INTO whatsapp_notification_sends (event_key, reserved_at) VALUES ('prior-month', date_trunc('month', now(), 'UTC') - interval '1 second')`;
    await Promise.all([
      notifyWhatsAppEvent(db, context, { kind: "project-payment", recordId: projectId }),
      notifyWhatsAppEvent(db, context, { kind: "review-ready", recordId: projectId, reviewId }),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("honors a signed STOP and prevents later alerts", async () => {
    await saveWhatsAppOptIn(db, userId, "+12025550100");
    vi.spyOn(dbRuntime, "getDbFromContext").mockReturnValue(db);
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: {
      metadata: { phone_number_id: "123" }, messages: [{ from: "12025550100", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "STOP" } }],
    } }] }] });
    const signature = createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
    const request = new Request("https://edicut.com/api/whatsapp/webhook", { method: "POST", headers: {
      "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${signature}`,
    }, body });
    const response = await receiveWhatsAppWebhook({ request, context } as ActionFunctionArgs);
    expect(response.status).toBe(200);
    expect(await getWhatsAppPreference(db, userId)).toMatchObject({ enabled: false });
    await notifyWhatsAppEvent(db, context, { kind: "review-ready", recordId: projectId, reviewId });
    expect(send).not.toHaveBeenCalled();
  });
});
