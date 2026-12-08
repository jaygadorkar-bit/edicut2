import { describe, expect, it, vi } from "vitest";
import {
  buildNickyPaymentUrl,
  cancelNickyPaymentRequest,
  cancelUnpaidNickyPaymentRequest,
  createNickyPaymentRequest,
  getNickyConfig,
  isNickyPaymentFullySettled,
  isNickyWebhookTokenValid,
  getNickyWebhookRequestId,
} from "./nicky.server";
import { isNickyPaymentUrl } from "./nicky";

const config = {
  apiKey: "test-api-key",
  appUrl: "https://edicut.test",
  receiverShortId: "EDICUT1",
  webhookToken: "a".repeat(48),
};
const orderId = "62f88b36-a9d5-4fa6-aa26-e040c3dbf26d";
const requestId = "9d4d98aa-f971-4d85-9f21-2b4b2fb99360";
const paymentRequest = {
  id: requestId,
  blockchainAssetId: "usd-fiat",
  amountNative: "3149.00",
  openAmountNative: "3149.00",
  status: "PaymentPending",
  bill: { shortId: "A1bc23", invoiceReference: orderId },
};
const saved = { config, orderId, requestId, requestShortId: "A1bc23", assetId: "usd-fiat", amountCents: 314900 };

describe("Nicky payment integration", () => {
  it("requires a key, receiver short ID, token and secure application URL", () => {
    expect(getNickyConfig({ env: {
      NICKY_API_KEY: config.apiKey,
      NICKY_RECEIVER_SHORT_ID: config.receiverShortId,
      NICKY_WEBHOOK_TOKEN: config.webhookToken,
      APP_URL: `${config.appUrl}/`,
    } })).toEqual(config);
    expect(getNickyConfig({ env: { NICKY_API_KEY: config.apiKey } })).toBeNull();
    expect(() => getNickyConfig({ env: {
      NICKY_API_KEY: config.apiKey,
      NICKY_RECEIVER_SHORT_ID: config.receiverShortId,
      NICKY_WEBHOOK_TOKEN: config.webhookToken,
      APP_URL: "http://edicut.test",
    } })).toThrow(/HTTPS/u);
    expect(() => getNickyConfig({ env: {
      NICKY_API_KEY: config.apiKey,
      NICKY_RECEIVER_SHORT_ID: config.receiverShortId,
      NICKY_WEBHOOK_TOKEN: config.webhookToken,
      APP_URL: "ftp://localhost",
    } })).toThrow(/HTTPS/u);
  });

  it("creates a USD request, registers the webhook and builds a safe hosted link", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json([{ id: "usd-fiat", assetTicker: "USD", isFiat: true }]))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ webHookType: "PaymentRequest_StatusChanged", url: `https://edicut.test/api/nicky/webhook/${config.webhookToken}` }))
      .mockResolvedValueOnce(Response.json(paymentRequest));
    const result = await createNickyPaymentRequest({
      config, orderId, amountCents: 314900, packageName: "Creator Pro",
      customerName: "Test Customer", customerEmail: "customer@example.test", packageSlug: "creator-pro", fetcher,
    });

    expect(result).toEqual({
      id: requestId, shortId: "A1bc23", assetId: "usd-fiat",
      url: "https://pay.nicky.me/payment-order/EDICUT1?paymentId=A1bc23",
    });
    const createRequest = fetcher.mock.calls[3];
    expect(String(createRequest[0])).toBe("https://api-public.pay.nicky.me/api/public/PaymentRequestPublicApi/create");
    expect(new Headers(createRequest[1]?.headers).get("X-Api-Key")).toBe(config.apiKey);
    expect(JSON.parse(String(createRequest[1]?.body))).toMatchObject({
      blockchainAssetId: "usd-fiat", amountExpectedNative: "3149.00", sendNotification: false,
      requester: { name: "Test Customer", email: "customer@example.test" },
      successUrl: `https://edicut.test/checkout/creator-pro?step=payment&subscription=${orderId}&payment=reported`,
      cancelUrl: `https://edicut.test/checkout/creator-pro?step=payment&subscription=${orderId}`,
    });
    expect(isNickyPaymentUrl(result.url)).toBe(true);
    expect(isNickyPaymentUrl("https://pay.nicky.me.attacker.test/payment-order/EDICUT1?paymentId=A1bc23")).toBe(false);
    expect(buildNickyPaymentUrl("EDICUT1", "A1bc23")).toBe(result.url);
  });

  it("fails closed when the USD asset or returned payment request does not match", async () => {
    const duplicateUsd = vi.fn().mockResolvedValue(Response.json([
      { id: "usd-1", assetTicker: "USD", isFiat: true },
      { id: "usd-2", assetTicker: "USD", isFiat: true },
    ]));
    await expect(createNickyPaymentRequest({
      config, orderId, amountCents: 314900, packageName: "Creator Pro",
      customerName: "Test", customerEmail: "customer@example.test", packageSlug: "creator-pro", fetcher: duplicateUsd,
    })).rejects.toThrow(/exactly one/u);

    const wrongAmount = vi.fn()
      .mockResolvedValueOnce(Response.json([{ id: "usd-fiat", assetTicker: "USD", isFiat: true }]))
      .mockResolvedValueOnce(Response.json([{ webHookType: "PaymentRequest_StatusChanged", url: `https://edicut.test/api/nicky/webhook/${config.webhookToken}` }]))
      .mockResolvedValueOnce(Response.json({ ...paymentRequest, amountNative: "3148.99" }));
    await expect(createNickyPaymentRequest({
      config, orderId, amountCents: 314900, packageName: "Creator Pro",
      customerName: "Test", customerEmail: "customer@example.test", packageSlug: "creator-pro", fetcher: wrongAmount,
    })).rejects.toThrow(/valid payment request/u);
  });

  it("requires authenticated read-back to show the exact request fully settled", async () => {
    const settled = { ...paymentRequest, status: "Finished", openAmountNative: "0.00" };
    const fetcher = vi.fn().mockResolvedValue(Response.json(settled));
    await expect(isNickyPaymentFullySettled({ ...saved, fetcher })).resolves.toBe(true);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("X-Api-Key")).toBe(config.apiKey);

    const overpaid = vi.fn().mockResolvedValue(Response.json({
      ...paymentRequest,
      id: requestId.toUpperCase(),
      status: "Finished",
      openAmountNative: "-0.01",
    }));
    await expect(isNickyPaymentFullySettled({ ...saved, fetcher: overpaid })).resolves.toBe(true);

    for (const overrides of [
      { openAmountNative: "0.01" },
      { status: "Canceled" },
      { status: "PaymentValidationRequired" },
      { amountNative: "3148.99" },
      { blockchainAssetId: "other-asset" },
      { bill: { ...paymentRequest.bill, shortId: "another" } },
      { bill: { ...paymentRequest.bill, invoiceReference: "different-order" } },
    ]) {
      const wrong = vi.fn().mockResolvedValue(Response.json({ ...settled, ...overrides }));
      await expect(isNickyPaymentFullySettled({ ...saved, fetcher: wrong })).resolves.toBe(false);
    }
  });

  it("cancels by the saved request short ID and rejects invalid webhook events", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(true));
    await expect(cancelNickyPaymentRequest({ config, requestShortId: "A1bc23", fetcher })).resolves.toBe(true);
    expect(String(fetcher.mock.calls[0][0])).toBe("https://api-public.pay.nicky.me/api/public/PaymentRequestPublicApi/cancel?shortId=A1bc23");

    const event = JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: requestId });
    expect(getNickyWebhookRequestId(event)).toBe(requestId);
    expect(getNickyWebhookRequestId(JSON.stringify({ WebHookType: "PaymentRequest_StatusChanged", ItemId: requestId.toUpperCase() }))).toBe(requestId);
    expect(isNickyWebhookTokenValid(config.webhookToken, "wrong-token")).toBe(false);
    expect(getNickyWebhookRequestId(JSON.stringify({ webHookType: "Other", itemId: requestId }))).toBeNull();
  });

  it("only cancels a pending request with its entire balance still due", async () => {
    for (const result of [
      { ...paymentRequest, openAmountNative: "3000.00" },
      { ...paymentRequest, status: "PaymentValidationRequired" },
    ]) {
      const fetcher = vi.fn().mockResolvedValueOnce(Response.json(result));
      await expect(cancelUnpaidNickyPaymentRequest({ ...saved, fetcher })).resolves.toBe(false);
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
    const canceled = vi.fn().mockResolvedValueOnce(Response.json({ ...paymentRequest, status: "Canceled" }));
    await expect(cancelUnpaidNickyPaymentRequest({ ...saved, fetcher: canceled })).resolves.toBe(true);
    expect(canceled).toHaveBeenCalledTimes(1);
  });

  it("accepts Nicky sequential GUIDs whose variant nibble is outside RFC 4122 [89ab]", async () => {
    const sequentialGuid = "61a15a3f-543f-4686-da4e-08df5501336d";
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json([{ id: "USD.USD", assetTicker: "USD", isFiat: true }]))
      .mockResolvedValueOnce(Response.json([{ webHookType: "PaymentRequest_StatusChanged", url: `https://edicut.test/api/nicky/webhook/${config.webhookToken}` }]))
      .mockResolvedValueOnce(Response.json({
        ...paymentRequest,
        id: sequentialGuid,
        blockchainAssetId: "USD.USD",
      }));
    const created = await createNickyPaymentRequest({
      config, orderId, amountCents: 314900, packageName: "Creator Pro",
      customerName: "Test", customerEmail: "customer@example.test", packageSlug: "creator-pro", fetcher,
    });
    expect(created.id).toBe(sequentialGuid);
    expect(fetcher.mock.calls[0][1]?.redirect).toBe("manual");
    expect(getNickyWebhookRequestId(JSON.stringify({ webHookType: "PaymentRequest_StatusChanged", itemId: sequentialGuid }))).toBe(sequentialGuid);

    const redirected = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://attacker.test" } }));
    await expect(createNickyPaymentRequest({
      config, orderId, amountCents: 314900, packageName: "Creator Pro",
      customerName: "Test", customerEmail: "customer@example.test", packageSlug: "creator-pro", fetcher: redirected,
    })).rejects.toThrow(/302/u);
  });
});
