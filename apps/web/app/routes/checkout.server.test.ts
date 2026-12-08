import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PricingPackage } from "../lib/pricing.server";

const mocks = vi.hoisted(() => {
  const profileUpdateWhere = vi.fn(async () => []);
  const profileUpdateSet = vi.fn(() => ({ where: profileUpdateWhere }));
  const profileUpdate = vi.fn(() => ({ set: profileUpdateSet }));
  const db = { insert: vi.fn(), execute: vi.fn(), update: profileUpdate };
  return {
  requireUserId: vi.fn<typeof import("../lib/session.server").requireUserId>(async () => "user-1"),
  consumeUsageLimit: vi.fn(async () => "allowed"),
  requestBodyExceedsLimit: vi.fn(() => false),
  getDbFromContext: vi.fn(() => db),
  profileUpdateSet,
  findAffiliateByCode: vi.fn(),
  findCouponForQuote: vi.fn(),
  attributeAffiliateSubscription: vi.fn(async () => true),
  getPricingPackages: vi.fn<() => Promise<PricingPackage[]>>(async () => []),
  getLatestCustomerContact: vi.fn(),
  getUserBillingProfile: vi.fn(),
  getOwnedSubscription: vi.fn(),
  getUnpaidSubscriptionForPackage: vi.fn(),
  claimCryptomusInvoice: vi.fn(),
  saveCryptomusInvoice: vi.fn(),
  claimNickyPaymentRequest: vi.fn(),
  hasNickySubscriptionSchema: vi.fn(),
  releaseCancelledNickyPaymentRequest: vi.fn(),
  saveNickyPaymentRequest: vi.fn(),
  saveUnpaidSubscription: vi.fn(),
  createCryptomusInvoice: vi.fn(),
  getCryptomusConfig: vi.fn(),
  cancelUnpaidNickyPaymentRequest: vi.fn(),
  createNickyPaymentRequest: vi.fn(),
  getNickyConfig: vi.fn(),
  reconcileNickyPayment: vi.fn(),
  queueTelegramOrderNotice: vi.fn(),
  };
});
vi.mock("../lib/session.server", () => ({ requireUserId: mocks.requireUserId }));
vi.mock("../lib/usage-protection.server", () => ({ consumeUsageLimit: mocks.consumeUsageLimit, requestBodyExceedsLimit: mocks.requestBodyExceedsLimit }));
vi.mock("../lib/db.server", () => ({ getDbFromContext: mocks.getDbFromContext }));
vi.mock("../lib/customer-subscriptions.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/customer-subscriptions.server")>(),
  getLatestCustomerContact: mocks.getLatestCustomerContact,
  getUserBillingProfile: mocks.getUserBillingProfile,
  getOwnedSubscription: mocks.getOwnedSubscription,
  getUnpaidSubscriptionForPackage: mocks.getUnpaidSubscriptionForPackage,
  claimCryptomusInvoice: mocks.claimCryptomusInvoice,
  saveCryptomusInvoice: mocks.saveCryptomusInvoice,
  claimNickyPaymentRequest: mocks.claimNickyPaymentRequest,
  hasNickySubscriptionSchema: mocks.hasNickySubscriptionSchema,
  releaseCancelledNickyPaymentRequest: mocks.releaseCancelledNickyPaymentRequest,
  saveNickyPaymentRequest: mocks.saveNickyPaymentRequest,
  saveUnpaidSubscription: mocks.saveUnpaidSubscription,
}));
vi.mock("../lib/cryptomus.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/cryptomus.server")>(),
  createCryptomusInvoice: mocks.createCryptomusInvoice,
  getCryptomusConfig: mocks.getCryptomusConfig,
}));
vi.mock("../lib/nicky.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/nicky.server")>(),
  cancelUnpaidNickyPaymentRequest: mocks.cancelUnpaidNickyPaymentRequest,
  createNickyPaymentRequest: mocks.createNickyPaymentRequest,
  getNickyConfig: mocks.getNickyConfig,
}));
vi.mock("../lib/nicky-orders.server", () => ({
  reconcileNickyPayment: mocks.reconcileNickyPayment,
}));
vi.mock("../lib/cryptomus", () => ({
  isCryptomusPaymentUrl: (value: unknown) => typeof value === "string" && value.startsWith("https://pay.cryptomus.com/"),
  isActiveCryptomusInvoice: (value: unknown, expiresAt: unknown) => typeof value === "string" && value.startsWith("https://pay.cryptomus.com/") && new Date(expiresAt as string).valueOf() > Date.now(),
}));
vi.mock("../lib/telegram-notifications.server", () => ({ queueTelegramOrderNotice: mocks.queueTelegramOrderNotice }));
vi.mock("../lib/pricing.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/pricing.server")>(),
  getPricingPackages: mocks.getPricingPackages,
}));
vi.mock("../lib/marketing.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/marketing.server")>(),
  findAffiliateByCode: mocks.findAffiliateByCode,
  findCouponForQuote: mocks.findCouponForQuote,
}));
vi.mock("../lib/affiliate-program.server", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/affiliate-program.server")>(),
  attributeAffiliateSubscription: mocks.attributeAffiliateSubscription,
}));
import { configuredEditingPackage, defaultPricingPackages, publicPricingPackages } from "../lib/pricing.server";
import { PAYMENT_TEST_PACKAGE_SLUG } from "../lib/subscriptions";
import { action, loader } from "./checkout";

