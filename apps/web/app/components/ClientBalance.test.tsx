import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientBalance } from "./ClientBalance";
import type { ClientPurchase } from "../lib/client-workspace.server";

afterEach(() => vi.unstubAllEnvs());

describe("monthly balance dates", () => {
  it.each(["UTC", "Asia/Dhaka", "America/Los_Angeles"])("renders the same expiry date in %s", timezone => {
    vi.stubEnv("TZ", timezone);
    const purchase: ClientPurchase = {
      id: "purchase-id", name: "Growth", slug: "creator-plus", type: "monthly",
      granted: 6600, used: 0, remaining: 6600, active: true,
      paidAt: "2026-10-05T23:40:00.000Z", expiresAt: "2026-11-05T23:40:00.000Z",
    };
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [purchase], hasProfile: true, canStartProjects: true,
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Period ends 11/5/2026");
  });
  it("allows starting a project directly even when creator profile is not set", () => {
    const purchase: ClientPurchase = {
      id: "purchase-id", name: "Creator Video", slug: "single-creator", type: "single",
      granted: 1, used: 0, remaining: 1, active: true,
      paidAt: "2026-10-05T23:40:00.000Z", expiresAt: null,
    };
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [purchase], hasProfile: false, canStartProjects: true,
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Start a project");
    expect(html).toContain("/dashboard/projects#new-project");
    expect(html).not.toContain("Complete creator profile");
  });
  it("shows Start a project even when the client has no paid balance yet", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [], hasProfile: false, canStartProjects: true,
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Start a project");
    expect(html).toContain("/dashboard/projects#new-project");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).toContain("No subscription");
  });
  it("shows subscription statuses for paid and unpaid orders with payment links", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [],
      subscriptions: [
        {
          id: "sub-unpaid",
          planName: "Short-form Video",
          packageSlug: "short-form-video-editing",
          purchaseType: "single",
          status: "unpaid",
          amountCents: 2000,
          currency: "USD",
          createdAt: "2026-12-05T13:00:00.000Z",
          paidAt: null,
          paymentProvider: null,
          manualPaymentUrl: "https://pay.stripe.com/c/pay/test_1",
        },
        {
          id: "sub-paid",
          planName: "Creator Video",
          packageSlug: "single-creator",
          purchaseType: "single",
          status: "paid",
          amountCents: 8000,
          currency: "USD",
          createdAt: "2026-12-01T13:00:00.000Z",
          paidAt: "2026-12-01T13:10:00.000Z",
          paymentProvider: null,
          manualPaymentUrl: null,
        },
      ],
      hasProfile: false,
      canStartProjects: true,
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Short-form Video");
    expect(html).toContain("Payment verification pending");
    expect(html).toContain('href="https://pay.stripe.com/c/pay/test_1"');
    expect(html).toContain(">Pay<");
    expect(html).toContain("Creator Video");
    expect(html).toContain("1 paid · 1 unpaid");
  });
  it("shows Unpaid until a payment link is generated", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [],
      subscriptions: [
        {
          id: "sub-unpaid-no-link",
          planName: "Short-form Video",
          packageSlug: "short-form-video-editing",
          purchaseType: "single",
          status: "unpaid",
          amountCents: 2000,
          currency: "USD",
          createdAt: "2026-12-05T13:00:00.000Z",
          paidAt: null,
          paymentProvider: null,
          manualPaymentUrl: null,
          paymentUrl: null,
        },
      ],
      hasProfile: false,
      canStartProjects: true,
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Unpaid");
    expect(html).not.toContain("Payment verification pending");
    expect(html).toContain('/checkout/short-form-video-editing?step=payment&amp;subscription=sub-unpaid-no-link');
  });
});
