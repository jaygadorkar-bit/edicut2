import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  paid: vi.fn(),
  unpaid: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  permanentDelete: vi.fn(),
  saveLink: vi.fn(),
  clearLink: vi.fn(),
  getForEmail: vi.fn(),
  markEmailed: vi.fn(),
  sendInvoiceEmail: vi.fn(),
  sendPaymentConfirmationEmail: vi.fn(),
  consumeLimit: vi.fn(),
  notify: vi.fn(),
  getNickyConfig: vi.fn(() => null),
  cancelNickyPaymentRequest: vi.fn(async () => true),
  reconcileNickyPayment: vi.fn(async () => false),
}));
vi.mock("./customer-subscriptions.server", async (original) => ({
  ...(await original<typeof import("./customer-subscriptions.server")>()),
  listAdminSubscriptions: mocks.list,
  markSubscriptionPaid: mocks.paid,
  markSubscriptionUnpaid: mocks.unpaid,
  deleteAdminSubscription: mocks.remove,
  restoreAdminSubscription: mocks.restore,
  permanentlyDeleteAdminSubscription: mocks.permanentDelete,
  saveAdminManualPaymentLink: mocks.saveLink,
  clearAdminManualPaymentLink: mocks.clearLink,
  getAdminSubscriptionOrderForInvoiceEmail: mocks.getForEmail,
  markManualPaymentEmailSent: mocks.markEmailed,
}));
vi.mock("./order-invoice-email.server", () => ({
  sendOrderInvoiceEmail: mocks.sendInvoiceEmail,
  sendPaymentReceivedEmail: mocks.sendPaymentConfirmationEmail,
}));
vi.mock("./usage-protection.server", () => ({
  consumeUsageLimit: mocks.consumeLimit,
}));
vi.mock("./chat-realtime.server", () => ({
  notifyChatAccessChange: mocks.notify,
}));
vi.mock("./nicky.server", async (original) => ({
  ...(await original<typeof import("./nicky.server")>()),
  getNickyConfig: mocks.getNickyConfig,
  cancelUnpaidNickyPaymentRequest: mocks.cancelNickyPaymentRequest,
}));
vi.mock("./nicky-orders.server", () => ({
  reconcileNickyPayment: mocks.reconcileNickyPayment,
}));
import { loadAdminOrders, mutateAdminOrder } from "./admin-orders.server";
import type { DatabaseClient } from "@edicut/db/client";
const clientId = "11111111-1111-4111-8111-111111111111",
  orderId = "22222222-2222-4222-8222-222222222222";
let summary: { total: number; paid: number; unpaid: number; trashed: number };
const where = vi.fn(async () => [summary]);
const db = {
  select: () => ({ from: () => ({ where }) }),
} as unknown as DatabaseClient;
const request = (query = "") =>
  new Request(`http://localhost:3002/site/node-logmin/clients${query}`);
