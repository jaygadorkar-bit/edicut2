import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientBalance, ClientRecentOrders } from "./ClientBalance";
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
      purchases: [purchase],
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Period ends Nov 5, 2026");
  });
  it("shows available video credit from a paid one-time package", () => {
    const purchase: ClientPurchase = {
      id: "purchase-id", name: "Creator Video", slug: "single-creator", type: "single",
      granted: 1, used: 0, remaining: 1, active: true,
      paidAt: "2026-10-05T23:40:00.000Z", expiresAt: null,
    };
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [purchase],
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("<dt>Video credits</dt><dd>1</dd>");
    expect(html).not.toContain("Explore packages");
  });
  it("shows the package catalog when the client has no available balance", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientBalance, {
      purchases: [],
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain('href="/pricing"');
  });
});

describe("recent orders", () => {
  it("shows subscription statuses for paid and unpaid orders with payment links", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientRecentOrders, {
      subscriptions: [
        {
          id: "sub-unpaid",
          planName: "Short-form Video",
          packageSlug: "short-form-video-editing",
          purchaseType: "single",
          status: "unpaid",
          packageStatus: null,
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
          packageStatus: "used",
          amountCents: 8000,
          currency: "USD",
          createdAt: "2026-12-01T13:00:00.000Z",
          paidAt: "2026-12-01T13:10:00.000Z",
          paymentProvider: null,
          manualPaymentUrl: null,
        },
      ],
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Short-form Video");
    expect(html).toContain("Unpaid");
    expect(html).toContain('href="https://pay.stripe.com/c/pay/test_1"');
    expect(html).toContain(">Pay<");
    expect(html).toContain("Creator Video");
    expect(html).toContain('data-status="paid">Paid</span><span class="client-dashboard__status" data-status="used">Used</span>');
    expect(html).toContain('data-status="unpaid">Unpaid</span></span><a');
  });
  it("links to checkout when a payment URL is unavailable", () => {
    const router = createMemoryRouter([{ path: "/", element: createElement(ClientRecentOrders, {
      subscriptions: [
        {
          id: "sub-unpaid-no-link",
          planName: "Short-form Video",
          packageSlug: "short-form-video-editing",
          purchaseType: "single",
          status: "unpaid",
          packageStatus: null,
          amountCents: 2000,
          currency: "USD",
          createdAt: "2026-12-05T13:00:00.000Z",
          paidAt: null,
          paymentProvider: null,
          manualPaymentUrl: null,
          paymentUrl: null,
        },
      ],
    }) }]);
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(html).toContain("Unpaid");
    expect(html).toContain('/checkout/short-form-video-editing?step=payment&amp;subscription=sub-unpaid-no-link');
  });
});
