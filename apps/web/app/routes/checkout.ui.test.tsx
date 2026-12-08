import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { defaultPricingPackages } from "../lib/pricing.server";
import CheckoutRoute from "./checkout";

const singleCreator = defaultPricingPackages.find(item => item.slug === "single-creator")!;

function renderCheckout(loaderData: Record<string, unknown>, path = "/checkout/single-creator?step=payment&subscription=sub-1") {
  const router = createMemoryRouter(
    [{ id: "checkout", path: "/checkout/:slug", Component: CheckoutRoute }],
    { initialEntries: [path], hydrationData: { loaderData: { checkout: loaderData } } },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

const baseLoader = {
  editingPackage: singleCreator,
  total: 80,
  addOns: [],
  coupon: {},
  couponCode: "",
  customerContact: null,
  paymentStep: true,
  cardStep: false,
  cardRequested: false,
  initialPaymentOption: "crypto",
  billingProfile: null,
  savedSubscription: {
    id: "sub-1",
    planName: "Creator Video",
    status: "unpaid",
    country: "DZ",
    phone: "+2134356456",
    subtotalCents: 8000,
    discountCents: 0,
    amountCents: 8000,
    currency: "USD",
    couponCode: null,
    cryptomusInvoiceUuid: null,
    cryptomusPaymentUrl: null,
    cryptomusInvoiceExpiresAt: null,
  },
  demoMode: false,
  cryptomusEnabled: true,
  gatewayError: false,
  affiliateCode: "",
};

describe("checkout payment & card billing UI", () => {
  it("hides Cryptomus from checkout when disabled, shows Card first by default, and reveals Nicky consent only when Crypto is selected", () => {
    const defaultCardHtml = renderCheckout({
      ...baseLoader,
      initialPaymentOption: "card",
      cryptomusEnabled: false,
      nickyEnabled: true,
    });
    expect(defaultCardHtml.indexOf("Pay with Credit / Debit Card")).toBeLessThan(defaultCardHtml.indexOf("Pay with Crypto"));
    expect(defaultCardHtml).toContain("Continue to card details");
    expect(defaultCardHtml).not.toContain("nickyDataConsent");
    expect(defaultCardHtml).not.toContain("Cryptomus");
    expect(defaultCardHtml).not.toContain("Crypto payment provider");

    const cryptoSelectedHtml = renderCheckout({
      ...baseLoader,
      initialPaymentOption: "crypto",
      cryptomusEnabled: false,
      nickyEnabled: true,
    });
    expect(cryptoSelectedHtml).toContain("Pay with Crypto");
    expect(cryptoSelectedHtml).toContain("Pay with Credit / Debit Card");
    expect(cryptoSelectedHtml).toContain("nickyDataConsent");
    expect(cryptoSelectedHtml).toContain("Pay $80.00 on Nicky");
    expect(cryptoSelectedHtml).not.toContain("Cryptomus");
    expect(cryptoSelectedHtml).not.toContain("Crypto payment provider");

    const lockedNickyHtml = renderCheckout({
      ...baseLoader,
      initialPaymentOption: "crypto",
      cryptomusEnabled: false,
      nickyEnabled: true,
      savedSubscription: {
        ...baseLoader.savedSubscription,
        paymentProvider: "nicky",
        nickyPaymentRequestId: "request-id",
        nickyPaymentUrl: "https://pay.nicky.me/payment-order/EdiCut1?paymentId=Request1",
      },
    });
    expect(lockedNickyHtml).toContain("Pay with Crypto");
    expect(lockedNickyHtml).toContain("Pay with Credit / Debit Card");
    expect(lockedNickyHtml).toContain("Unavailable for this order");
    expect(lockedNickyHtml).toContain("Cancel the previous order from your dashboard to change payment method.");
    expect(lockedNickyHtml).toContain("Cancel Nicky link &amp; switch to Card");
    expect(lockedNickyHtml).toContain("Open Nicky payment");
    expect(lockedNickyHtml).toContain("Check payment status");
    expect(lockedNickyHtml).not.toContain("Cryptomus");
    expect(lockedNickyHtml).not.toContain("Continue to card details");
  });

  it("lets a returning Nicky customer check their existing payment without another payment prompt", () => {
    const html = renderCheckout({
      ...baseLoader,
      nickyEnabled: true,
      savedSubscription: {
        ...baseLoader.savedSubscription,
        paymentProvider: "nicky",
        nickyPaymentRequestId: "request-id",
        nickyPaymentUrl: "https://pay.nicky.me/payment-order/EdiCut1?paymentId=Request1",
      },
    }, "/checkout/single-creator?step=payment&subscription=sub-1&payment=reported");
    expect(html).toContain("Check payment status");
    expect(html).toContain("Checking automatically every 10 seconds");
    expect(html).toContain("check-nicky-payment");
    expect(html).not.toContain("Open Nicky payment");
    expect(html).not.toContain("Cancel Nicky link &amp; switch to Card");
    expect(html).not.toContain("Continue to card details");
  });
  it("renders order summary on the left and both payment options on the right without artwork", async () => {
    const html = await renderCheckout(baseLoader);
    expect(html).toContain("Order summary");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).not.toContain("checkout-artwork");
    expect(html).toContain("Pay with Crypto");
    expect(html).toContain("Cryptomus / Nicky");
    expect(html).toContain("Crypto payment provider");
    expect(html).toContain("Pay with Credit / Debit Card");
    expect(html).toContain("Pay $80.00 on Cryptomus");
    expect(html.indexOf("Order summary")).toBeLessThan(html.indexOf("Payment method"));

    const cardSelected = await renderCheckout({ ...baseLoader, initialPaymentOption: "card" });
    expect(cardSelected).toContain("Continue to card details");
    expect(cardSelected).toContain("step=card");
    expect(cardSelected).not.toContain("checkout-artwork");

    const review = await renderCheckout({ ...baseLoader, paymentStep: false }, "/checkout/single-creator");
    expect(review).toContain("Your project manager will be assigned after the payment is complete.");
    expect(review).not.toContain("checkout-artwork");
    expect(review).not.toContain("Contact details");
    expect(review).not.toContain('name="country"');
    expect(review).not.toContain('name="phone"');
  });

  it("offers both crypto providers in demo mode when live credentials are absent", () => {
    const html = renderCheckout({
      ...baseLoader, editingPackage: { ...singleCreator, basePrice: 80 },
      demoMode: true, nickyEnabled: false, cryptomusEnabled: false, savedSubscription: null,
    }, "/checkout/single-creator?step=payment&demo=1");
    expect(html).toMatch(/<input[^>]*name="cryptoProvider"[^>]*value="cryptomus"/u);
    expect(html).toMatch(/<input[^>]*name="cryptoProvider"[^>]*value="nicky"/u);
    expect(html).not.toContain("Setup pending");
    expect(html).toContain("simulate-demo-payment");
  });

  it("renders all six card billing fields (including country and phone) prefilled from the customer profile without artwork", async () => {
    const html = await renderCheckout({
      ...baseLoader,
      cardStep: true,
      billingProfile: {
        fullName: "Alex Morgan",
        email: "alex@example.com",
        country: "US",
        phone: "+1 555 234 5678",
        address: "123 Studio Way, Los Angeles, CA",
        zipCode: "90001",
      },
    }, "/checkout/single-creator?step=card&subscription=sub-1");

    for (const field of ['name="fullName"', 'name="email"', 'name="country"', 'name="phone"', 'name="address"', 'name="zipCode"']) {
      expect(html).toContain(field);
    }
    expect(html).not.toContain("checkout-artwork");
    expect(html).toContain("Auto card gateway under construction.");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).toContain("Alex Morgan");
    expect(html).toContain("United States");
    expect(html).toContain("90001");
    expect(html).toContain("Save details &amp; request link");
  });

  it("renders the saved billing details confirmation view after submission", async () => {
    const html = await renderCheckout({
      ...baseLoader,
      cardStep: true,
      cardRequested: true,
      billingProfile: {
        fullName: "Alex Morgan",
        email: "alex@example.com",
        country: "US",
        phone: "+1 555 234 5678",
        address: "123 Studio Way, Los Angeles, CA",
        zipCode: "90001",
      },
    }, "/checkout/single-creator?step=card&subscription=sub-1&requested=1");

    expect(html).not.toContain("checkout-artwork");
    expect(html).toContain("Billing details saved");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).toContain("alex@example.com");
    expect(html).toContain("United States");
    expect(html).toContain("123 Studio Way, Los Angeles, CA");
    expect(html).toContain("View purchase in dashboard");

    const readyHtml = await renderCheckout({
      ...baseLoader,
      cardStep: true,
      cardRequested: true,
      savedSubscription: {
        ...baseLoader.savedSubscription,
        manualPaymentUrl: "https://pay.stripe.com/c/pay/ready_123",
      },
      billingProfile: {
        fullName: "Alex Morgan",
        email: "alex@example.com",
        country: "US",
        phone: "+1 555 234 5678",
        address: "123 Studio Way, Los Angeles, CA",
        zipCode: "90001",
      },
    }, "/checkout/single-creator?step=card&subscription=sub-1&requested=1");

    expect(readyHtml).toContain("Payment link ready");
    expect(readyHtml).toContain("Open card payment link");
    expect(readyHtml).toContain('href="https://pay.stripe.com/c/pay/ready_123"');
  });
});