beforeEach(() => {
  vi.clearAllMocks();
  summary = { total: 51, paid: 30, unpaid: 21, trashed: 4 };
  mocks.list.mockResolvedValue([]);
  mocks.paid.mockResolvedValue(true);
  mocks.unpaid.mockResolvedValue(true);
  mocks.remove.mockResolvedValue(true);
  mocks.restore.mockResolvedValue("restored");
  mocks.permanentDelete.mockResolvedValue(true);
  mocks.saveLink.mockResolvedValue(true);
  mocks.clearLink.mockResolvedValue(true);
  mocks.markEmailed.mockResolvedValue(true);
  mocks.sendInvoiceEmail.mockResolvedValue({ success: true });
  mocks.sendPaymentConfirmationEmail.mockResolvedValue({ success: true });
  mocks.consumeLimit.mockResolvedValue("allowed");
  mocks.getNickyConfig.mockReturnValue(null);
  mocks.cancelNickyPaymentRequest.mockResolvedValue(true);
  mocks.getForEmail.mockResolvedValue({
    subscription: {
      id: orderId,
      planName: "Creator Video",
      purchaseType: "single",
      addOns: [],
      subtotalCents: 8000,
      discountCents: 0,
      amountCents: 8000,
      currency: "USD",
      couponCode: null,
      status: "unpaid",
      paymentProvider: null,
      manualPaymentUrl: "https://pay.stripe.com/c/pay/saved_123",
      country: "US",
      phone: "+15551234567",
      createdAt: new Date("2026-10-15T00:00:00.000Z"),
    },
    name: "Alex Morgan",
    email: "alex@example.test",
    billingEmail: "billing@example.test",
    accountCountry: "United States",
    accountPhone: "+15551234567",
    address: "100 Main St",
    zipCode: "10001",
  });
  mocks.notify.mockResolvedValue(undefined);
});
describe("merged order reads", () => {
  it("defaults to all orders, with bounded results and a next-page flag", async () => {
    mocks.list.mockResolvedValue(
      Array.from({ length: 26 }, (_, id) => ({ subscription: { id } })),
    );
    const result = await loadAdminOrders(db, request());
    expect(result.status).toBe("all");
    expect(result.records).toHaveLength(25);
    expect(result.hasNext).toBe(true);
    expect(mocks.list).toHaveBeenCalledWith(db, 1, "all", undefined, undefined);
  });
  it("clamps pagination against the selected payment status", async () => {
    expect(
      (await loadAdminOrders(db, request("?status=paid&page=99"))).page,
    ).toBe(2);
    expect(mocks.list).toHaveBeenCalledWith(
      db,
      2,
      "paid",
      undefined,
      undefined,
    );
  });
  it("uses separate pagination and an owner constraint for a client's orders", async () => {
    await loadAdminOrders(
      db,
      request("?status=paid&page=99&orderPage=2"),
      clientId,
    );
    expect(mocks.list).toHaveBeenCalledWith(db, 2, "paid", undefined, clientId);
    expect(where).toHaveBeenCalled();
  });
  it("keeps the client owner constraint when opening an order event", async () => {
    await loadAdminOrders(
      db,
      request(`?event=${orderId}&orderPage=9`),
      clientId,
    );
    expect(mocks.list).toHaveBeenCalledWith(db, 1, "all", orderId, clientId);
  });
  it("loads trashed orders when status=trash", async () => {
    const result = await loadAdminOrders(db, request("?status=trash&page=1"));
    expect(result.status).toBe("trash");
    expect(result.summary.trashed).toBe(4);
    expect(mocks.list).toHaveBeenCalledWith(
      db,
      1,
      "trash",
      undefined,
      undefined,
    );
  });
  it("rejects malformed IDs before querying", async () => {
    await expect(
      loadAdminOrders(db, request("?event=bad")),
    ).rejects.toMatchObject({ status: 404 });
    await expect(loadAdminOrders(db, request(), "bad")).rejects.toMatchObject({
      status: 404,
    });
    expect(mocks.list).not.toHaveBeenCalled();
    expect(where).not.toHaveBeenCalled();
  });
});
describe("shared guarded order mutations", () => {
  const admin = { id: "admin", role: "admin", active: true };
  const form = (intent: string) => new FormData();
  async function submit(intent: string, actor = admin) {
    const data = form(intent);
    data.set("intent", intent);
    data.set("subscriptionId", orderId);
    data.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    return mutateAdminOrder(db, {}, actor, data);
  }
  it("records the authenticated admin and preserves the displayed revision", async () => {
    expect(await submit("mark-paid")).toHaveProperty("success");
    expect(mocks.paid).toHaveBeenCalledWith(
      db,
      orderId,
      "admin",
      "2026-10-16T00:00:00.000Z",
    );
  });
  it.each(["mark-unpaid", "delete-purchase"])(
    "retains the project-work guard for %s",
    async (intent) => {
      mocks.unpaid.mockResolvedValue(false);
      mocks.remove.mockResolvedValue(false);
      expect(await submit(intent)).toHaveProperty(
        "error",
        expect.stringContaining("project work"),
      );
      expect(mocks.notify).not.toHaveBeenCalled();
    },
  );
  it.each([
    { ...admin, active: false },
    { ...admin, role: "customer" },
  ])("rejects unauthorized actors", async (actor) => {
    await expect(submit("mark-paid", actor)).rejects.toMatchObject({
      status: 403,
    });
    expect(mocks.paid).not.toHaveBeenCalled();
  });
  it("reports a saved mutation honestly if live notification fails", async () => {
    mocks.notify.mockRejectedValue(new Error("Unavailable"));
    expect(await submit("mark-paid")).toMatchObject({
      success: expect.any(String),
      warning: expect.any(String),
    });
  });
  it("cancels the saved Nicky payment request before moving an unpaid order to Trash", async () => {
    const updatedAt = new Date("2026-10-16T00:00:00.000Z");
    mocks.getForEmail.mockResolvedValueOnce({
      subscription: {
        id: orderId,
        status: "unpaid",
        paymentProvider: "nicky",
        nickyPaymentRequestId: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360",
        nickyPaymentRequestShortId: "A1bc23",
        nickyAssetId: "usd",
        amountCents: 2000,
        updatedAt,
      },
    });
    const config = { apiKey: "test-api-key", appUrl: "https://edicut.test", receiverShortId: "EDICUT1", webhookToken: "a".repeat(48) };
    mocks.getNickyConfig.mockReturnValue(config);
    const form = new FormData();
    form.set("intent", "delete-purchase");
    form.set("subscriptionId", orderId);
    form.set("expectedUpdatedAt", updatedAt.toISOString());

    expect(await mutateAdminOrder(db, {}, admin, form)).toHaveProperty("success");
    expect(mocks.cancelNickyPaymentRequest).toHaveBeenCalledWith({
      config, orderId, requestId: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360",
      requestShortId: "A1bc23", assetId: "usd", amountCents: 2000,
    });
    expect(mocks.remove).toHaveBeenCalledWith(db, orderId, updatedAt.toISOString(), "A1bc23");
  });
  it("reconciles an unpaid Nicky order from Admin Orders and notifies workspace access when settled", async () => {
    const updatedAt = new Date("2026-10-16T00:00:00.000Z");
    const sub = {
      id: orderId,
      status: "unpaid",
      paymentProvider: "nicky",
      nickyPaymentRequestId: "61a15a3f-543f-4686-da4e-08df5501336d",
      nickyPaymentRequestShortId: "9LUWK8",
      nickyAssetId: "USD.USD",
      amountCents: 2000,
      updatedAt,
    };
    const config = { apiKey: "test-api-key", appUrl: "https://edicut.test", receiverShortId: "66SA4", webhookToken: "a".repeat(48) };
    mocks.getNickyConfig.mockReturnValue(config);
    mocks.getForEmail.mockResolvedValue({ subscription: sub });
    const form = new FormData();
    form.set("intent", "reconcile-nicky-payment");
    form.set("subscriptionId", orderId);
    form.set("expectedUpdatedAt", updatedAt.toISOString());

    mocks.reconcileNickyPayment.mockResolvedValueOnce(false);
    expect(await mutateAdminOrder(db, {}, admin, form)).toEqual({
      success: "Checked Nicky: payment is still pending.",
    });
    expect(mocks.notify).not.toHaveBeenCalled();

    mocks.reconcileNickyPayment.mockResolvedValueOnce(true);
    expect(await mutateAdminOrder(db, {}, admin, form)).toEqual({
      success: "Nicky confirmed settlement and payment has been recorded.",
    });
    expect(mocks.reconcileNickyPayment).toHaveBeenCalledWith(db, {}, config, sub);
    expect(mocks.notify).toHaveBeenCalledWith(db, {}, { subscriptionId: orderId });
  });
  it("validates and saves a pasted HTTPS payment link", async () => {
    const badForm = new FormData();
    badForm.set("intent", "save-payment-link");
    badForm.set("subscriptionId", orderId);
    badForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    badForm.set("paymentUrl", "http://insecure.example/pay");
    expect(await mutateAdminOrder(db, {}, admin, badForm)).toHaveProperty(
      "error",
      expect.stringContaining("HTTPS"),
    );
    expect(mocks.saveLink).not.toHaveBeenCalled();

    const goodForm = new FormData();
    goodForm.set("intent", "save-payment-link");
    goodForm.set("subscriptionId", orderId);
    goodForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    goodForm.set("paymentUrl", "https://pay.stripe.com/c/pay/live_abc");
    expect(await mutateAdminOrder(db, {}, admin, goodForm)).toHaveProperty("success");
    expect(mocks.saveLink).toHaveBeenCalledWith(
      db,
      orderId,
      "https://pay.stripe.com/c/pay/live_abc",
      "2026-10-16T00:00:00.000Z",
    );
  });
  it("sends the invoice email with payment link and updates the emailed timestamp", async () => {
    const emailForm = new FormData();
    emailForm.set("intent", "send-payment-link-email");
    emailForm.set("subscriptionId", orderId);
    emailForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    emailForm.set("paymentUrl", "https://pay.stripe.com/c/pay/new_999");

    const result = await mutateAdminOrder(
      db,
      {},
      admin,
      emailForm,
      request(),
    );
    expect(result).toHaveProperty("success", expect.stringContaining("billing@example.test"));
    expect(mocks.saveLink).toHaveBeenCalledWith(
      db,
      orderId,
      "https://pay.stripe.com/c/pay/new_999",
      "2026-10-16T00:00:00.000Z",
    );
    expect(mocks.sendInvoiceEmail).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orderId,
        recipientEmail: "billing@example.test",
        paymentUrl: "https://pay.stripe.com/c/pay/new_999",
      }),
    );
    expect(mocks.markEmailed).toHaveBeenCalledWith(db, orderId);
  });
  it("sends a payment received confirmation email only for paid orders", async () => {
    const confirmForm = new FormData();
    confirmForm.set("intent", "send-payment-confirmation-email");
    confirmForm.set("subscriptionId", orderId);
    confirmForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");

    const unpaidResult = await mutateAdminOrder(
      db,
      {},
      admin,
      confirmForm,
      request(),
    );
    expect(unpaidResult).toHaveProperty(
      "error",
      expect.stringContaining("not marked as paid"),
    );
    expect(mocks.sendPaymentConfirmationEmail).not.toHaveBeenCalled();

    const paidAt = new Date("2026-10-16T12:00:00.000Z");
    mocks.getForEmail.mockResolvedValueOnce({
      subscription: {
        id: orderId,
        planName: "Creator Video",
        purchaseType: "single",
        addOns: [],
        subtotalCents: 8000,
        discountCents: 0,
        amountCents: 8000,
        currency: "USD",
        couponCode: null,
        status: "paid",
        paidAt,
        paymentProvider: null,
        manualPaymentUrl: null,
        country: "US",
        phone: "+15551234567",
        createdAt: new Date("2026-10-15T00:00:00.000Z"),
      },
      name: "Alex Morgan",
      email: "alex@example.test",
      billingEmail: "billing@example.test",
      accountCountry: "United States",
      accountPhone: "+15551234567",
      address: "100 Main St",
      zipCode: "10001",
    });

    const paidResult = await mutateAdminOrder(
      db,
      {},
      admin,
      confirmForm,
      request(),
    );
    expect(paidResult).toHaveProperty(
      "success",
      expect.stringContaining("billing@example.test"),
    );
    expect(mocks.sendPaymentConfirmationEmail).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orderId,
        recipientEmail: "billing@example.test",
        paidAt,
      }),
    );
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("restores trashed orders and explains duplicate package conflicts", async () => {
    expect(await submit("restore-purchase")).toHaveProperty(
      "success",
      expect.stringContaining("restored"),
    );
    expect(mocks.restore).toHaveBeenCalledWith(
      db,
      orderId,
      "2026-10-16T00:00:00.000Z",
    );
    expect(mocks.notify).toHaveBeenCalledTimes(1);

    mocks.restore.mockResolvedValueOnce("conflict");
    expect(await submit("restore-purchase")).toHaveProperty(
      "error",
      expect.stringContaining("active unpaid order"),
    );
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });
  it("permanently deletes trashed orders and reports guard failures", async () => {
    expect(await submit("permanently-delete-purchase")).toHaveProperty(
      "success",
      expect.stringContaining("permanently deleted"),
    );
    expect(mocks.permanentDelete).toHaveBeenCalledWith(
      db,
      orderId,
      "2026-10-16T00:00:00.000Z",
    );

    mocks.permanentDelete.mockResolvedValueOnce(false);
    expect(await submit("permanently-delete-purchase")).toHaveProperty(
      "error",
      expect.stringContaining("cannot be permanently deleted"),
    );
  });

  it("blocks manual invoice and payment emails when those events are turned off in Mail Templates", async () => {
    where.mockResolvedValueOnce([
      {
        key: "mail_event_templates",
        value: JSON.stringify({
          invoice_sent: { enabled: false },
          payment_received: { enabled: false },
        }),
      } as never,
    ]);
    const invoiceForm = new FormData();
    invoiceForm.set("intent", "send-payment-link-email");
    invoiceForm.set("subscriptionId", orderId);
    invoiceForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    const invoiceResult = await mutateAdminOrder(db, {}, admin, invoiceForm, request());
    expect(invoiceResult).toHaveProperty("error", expect.stringContaining("turned off"));
    expect(mocks.sendInvoiceEmail).not.toHaveBeenCalled();

    mocks.getForEmail.mockResolvedValueOnce({
      subscription: {
        id: orderId,
        planName: "Creator Video",
        purchaseType: "single",
        addOns: [],
        subtotalCents: 8000,
        discountCents: 0,
        amountCents: 8000,
        currency: "USD",
        couponCode: null,
        status: "paid",
        paidAt: new Date("2026-10-16T12:00:00.000Z"),
        paymentProvider: null,
        manualPaymentUrl: null,
        country: "US",
        phone: "+15551234567",
        createdAt: new Date("2026-10-15T00:00:00.000Z"),
      },
      name: "Alex Morgan",
      email: "alex@example.test",
      billingEmail: "billing@example.test",
      accountCountry: "United States",
      accountPhone: "+15551234567",
      address: "100 Main St",
      zipCode: "10001",
    });
    where.mockResolvedValueOnce([
      {
        key: "mail_event_templates",
        value: JSON.stringify({
          invoice_sent: { enabled: false },
          payment_received: { enabled: false },
        }),
      } as never,
    ]);
    const confirmForm = new FormData();
    confirmForm.set("intent", "send-payment-confirmation-email");
    confirmForm.set("subscriptionId", orderId);
    confirmForm.set("expectedUpdatedAt", "2026-10-16T00:00:00.000Z");
    const confirmResult = await mutateAdminOrder(db, {}, admin, confirmForm, request());
    expect(confirmResult).toHaveProperty("error", expect.stringContaining("turned off"));
    expect(mocks.sendPaymentConfirmationEmail).not.toHaveBeenCalled();
  });
});