function args(query = "", values?: Record<string, string>, slug = "creator-pro", context: unknown = {}) {
  const body = values ? new URLSearchParams(values) : undefined;
  const request = new Request(`http://localhost:3002/checkout/${slug}${query}`, body ? { method: "POST", body } : {});
  return { request, url: new URL(request.url), pattern: "/checkout/:slug", params: { slug }, context } as Parameters<typeof loader>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUserId.mockResolvedValue("user-1");
  mocks.consumeUsageLimit.mockResolvedValue("allowed");
  mocks.requestBodyExceedsLimit.mockReturnValue(false);
  mocks.findCouponForQuote.mockResolvedValue({ error: "Coupon not found." });
  mocks.getPricingPackages.mockResolvedValue(defaultPricingPackages);
  mocks.findAffiliateByCode.mockResolvedValue(null);
  mocks.attributeAffiliateSubscription.mockResolvedValue(true);
  mocks.getLatestCustomerContact.mockResolvedValue(null);
  mocks.getUserBillingProfile.mockResolvedValue(null);
  mocks.getOwnedSubscription.mockResolvedValue({ id: "saved-id", status: "unpaid", amountCents: 314900, country: "BD", phone: "+8801712345678" });
  mocks.getUnpaidSubscriptionForPackage.mockResolvedValue(null);
  mocks.claimCryptomusInvoice.mockResolvedValue(true);
  mocks.saveCryptomusInvoice.mockResolvedValue(true);
  mocks.claimNickyPaymentRequest.mockResolvedValue(new Date("2026-12-08T12:00:00Z"));
  mocks.hasNickySubscriptionSchema.mockResolvedValue(true);
  mocks.saveNickyPaymentRequest.mockResolvedValue(true);
  mocks.getCryptomusConfig.mockReturnValue({ merchantId: "merchant-id", paymentApiKey: "private-test-key", appUrl: "https://edicut.test" });
  mocks.getNickyConfig.mockReturnValue(null);
  mocks.createNickyPaymentRequest.mockResolvedValue({ id: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360", shortId: "A1bc23", assetId: "usd-fiat", url: "https://pay.nicky.me/payment-order/EDICUT1?paymentId=A1bc23" });
  mocks.createCryptomusInvoice.mockResolvedValue({ uuid: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360", url: "https://pay.cryptomus.com/pay/test", expiresAt: new Date(Date.now() + 60_000) });
  mocks.saveUnpaidSubscription.mockResolvedValue({ id: "saved-id", planName: "Max", amountCents: 314900, currency: "USD" });
});

describe("checkout sign-in redirects", () => {
  it.each([
    ["GET", loader],
    ["POST", action],
  ] as const)("returns to the checkout page after sign-in from a %s data request", async (method, handler) => {
    const { requireUserId } = await vi.importActual<typeof import("../lib/session.server")>("../lib/session.server");
    mocks.requireUserId.mockImplementationOnce(requireUserId);
    const query = "?addon=short-form&coupon=SAVE10&ref=PARTNER-1";
    const input = args(query, undefined, "single-creator");
    const dataUrl = new URL(`${input.url.pathname}.data${query}&_routes=routes%2Fcheckout`, input.url);
    const response = await handler({ ...input, request: new Request(dataUrl, { method }) }).catch((error: unknown) => error);

    if (!(response instanceof Response)) throw new Error("Expected checkout to redirect to sign-in", { cause: response });
    expect(response.status).toBe(302);
    const signInUrl = new URL(response.headers.get("Location")!, input.url);
    expect(signInUrl.pathname).toBe("/signin");
    expect(signInUrl.searchParams.get("redirectTo")).toBe(`/checkout/single-creator${query}`);
  });
});

describe("payment-first checkout", () => {
  const demoContext = { cf: { env: { CHECKOUT_DEMO_MODE: "true" } } };

  it("loads a demo payment step without reading a saved purchase", async () => {
    const result = await loader(args("?step=payment&subscription=existing-id&addon=thumbnail", undefined, "single-creator", demoContext));

    expect(result).toMatchObject({ paymentStep: true, demoMode: true, savedSubscription: null });
    expect(result.addOns).toEqual([]);
    expect(mocks.getOwnedSubscription).not.toHaveBeenCalled();
    expect(mocks.getLatestCustomerContact).not.toHaveBeenCalled();
  });

  it("loads the explicit localhost demo URL without a saved purchase", async () => {
    const result = await loader(args("?step=payment&demo=1"));

    expect(result).toMatchObject({ paymentStep: true, demoMode: true, savedSubscription: null });
    expect(mocks.getOwnedSubscription).not.toHaveBeenCalled();
  });

  it("starts a demo checkout without saving data or calling payment services", async () => {
    const response = await action(args("", {
      intent: "start-checkout", packageSlug: "creator-pro", country: "BD", phone: "+880 1712 345678",
    }, "creator-pro", demoContext));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/creator-pro?step=payment&demo=1");
    expect(mocks.consumeUsageLimit).toHaveBeenCalledWith(expect.objectContaining({ key: "demo:user-1" }));
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.getUnpaidSubscriptionForPackage).not.toHaveBeenCalled();
    expect(mocks.profileUpdateSet).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
    expect(mocks.getCryptomusConfig).not.toHaveBeenCalled();
    expect(mocks.claimCryptomusInvoice).not.toHaveBeenCalled();
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();
    expect(mocks.saveCryptomusInvoice).not.toHaveBeenCalled();
  });

  it("simulates payment only as a UI result and never updates a purchase", async () => {
    const result = await action(args("", {
      intent: "simulate-demo-payment", packageSlug: "creator-pro",
    }, "creator-pro", demoContext));

    expect(result).toEqual({ demoResult: "success" });
    expect(mocks.getOwnedSubscription).not.toHaveBeenCalled();
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });

  it("simulates Nicky consent and settlement without calling either payment provider", async () => {
    const fields = { intent: "simulate-demo-payment", packageSlug: "creator-pro", cryptoProvider: "nicky" };
    expect(await action(args("?demo=1", fields))).toHaveProperty("error");
    expect(await action(args("?demo=1", { ...fields, nickyDataConsent: "yes" }))).toEqual({ demoResult: "success", demoProvider: "nicky" });
    expect(mocks.getOwnedSubscription).not.toHaveBeenCalled();
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.createNickyPaymentRequest).not.toHaveBeenCalled();
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();
  });

  it("blocks live Cryptomus invoice creation when demo mode is active", async () => {
    const response = await action(args("?step=payment", {
      intent: "create-cryptomus-invoice", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }, "creator-pro", demoContext));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(403);
    expect(mocks.getCryptomusConfig).not.toHaveBeenCalled();
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();
  });

  it("rejects forged demo payment requests when the server flag is disabled", async () => {
    const response = await action(args("?step=payment", {
      intent: "simulate-demo-payment", packageSlug: "creator-pro",
    }, "creator-pro", { cf: { env: { CHECKOUT_DEMO_MODE: "false" } } }));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(403);
  });

  it.each(["creator", "creator-plus", "creator-pro"])("rejects per-video add-ons for monthly package %s before pricing or saving", async slug => {
    for (const addon of ["thumbnail", "short-form"]) {
      if (addon === "thumbnail") {
        const result = await loader(args(`?addon=${addon}`, undefined, slug));
        expect(result.addOns).toEqual([]);
      } else {
        await expect(loader(args(`?addon=${addon}`, undefined, slug))).rejects.toMatchObject({ status: 400 });
      }
      expect(await action(args("", { intent: "start-checkout", packageSlug: slug, country: "US", phone: "+12025550123", addon }, slug))).toMatchObject({ error: expect.stringContaining("valid package add-ons") });
    }
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.findCouponForQuote).not.toHaveBeenCalled();
  });
  it("preserves historical monthly add-on snapshots on the payment step", async () => {
    mocks.getOwnedSubscription.mockResolvedValueOnce({ id: "saved-id", status: "unpaid", subtotalCents: 316600, amountCents: 316600, addOns: [{ id: "thumbnail", label: "Custom thumbnail", amountCents: 1700 }] });
    const result = await loader(args("?step=payment&subscription=saved-id&addon=short-form"));
    expect(result.total).toBe(3166);
    expect(result.addOns).toEqual([{ id: "thumbnail", label: "Custom thumbnail", amountCents: 1700 }]);
  });
  it("starts a fresh monthly review without retired per-video extras from a saved selection", async () => {
    mocks.getOwnedSubscription.mockResolvedValueOnce({ id: "saved-id", status: "unpaid", addOns: [{ id: "thumbnail", label: "Custom thumbnail", amountCents: 2000 }] });
    const result = await loader(args("?subscription=saved-id"));
    expect(result.addOns).toEqual([]);
    expect(result.total).toBe(1440);
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
  });
  it("ignores the retired thumbnail add-on and prices the remaining extra", async () => {
    const result = await loader(args("?addon=thumbnail&addon=short-form&coupon=SAVE10&amountCents=1", undefined, "single-creator"));
    expect(result.total).toBe(100);
    expect(result.addOns).toEqual([{ id: "short-form", label: "Short-form video", amountCents: 2000 }]);
    expect(mocks.findCouponForQuote).toHaveBeenCalledWith(expect.anything(), "SAVE10", 10000, "user-1");
  });
  it("rejects a new thumbnail add-on charge", async () => {
    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-id", planName: "Creator Video", amountCents: 12900, currency: "USD" });
    const result = await action(args("", { intent: "start-checkout", packageSlug: "single-creator", country: "US", phone: "+12025550123", addon: "thumbnail", addOnPrice: "1", amountCents: "1" }, "single-creator"));
    expect(result).toMatchObject({ error: expect.stringContaining("valid package add-ons") });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });
  it("rejects unknown add-ons before any save or coupon lookup", async () => {
    expect(await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", addon: "free-upgrade" }))).toMatchObject({ error: expect.stringContaining("valid package add-ons") });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.findCouponForQuote).not.toHaveBeenCalled();
  });
  it("quotes coupon previews with selected extras and returns the quoted subtotal", async () => {
    mocks.findCouponForQuote.mockResolvedValueOnce({ coupon: { code: "SAVE10" }, discountCents: 1000, discountedTotalCents: 9000 });
    const result = await action(args("", { intent: "validate-coupon", packageSlug: "single-creator", couponCode: "SAVE10", addon: "short-form" }, "single-creator"));
    expect(result).toMatchObject({ couponPreview: { subtotalCents: 10000 } });
    expect(mocks.findCouponForQuote).toHaveBeenCalledWith(expect.anything(), "SAVE10", 10000, "user-1");
  });
  it("does not expose affiliate account details when validating an affiliate coupon", async () => {
    mocks.findCouponForQuote.mockResolvedValueOnce({
      coupon: { code: "EDIT10" }, discountCents: 14400, discountedTotalCents: 129600,
      affiliate: { id: "affiliate-1", userId: "affiliate-user", code: "PARTNER-1", commissionRateBps: 1000 },
    });

    const result = await action(args("", { intent: "validate-coupon", packageSlug: "creator-pro", couponCode: "EDIT10" }));

    expect(result).toMatchObject({ couponCode: "EDIT10", couponPreview: { code: "EDIT10", discountCents: 14400 } });
    expect(result).not.toHaveProperty("affiliate");
  });
  it("loads payment totals and add-ons from the saved snapshot despite URL and catalog price changes", async () => {
    mocks.getOwnedSubscription.mockResolvedValueOnce({ id: "saved-id", status: "unpaid", subtotalCents: 12900, amountCents: 12900, addOns: [{ id: "thumbnail", label: "Custom thumbnail", amountCents: 2000 }] });
    const result = await loader(args("?step=payment&subscription=saved-id&addon=short-form&amount=1", undefined, "single-creator"));
    expect(result.total).toBe(129);
    expect(result.addOns.map(item => item.id)).toEqual(["thumbnail"]);
  });
  it("restores saved add-ons on return to review", async () => {
    mocks.getOwnedSubscription.mockResolvedValueOnce({ id: "saved-id", status: "unpaid", addOns: [{ id: "short-form", label: "Short-form video", amountCents: 2000 }] });
    expect((await loader(args("?subscription=saved-id", undefined, "single-creator"))).total).toBe(100);
  });
  it("loads the card billing step with prefilled profile billing details and fallback contact", async () => {
    mocks.getUserBillingProfile.mockResolvedValueOnce({
      fullName: "Alex Morgan",
      email: "billing@example.com",
      country: "",
      phone: "",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
    });
    mocks.getLatestCustomerContact.mockResolvedValueOnce({ country: "BD", phone: "+8801712345678" });
    const result = await loader(args("?step=card&subscription=saved-id", undefined, "single-creator"));
    expect(result.billingProfile).toEqual({
      fullName: "Alex Morgan",
      email: "billing@example.com",
      country: "BD",
      phone: "+8801712345678",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
    });
    expect(mocks.getLatestCustomerContact).toHaveBeenCalledWith(expect.anything(), "user-1");
  });

  it("loads plan review without reading contact details", async () => {
    const result = await loader(args());
    expect(result.editingPackage.name).toBe("Max");
    expect(result.total).toBe(1440);
    expect(result.paymentStep).toBe(false);
    expect(mocks.getPricingPackages).toHaveBeenCalledOnce();
    expect(mocks.requireUserId).toHaveBeenCalled();
    expect(mocks.getLatestCustomerContact).not.toHaveBeenCalled();
  });

  it("loads only an owned saved payment record and ignores client amount/status", async () => {
    const result = await loader(args("?step=payment&subscription=saved-id&ref=partner-1&amount=1&paid=true"));
    expect(result.paymentStep).toBe(true);
    expect(result.total).toBe(1440);
    expect(result.affiliateCode).toBe("PARTNER-1");
    expect(mocks.getOwnedSubscription).toHaveBeenCalledWith(expect.anything(), "user-1", "saved-id", "creator-pro");
    expect(result.savedSubscription?.amountCents).toBe(314900);
  });

  it("rejects unknown plans", async () => {
    await expect(loader({ ...args(), params: { slug: "invalid-plan" } })).rejects.toMatchObject({ status: 404 });
  });

  it("does not serve the retired short-form package", async () => {
    await expect(loader(args("", undefined, "single-short"))).rejects.toMatchObject({ status: 404 });
  });

  it("loads the larger one-time Feature Video offer at its 20% sale price", async () => {
    const result = await loader(args("", undefined, "single-feature"));
    expect(result.editingPackage).toMatchObject({ slug: "single-feature", name: "Feature Video", basePrice: 200, regularPrice: 250, saleDiscountPercent: 20, finishedLength: "Up to 30 minutes" });
    expect(result.total).toBe(200);
  });

  it("does not serve a package hidden in admin pricing settings", async () => {
    mocks.getPricingPackages.mockResolvedValueOnce(defaultPricingPackages.map(item => item.slug === "single-feature" ? { ...item, active: false } : item));
    await expect(loader(args("", undefined, "single-feature"))).rejects.toMatchObject({ status: 404 });
  });

  it("uses an admin-configured price instead of trusting a posted amount", async () => {
    mocks.getPricingPackages.mockResolvedValue(defaultPricingPackages.map(item => item.slug === "creator-pro" ? { ...item, price: "$1,599" } : item));
    expect((await loader(args())).total).toBe(1279.2);
    const response = await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", amountCents: "1" }));
    expect(response).toBeInstanceOf(Response);
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ subtotalCents: 127920, amountCents: 127920 }));
  });

  it("saves a one-time video checkout with its purchase type and one-time price", async () => {
    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-id", planName: "Creator Video", amountCents: 8000, currency: "USD" });
    const response = await action(args("", { intent: "start-checkout", packageSlug: "single-creator", country: "US", phone: "+12025550123" }, "single-creator"));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/single-creator?step=payment&subscription=saved-id");
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      packageSlug: "single-creator", planName: "Creator Video", purchaseType: "single",
      subtotalCents: 8000, amountCents: 8000, discountCents: 0,
    }));
    expect(mocks.queueTelegramOrderNotice).toHaveBeenCalledWith({}, expect.objectContaining({
      kind: "single", summary: "Single video edit: Creator Video", amountCents: 8000,
    }), expect.anything());
  });

  it("saves the standalone short-form edit at its 20% sale price with the correct one-video allowance", async () => {
    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-id", planName: "Short-form Video", amountCents: 2000, currency: "USD" });
    const response = await action(args("", {
      intent: "start-checkout", packageSlug: "short-form-video-editing", country: "US", phone: "+12025550123",
    }, "short-form-video-editing"));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/short-form-video-editing?step=payment&subscription=saved-id");
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      packageSlug: "short-form-video-editing", planName: "Short-form Video", purchaseType: "single",
      subtotalCents: 2000, amountCents: 2000, discountCents: 0,
    }));
    expect(mocks.queueTelegramOrderNotice).toHaveBeenCalledWith({}, expect.objectContaining({
      kind: "single", summary: "Single video edit: Short-form Video", amountCents: 2000,
    }), expect.anything());
  });

  it("saves a Feature Video checkout at its 20% sale price", async () => {
    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-id", planName: "Feature Video", amountCents: 20000, currency: "USD" });
    const response = await action(args("", { intent: "start-checkout", packageSlug: "single-feature", country: "US", phone: "+12025550123" }, "single-feature"));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/single-feature?step=payment&subscription=saved-id");
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      packageSlug: "single-feature", planName: "Feature Video", purchaseType: "single",
      subtotalCents: 20000, amountCents: 20000, discountCents: 0,
    }));
  });

  it.each<Record<string, string>>([{}, { intent: "pay", paid: "true" }, { channelName: "Old quote form", billingEmail: "test@example.com" }])("blocks purchases and legacy quote submissions without database writes: %j", async values => {
    const response = await action(args("", values));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(503);
    expect(await (response as Response).json()).toEqual({ error: "Cryptocurrency payment is temporarily unavailable. Please try again shortly." });
    expect(mocks.getDbFromContext).not.toHaveBeenCalled();
    expect(mocks.findCouponForQuote).not.toHaveBeenCalled();
  });

  it("creates a Cryptomus invoice only from the owner's saved unpaid order", async () => {
    const response = await action(args("?step=payment&subscription=saved-id", {
      intent: "create-cryptomus-invoice", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("https://pay.cryptomus.com/pay/test");
    expect(mocks.getOwnedSubscription).toHaveBeenCalledWith(expect.anything(), "user-1", "saved-id", "creator-pro");
    expect(mocks.claimCryptomusInvoice).toHaveBeenCalledWith(expect.anything(), "saved-id", 314900);
    expect(mocks.createCryptomusInvoice).toHaveBeenCalledWith(expect.objectContaining({ orderId: "saved-id", amountCents: 314900 }));
    expect(mocks.saveCryptomusInvoice).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      id: "saved-id", amountCents: 314900, invoiceUuid: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360",
      paymentUrl: "https://pay.cryptomus.com/pay/test", expiresAt: expect.any(Date), refresh: false,
    }));
  });

  it("does not claim or issue an invoice before Cryptomus credentials are configured", async () => {
    mocks.getCryptomusConfig.mockReturnValueOnce(null);
    const result = await action(args("?step=payment&subscription=saved-id", {
      intent: "create-cryptomus-invoice", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }));

    expect(result).toMatchObject({ error: expect.stringContaining("temporarily unavailable") });
    expect(mocks.claimCryptomusInvoice).not.toHaveBeenCalled();
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();
  });

  it("revalidates coupon discounts on the payment step using the canonical subtotal", async () => {
    mocks.findCouponForQuote.mockResolvedValue({ coupon: { code: "SAVE10" }, discountCents: 14400, discountedTotalCents: 129600 });
    const result = await loader(args("?coupon=save10&discount=999999"));
    expect(result.coupon.couponPreview?.discountedTotalCents).toBe(129600);
    expect(mocks.findCouponForQuote).toHaveBeenCalledWith(expect.anything(), "SAVE10", 144000, "user-1");
  });

  it("keeps missing coupon tables as an inline error", async () => {
    mocks.findCouponForQuote.mockRejectedValue({ cause: { code: "42P01", message: 'relation "marketing_coupons" does not exist' } });
    const result = await action(args("", { intent: "validate-coupon", packageSlug: "creator-pro", couponCode: "SAVE10" }));
    expect(result).toMatchObject({ couponCode: "SAVE10", couponError: expect.stringContaining("temporarily unavailable") });
  });

  it("rejects a coupon preview for a different package", async () => {
    const result = await action(args("", { intent: "validate-coupon", packageSlug: "creator", couponCode: "SAVE10" }));
    expect(result).toMatchObject({ couponError: expect.stringContaining("valid package") });
    expect(mocks.findCouponForQuote).not.toHaveBeenCalled();
  });

  it("stops coupon queries when usage protection blocks the request", async () => {
    mocks.consumeUsageLimit.mockResolvedValue("limited");
    const result = await action(args("", { intent: "validate-coupon", packageSlug: "creator-pro", couponCode: "SAVE10" }));
    expect(result).toMatchObject({ error: expect.stringContaining("Wait a minute") });
    expect(mocks.getDbFromContext).not.toHaveBeenCalled();
  });

  it("also limits coupon checks loaded through the payment URL", async () => {
    mocks.consumeUsageLimit.mockResolvedValue("limited");
    const result = await loader(args("?coupon=SAVE10"));
    expect(result.coupon).toMatchObject({ couponCode: "SAVE10", couponError: expect.stringContaining("Wait a minute") });
    expect(mocks.findCouponForQuote).not.toHaveBeenCalled();
  });

  it("redirects missing, deleted, or another customer's subscription to review without creating data", async () => {
    mocks.getOwnedSubscription.mockResolvedValue(null);
    await expect(loader(args("?step=payment&subscription=other-id&ref=partner-1"))).rejects.toMatchObject({ status: 302 });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
  });

  it("redirects an already paid subscription to channel setup and projects", async () => {
    mocks.getOwnedSubscription.mockResolvedValue({ status: "paid" });
    await expect(loader(args("?step=payment&subscription=saved-id"))).rejects.toMatchObject({ status: 302 });
  });

  it("saves validated details as unpaid using the canonical price and redirects to the saved record", async () => {
    mocks.findAffiliateByCode.mockResolvedValue({ id: "affiliate-1", code: "PARTNER-1", commissionRateBps: 1250 });
    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-id", planName: "Max", amountCents: 144000, currency: "USD" });
    const response = await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", amountCents: "1", status: "paid", affiliateCode: "partner-1" }));
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/creator-pro?step=payment&subscription=saved-id");
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), {
      ownerId: "user-1", packageSlug: "creator-pro", planName: "Max", country: null, phone: null,
      subtotalCents: 144000, amountCents: 144000, discountCents: 0, couponCode: null, purchaseType: "monthly",
      affiliateId: "affiliate-1", affiliateCode: "PARTNER-1", affiliateCommissionBps: 1250,
      addOns: [],
    });
    expect(mocks.profileUpdateSet).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).toHaveBeenCalledWith({}, {
      orderId: "saved-id", kind: "subscription", summary: "Monthly editing package: Max", amountCents: 144000, currency: "USD",
    }, expect.anything());
  });

  it("revalidates a coupon on save and does not trust posted discounts", async () => {
    mocks.findCouponForQuote.mockResolvedValue({ coupon: { code: "SAVE10" }, discountCents: 14400, discountedTotalCents: 129600 });
    await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", couponCode: "save10", discountCents: "100000" }));
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ amountCents: 129600, discountCents: 14400, couponCode: "SAVE10", purchaseType: "monthly" }));
  });
  it("credits an affiliate coupon when checkout has no referral link", async () => {
    mocks.findCouponForQuote.mockResolvedValue({
      coupon: { code: "EDIT10" }, discountCents: 14400, discountedTotalCents: 129600,
      affiliate: { id: "affiliate-1", userId: "affiliate-user", code: "PARTNER-1", commissionRateBps: 1000 },
    });

    await action(args("", {
      intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", couponCode: "EDIT10",
    }));

    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      couponCode: "EDIT10", discountCents: 14400, amountCents: 129600,
      affiliateId: "affiliate-1", affiliateCode: "PARTNER-1", affiliateCommissionBps: 1000,
    }));
    expect(mocks.attributeAffiliateSubscription).toHaveBeenCalledWith(expect.anything(), {
      subscriptionId: "saved-id", userId: "user-1", affiliateCode: "PARTNER-1", visitId: null, campaign: null,
    });
    expect(mocks.findAffiliateByCode).not.toHaveBeenCalled();
  });
  it("lets an affiliate coupon take attribution precedence over another referral code", async () => {
    mocks.findCouponForQuote.mockResolvedValue({
      coupon: { code: "EDIT10" }, discountCents: 14400, discountedTotalCents: 129600,
      affiliate: { id: "affiliate-2", userId: "another-affiliate", code: "PARTNER-2", commissionRateBps: 1000 },
    });

    await action(args("", {
      intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", couponCode: "EDIT10", affiliateCode: "PARTNER-1",
    }));

    expect(mocks.findAffiliateByCode).toHaveBeenCalledWith(expect.anything(), "PARTNER-1");
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      affiliateId: "affiliate-2", affiliateCode: "PARTNER-2", affiliateCommissionBps: 1000,
    }));
  });
  it("rejects an affiliate's own coupon before saving checkout", async () => {
    mocks.findCouponForQuote.mockResolvedValue({ error: "Affiliate coupon codes cannot be used on your own account." });

    const result = await action(args("", {
      intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", couponCode: "EDIT10",
    }));

    expect(result).toMatchObject({ error: "Affiliate coupon codes cannot be used on your own account." });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.attributeAffiliateSubscription).not.toHaveBeenCalled();
  });

  it("rejects expired or unavailable coupons before saving", async () => {
    const result = await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123", couponCode: "EXPIRED" }));
    expect(result).toMatchObject({ error: "Coupon not found." });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });

  it("reports a save failure without showing database details", async () => {
    mocks.saveUnpaidSubscription.mockRejectedValueOnce(new Error("private database details"));
    expect(await action(args("", { intent: "start-checkout", packageSlug: "creator-pro", country: "US", phone: "+12025550123" }))).toMatchObject({ error: expect.stringContaining("could not be saved") });
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });

  it("rejects cross-origin checkout posts", async () => {
    const input = args("", { intent: "start-checkout" });
    input.request.headers.set("Origin", "https://attacker.example");
    expect(await action(input)).toMatchObject({ status: 403 });
    expect(mocks.saveUnpaidSubscription).not.toHaveBeenCalled();
  });

  it("loads the card billing step with prefilled profile billing details", async () => {
    mocks.getUserBillingProfile.mockResolvedValueOnce({
      fullName: "Alex Morgan",
      email: "billing@example.com",
      country: "US",
      phone: "+1 202 555 0123",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
    });
    const result = await loader(args("?step=card&subscription=saved-id", undefined, "single-creator"));
    expect(result).toMatchObject({
      paymentStep: true,
      cardStep: true,
      cardRequested: false,
      billingProfile: {
        fullName: "Alex Morgan",
        email: "billing@example.com",
        country: "US",
        phone: "+1 202 555 0123",
        address: "123 Studio Way, Los Angeles, CA",
        zipCode: "90001",
      },
    });
  });

  it("saves validated card billing details (including country and phone) to both profile and subscription", async () => {
    mocks.getOwnedSubscription.mockResolvedValueOnce({
      id: "saved-id",
      status: "unpaid",
      planName: "Creator Video",
      amountCents: 8000,
      currency: "USD",
      country: null,
      phone: null,
    });
    const response = await action(args("?step=card&subscription=saved-id", {
      intent: "save-card-billing",
      packageSlug: "single-creator",
      subscriptionId: "saved-id",
      fullName: "Alex Morgan",
      email: "Billing@Example.com",
      country: "us",
      phone: "+1 (202) 555-0123",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
    }, "single-creator"));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe("/checkout/single-creator?step=card&subscription=saved-id&requested=1");
    expect(mocks.profileUpdateSet).toHaveBeenCalledWith(expect.objectContaining({
      name: "Alex Morgan",
      billingEmail: "billing@example.com",
      country: "United States",
      phone: "+12025550123",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
      updatedAt: expect.any(Date),
    }));
    expect(mocks.profileUpdateSet).toHaveBeenCalledWith(expect.objectContaining({
      country: "US",
      phone: "+12025550123",
      updatedAt: expect.any(Date),
    }));
    expect(mocks.queueTelegramOrderNotice).toHaveBeenCalledWith({}, expect.objectContaining({
      orderId: "saved-id",
      kind: "single",
      summary: expect.stringContaining("Card payment link requested"),
      amountCents: 8000,
    }), expect.anything());
  });

  it("rejects incomplete card billing details without updating the profile", async () => {
    const result = await action(args("?step=card&subscription=saved-id", {
      intent: "save-card-billing",
      packageSlug: "single-creator",
      subscriptionId: "saved-id",
      fullName: "A",
      email: "not-an-email",
      country: "XX",
      phone: "123",
      address: "123",
      zipCode: "!",
    }, "single-creator"));

    expect(result).toMatchObject({
      error: expect.stringContaining("highlighted billing details"),
      cardFieldErrors: {
        fullName: expect.any(String),
        email: expect.any(String),
        country: expect.any(String),
        phone: expect.any(String),
        address: expect.any(String),
        zipCode: expect.any(String),
      },
    });
    expect(mocks.profileUpdateSet).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });

  it("handles card billing submission in demo mode without writing to the database", async () => {
    const result = await action(args("?step=card&demo=1", {
      intent: "save-card-billing",
      packageSlug: "single-creator",
      fullName: "Alex Morgan",
      email: "alex@example.com",
      country: "US",
      phone: "+1 202 555 0123",
      address: "123 Studio Way, Los Angeles, CA",
      zipCode: "90001",
    }, "single-creator", demoContext));

    expect(result).toMatchObject({ cardDemoResult: "saved" });
    expect(mocks.profileUpdateSet).not.toHaveBeenCalled();
    expect(mocks.queueTelegramOrderNotice).not.toHaveBeenCalled();
  });

  it("loads and checks out the hidden $1 payment test package without exposing it in public pricing", async () => {
    expect(publicPricingPackages(defaultPricingPackages).some(item => item.slug === PAYMENT_TEST_PACKAGE_SLUG)).toBe(false);
    expect(configuredEditingPackage(PAYMENT_TEST_PACKAGE_SLUG, defaultPricingPackages)).toBeNull();

    const loaded = await loader(args("", undefined, PAYMENT_TEST_PACKAGE_SLUG));
    expect(loaded.editingPackage).toMatchObject({ slug: PAYMENT_TEST_PACKAGE_SLUG, name: "Payment Gateway Test", basePrice: 1 });
    expect(loaded.total).toBe(1);
    expect(loaded.addOns).toEqual([]);
    expect(mocks.getPricingPackages).not.toHaveBeenCalled();

    mocks.saveUnpaidSubscription.mockResolvedValueOnce({ id: "saved-test-id", planName: "Payment Gateway Test", amountCents: 100, currency: "USD" });
    const startResponse = await action(args("", {
      intent: "start-checkout",
      packageSlug: PAYMENT_TEST_PACKAGE_SLUG,
      country: "US",
      phone: "+12025550123",
    }, PAYMENT_TEST_PACKAGE_SLUG));
    expect(startResponse).toBeInstanceOf(Response);
    expect((startResponse as Response).headers.get("Location")).toBe(`/checkout/${PAYMENT_TEST_PACKAGE_SLUG}?step=payment&subscription=saved-test-id`);
    expect(mocks.saveUnpaidSubscription).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      packageSlug: PAYMENT_TEST_PACKAGE_SLUG,
      planName: "Payment Gateway Test",
      purchaseType: "single",
      subtotalCents: 100,
      amountCents: 100,
      discountCents: 0,
      addOns: [],
    }));

    mocks.getOwnedSubscription.mockResolvedValueOnce({ id: "saved-test-id", status: "unpaid", amountCents: 100, country: "US", phone: "+12025550123" });
    const invoiceResponse = await action(args(`?step=payment&subscription=saved-test-id`, {
      intent: "create-cryptomus-invoice",
      packageSlug: PAYMENT_TEST_PACKAGE_SLUG,
      subscriptionId: "saved-test-id",
    }, PAYMENT_TEST_PACKAGE_SLUG));
    expect(invoiceResponse).toBeInstanceOf(Response);
    expect((invoiceResponse as Response).headers.get("Location")).toBe("https://pay.cryptomus.com/pay/test");
    expect(mocks.createCryptomusInvoice).toHaveBeenCalledWith(expect.objectContaining({
      orderId: "saved-test-id",
      amountCents: 100,
      packageSlug: PAYMENT_TEST_PACKAGE_SLUG,
    }));
  });
});

