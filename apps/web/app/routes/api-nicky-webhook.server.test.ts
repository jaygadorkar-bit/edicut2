import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDbFromContext: vi.fn(() => ({ db: true })),
  getUnpaidSubscriptionByNickyRequestId: vi.fn(),
  listPendingNickySubscriptionsForSweep: vi.fn(async () => []),
  markSubscriptionPaidByNicky: vi.fn(async () => true),
  runMailTask: vi.fn(async (_context: unknown, task: () => unknown) => task()),
  notifySubscriptionPaymentReceived: vi.fn(),
  queueTelegramOrderNotice: vi.fn(),
  scheduleApplicationErrorCapture: vi.fn(),
}));

vi.mock("../lib/db.server", () => ({ getDbFromContext: mocks.getDbFromContext }));
vi.mock("../lib/customer-subscriptions.server", () => ({
  getUnpaidSubscriptionByNickyRequestId: mocks.getUnpaidSubscriptionByNickyRequestId,
  listPendingNickySubscriptionsForSweep: mocks.listPendingNickySubscriptionsForSweep,
  markSubscriptionPaidByNicky: mocks.markSubscriptionPaidByNicky,
}));
vi.mock("../lib/mail-templates.server", () => ({
  notifySubscriptionPaymentReceived: mocks.notifySubscriptionPaymentReceived,
  runMailTask: mocks.runMailTask,
}));
vi.mock("../lib/telegram-notifications.server", () => ({
  queueTelegramOrderNotice: mocks.queueTelegramOrderNotice,
}));
vi.mock("../lib/application-error-log.server", () => ({ scheduleApplicationErrorCapture: mocks.scheduleApplicationErrorCapture }));

import { action, loader } from "./api-nicky-webhook";
import { reconcilePendingNickyPayments } from "../lib/nicky-orders.server";

const token = "b".repeat(48);
const requestId = "9d4d98aa-f971-4d85-9f21-2b4b2fb99360";
const requestShortId = "A1bc23";
const context = { cf: { env: {
  APP_URL: "https://edicut.com",
  NICKY_API_KEY: "test-api-key",
  NICKY_RECEIVER_SHORT_ID: "EDICUT1",
  NICKY_WEBHOOK_TOKEN: token,
} } };
const saved = {
  id: "62f88b36-a9d5-4fa6-aa26-e040c3dbf26d",
  planName: "Creator Pro",
  purchaseType: "monthly",
  nickyPaymentRequestId: requestId,
  nickyPaymentRequestShortId: requestShortId,
  nickyAssetId: "usd-fiat",
  amountCents: 314900,
  currency: "USD",
  paymentProvider: "nicky",
  status: "unpaid",
};

function args(body: string, requestToken = token, method = "POST") {
  return {
    request: new Request(`https://edicut.com/api/nicky/webhook/${requestToken}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "POST" ? body : undefined,
    }),
    params: { token: requestToken },
    context,
  } as Parameters<typeof action>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDbFromContext.mockReturnValue({ db: true });
  mocks.getUnpaidSubscriptionByNickyRequestId.mockResolvedValue(saved);
  mocks.markSubscriptionPaidByNicky.mockResolvedValue(true);
  mocks.runMailTask.mockImplementation(async (_context, task) => task());
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    id: requestId,
    blockchainAssetId: "usd-fiat",
    amountNative: "3149.00",
    openAmountNative: "0.00",
    status: "Finished",
    bill: { shortId: requestShortId, invoiceReference: saved.id },
  })));
});

afterEach(() => vi.unstubAllGlobals());

describe("Nicky payment webhook", () => {
  it("marks an order paid only after the Nicky API confirms exact settlement", async () => {
    const body = JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId });
    const response = await action(args(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(mocks.getUnpaidSubscriptionByNickyRequestId).toHaveBeenCalledWith({ db: true }, requestId);
    expect(mocks.markSubscriptionPaidByNicky).toHaveBeenCalledWith({ db: true }, {
      id: saved.id, requestId, requestShortId, assetId: "usd-fiat", amountCents: 314900,
    });
    expect(mocks.notifySubscriptionPaymentReceived).toHaveBeenCalledWith({ db: true }, context, saved.id);
    expect(mocks.queueTelegramOrderNotice).toHaveBeenCalledWith(context, expect.objectContaining({
      orderId: saved.id, kind: "subscription", amountCents: 314900, currency: "USD",
    }), { db: true });
  });

  it("rejects an invalid callback token before database or Nicky API work", async () => {
    const response = await action(args(JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId }), "c".repeat(48)));
    expect(response.status).toBe(401);
    expect(mocks.getUnpaidSubscriptionByNickyRequestId).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("acknowledges non-settled or malformed events without changing the order", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      id: requestId, blockchainAssetId: "usd-fiat", amountNative: "3149.00",
      openAmountNative: "0.01", bill: { shortId: requestShortId },
    })));
    const body = JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId });
    const response = await action(args(body));
    expect(response.status).toBe(200);
    expect(mocks.markSubscriptionPaidByNicky).not.toHaveBeenCalled();

    const invalid = await action(args(JSON.stringify({ webHookType: "Other", itemId: requestId })));
    expect(invalid.status).toBe(200);
    expect(mocks.getUnpaidSubscriptionByNickyRequestId).toHaveBeenCalledTimes(1);
  });

  it("enforces callback method and body limits", async () => {
    expect((await loader()).status).toBe(405);
    expect((await action(args("", token, "GET"))).status).toBe(405);
    expect((await action(args("x".repeat(32 * 1024 + 1)))).status).toBe(413);
    expect(mocks.getUnpaidSubscriptionByNickyRequestId).not.toHaveBeenCalled();
  });

  it("returns a retryable error if the authenticated Nicky check fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network unavailable"); }));
    const response = await action(args(JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId })));
    expect(response.status).toBe(500);
    expect(mocks.markSubscriptionPaidByNicky).not.toHaveBeenCalled();
    expect(mocks.scheduleApplicationErrorCapture).toHaveBeenCalled();
  });
  it("returns a retryable error when a settled request remains unpaid locally", async () => {
    mocks.markSubscriptionPaidByNicky.mockResolvedValue(false);
    const response = await action(args(JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId })));
    expect(response.status).toBe(500);
    expect(mocks.notifySubscriptionPaymentReceived).not.toHaveBeenCalled();
  });

  it("sweeps pending Nicky orders on schedule and isolates individual failures", async () => {
    mocks.listPendingNickySubscriptionsForSweep.mockResolvedValueOnce([
      saved,
      { ...saved, id: "72f88b36-a9d5-4fa6-aa26-e040c3dbf26d", nickyPaymentRequestId: "71a15a3f-543f-4686-da4e-08df5501336d" },
    ]);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({
        id: requestId, blockchainAssetId: "usd-fiat", amountNative: "3149.00",
        openAmountNative: "0.00", status: "Finished", bill: { shortId: requestShortId, invoiceReference: saved.id },
      }))
      .mockRejectedValueOnce(new Error("transient nicky outage")));

    const result = await reconcilePendingNickyPayments({ db: true } as never, context, 20);
    expect(result).toEqual({ checked: 2, settled: 1, errors: 1 });
    expect(mocks.markSubscriptionPaidByNicky).toHaveBeenCalledTimes(1);
  });
});