describe("Nicky checkout", () => {
  const config = { apiKey: "test-api-key", appUrl: "https://edicut.test", receiverShortId: "EDICUT1", webhookToken: "a".repeat(48) };

  it("keeps Nicky unavailable before the schema migration, even with credentials", async () => {
    mocks.getNickyConfig.mockReturnValue(config);
    mocks.hasNickySubscriptionSchema.mockResolvedValue(false);
    const data = await loader(args("?step=payment&subscription=saved-id"));
    expect(data.nickyEnabled).toBe(false);
    const response = await action(args("", {
      intent: "create-nicky-payment-request", packageSlug: "creator-pro", subscriptionId: "saved-id", nickyDataConsent: "yes",
    }));
    expect(response).toHaveProperty("error");
    expect(mocks.claimNickyPaymentRequest).not.toHaveBeenCalled();
    expect(mocks.createNickyPaymentRequest).not.toHaveBeenCalled();
  });

  it("requires explicit customer-data consent before creating a Nicky request", async () => {
    const result = await action(args("", {
      intent: "create-nicky-payment-request", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }));
    expect(result).toMatchObject({ error: expect.stringContaining("Confirm that Nicky can receive") });
    expect(mocks.claimNickyPaymentRequest).not.toHaveBeenCalled();
    expect(mocks.createNickyPaymentRequest).not.toHaveBeenCalled();
  });

  it("creates and saves the owner's Nicky payment request after consent", async () => {
    mocks.getNickyConfig.mockReturnValue(config);
    mocks.getUserBillingProfile.mockResolvedValue({
      fullName: "Test Customer", email: "customer@example.test", country: "US", phone: "", address: "", zipCode: "",
    });
    const result = await action(args("", {
      intent: "create-nicky-payment-request", packageSlug: "creator-pro", subscriptionId: "saved-id", nickyDataConsent: "yes",
    }));

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get("Location")).toBe("https://pay.nicky.me/payment-order/EDICUT1?paymentId=A1bc23");
    expect(mocks.claimNickyPaymentRequest).toHaveBeenCalledWith(expect.anything(), "saved-id", 314900);
    expect(mocks.createNickyPaymentRequest).toHaveBeenCalledWith(expect.objectContaining({
      config, orderId: "saved-id", amountCents: 314900,
      customerName: "Test Customer", customerEmail: "customer@example.test", packageSlug: "creator-pro",
    }));
    expect(mocks.saveNickyPaymentRequest).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      id: "saved-id", requestId: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360", requestShortId: "A1bc23", assetId: "usd-fiat",
    }));
  });

  it("hides Cryptomus for new orders when CRYPTOMUS_CHECKOUT_ENABLED is false while preserving existing Cryptomus orders", async () => {
    mocks.getCryptomusConfig.mockReturnValue({
      merchantId: "62f88b36-a9d5-4fa6-aa26-e040c3dbf26d",
      paymentApiKey: "test-key",
      appUrl: "https://edicut.test",
    });
    const hiddenContext = { env: { CRYPTOMUS_CHECKOUT_ENABLED: "false" } };
    const newOrderLoader = await loader(args("?step=payment&subscription=saved-id", undefined, "creator-pro", hiddenContext));
    expect(newOrderLoader.cryptomusEnabled).toBe(false);

    const blockedNewOrder = await action(args("", {
      intent: "create-cryptomus-invoice", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }, "creator-pro", hiddenContext));
    expect(blockedNewOrder).toHaveProperty("error");
    expect(mocks.createCryptomusInvoice).not.toHaveBeenCalled();

    mocks.getOwnedSubscription.mockResolvedValueOnce({
      id: "saved-id",
      planName: "Creator Pro",
      packageSlug: "creator-pro",
      status: "unpaid",
      paymentProvider: "cryptomus",
      subtotalCents: 314900,
      discountCents: 0,
      amountCents: 314900,
      currency: "USD",
      couponCode: null,
      addOns: [],
      updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    const existingCryptomusLoader = await loader(args("?step=payment&subscription=saved-id", undefined, "creator-pro", hiddenContext));
    expect(existingCryptomusLoader.cryptomusEnabled).toBe(true);
    expect(existingCryptomusLoader.initialPaymentOption).toBe("crypto");
    expect(newOrderLoader.initialPaymentOption).toBe("card");
  });

  it("cancels an unpaid Nicky link and switches the order to card checkout when no funds were sent", async () => {
    mocks.getNickyConfig.mockReturnValue(config);
    mocks.getOwnedSubscription.mockResolvedValue({
      id: "saved-id",
      planName: "Creator Pro",
      packageSlug: "creator-pro",
      status: "unpaid",
      paymentProvider: "nicky",
      nickyPaymentRequestId: "61a15a3f-543f-4686-da4e-08df5501336d",
      nickyPaymentRequestShortId: "9LUWK8",
      nickyAssetId: "USD.USD",
      nickyPaymentUrl: "https://pay.nicky.me/payment-order/EDICUT1?paymentId=9LUWK8",
      subtotalCents: 314900,
      discountCents: 0,
      amountCents: 314900,
      currency: "USD",
      couponCode: null,
      addOns: [],
      updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    mocks.cancelUnpaidNickyPaymentRequest.mockResolvedValueOnce(false);
    const blocked = await action(args("", {
      intent: "switch-nicky-to-card", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }));
    expect(blocked).toMatchObject({ error: expect.stringContaining("could not be canceled") });
    expect(mocks.releaseCancelledNickyPaymentRequest).not.toHaveBeenCalled();

    mocks.cancelUnpaidNickyPaymentRequest.mockResolvedValueOnce(true);
    mocks.releaseCancelledNickyPaymentRequest.mockResolvedValueOnce(true);
    const switched = await action(args("", {
      intent: "switch-nicky-to-card", packageSlug: "creator-pro", subscriptionId: "saved-id",
    }));
    expect(switched).toBeInstanceOf(Response);
    expect((switched as Response).status).toBe(302);
    expect((switched as Response).headers.get("Location")).toBe("/checkout/creator-pro?step=card&subscription=saved-id");
  });

  it("auto-reconciles a returning Nicky payment on payment=reported and redirects to projects when settled", async () => {
    mocks.getNickyConfig.mockReturnValue(config);
    mocks.getOwnedSubscription.mockResolvedValueOnce({
      id: "saved-id",
      planName: "Creator Pro",
      packageSlug: "creator-pro",
      status: "unpaid",
      paymentProvider: "nicky",
      nickyPaymentRequestId: "61a15a3f-543f-4686-da4e-08df5501336d",
      nickyPaymentRequestShortId: "9LUWK8",
      nickyAssetId: "USD.USD",
      nickyPaymentUrl: "https://pay.nicky.me/payment-order/EDICUT1?paymentId=9LUWK8",
      subtotalCents: 314900,
      discountCents: 0,
      amountCents: 314900,
      currency: "USD",
      couponCode: null,
      addOns: [],
      updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    mocks.reconcileNickyPayment.mockResolvedValueOnce(true);
    await expect(loader(args("?step=payment&subscription=saved-id&payment=reported"))).rejects.toMatchObject({
      status: 302,
    });
    expect(mocks.reconcileNickyPayment).toHaveBeenCalledTimes(1);
  });
});
