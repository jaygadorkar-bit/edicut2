import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import type { CustomerSubscription, SubscriptionPaymentFilter } from "../lib/customer-subscriptions.server";
import { SubscriptionList, type SubscriptionSummary } from "./SubscriptionList";
const subscription: CustomerSubscription = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ownerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  packageSlug: "creator-plus", planName: "Growth", purchaseType: "monthly", country: "BD", phone: "+8801712345678",
  addOns: [],
  subtotalCents: 104900, discountCents: 0, amountCents: 104900, currency: "USD", couponCode: null, affiliateId: null, affiliateCode: null, affiliateCommissionBps: 0,
  status: "unpaid", paidAt: null, paidBy: null, paymentProvider: null,
  manualPaymentUrl: null, manualPaymentLinkUpdatedAt: null, manualPaymentEmailSentAt: null,
  cryptomusInvoiceUuid: null,
  cryptomusPaymentUrl: null, cryptomusInvoiceExpiresAt: null, deletedAt: null, createdAt: new Date("2026-10-03"), updatedAt: new Date("2026-10-03"),
};
function render(record = subscription, admin = false, summary?: SubscriptionSummary, status: SubscriptionPaymentFilter = "unpaid") {
  const router = createMemoryRouter([{ path: "/", element: createElement(SubscriptionList, { rows: [{ subscription: record, email: "customer@example.test" }], admin, summary, status }) }]);
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}
describe("subscription views", () => {
  it.each([false, true])("describes monthly extras without billing them again (admin=%s)", admin => {
    const html = render({ ...subscription, addOns: [{ id: "thumbnail", label: "Custom thumbnail", amountCents: 2000 }], amountCents: 106900 }, admin);
    expect(html).toContain("first month + extras");
    if (admin) {
      expect(html).toContain('aria-expanded="false"');
      expect(html).not.toContain("Custom thumbnail");
    } else {
      expect(html).toContain("Custom thumbnail"); expect(html).toContain("$20.00 one time");
    }
  });
  it("shows saved contact, price, unpaid state, resume, manual link notice and deletion for customers", () => {
    const html = render();
    expect(html).toContain("$1,049.00"); expect(html).toContain("Monthly package"); expect(html).toContain("Bangladesh"); expect(html).toContain(subscription.phone);
    expect(html).toContain("Unpaid"); expect(html).toContain("Delete unpaid"); expect(html).toContain("Review purchase");
    expect(html).toContain("A payment link will be manually generated and sent to you by an admin (you will be emailed).");
    expect(html).toContain("It may take up to 12 hours to send the payment link—you can start a project while the payment link is being generated.");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).not.toContain("Mark as paid");
  });
  it("renders a Pay with payment link button when admin has saved a manual payment link", () => {
    const html = render({
      ...subscription,
      manualPaymentUrl: "https://pay.stripe.com/c/pay/cs_live_123",
      manualPaymentEmailSentAt: new Date("2026-10-04"),
    });
    expect(html).toContain("Payment link ready");
    expect(html).toContain("Payment verification pending");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).toContain("Pay with payment link");
    expect(html).toContain('href="https://pay.stripe.com/c/pay/cs_live_123"');
    expect(html).not.toContain("A payment link will be manually generated");
  });
  it("labels one-time video purchases without monthly billing language", () => {
    const html = render({ ...subscription, packageSlug: "single-creator", planName: "Creator Video", purchaseType: "single", amountCents: 10900 });
    expect(html).toContain("Single video edit");
    expect(html).toContain("$109.00 one time");
    expect(html).not.toContain("/ month");
  });
  it("renders expandable admin purchase rows with customer identity", () => {
    const html = render(subscription, true, { total: 3, paid: 2, unpaid: 1 });
    expect(html).toContain('aria-expanded="false"'); expect(html).toContain("customer@example.test");
    expect(html).not.toContain("Mark as paid");
    expect(html).not.toContain("Delete unpaid"); expect(html).not.toContain("Review purchase");
    expect(html).toContain("Order overview"); expect(html).toContain("Order ledger");
    expect(html).toContain('aria-label="Order records table"'); expect(html).toContain("<table"); expect(html).toContain("Plan / price");
    const firstDataRow = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
    expect(firstDataRow.match(/<td(?=\s|>)/g)).toHaveLength(4);
    expect(firstDataRow).not.toContain("colSpan");
    expect(html).toContain('href="/?status=unpaid"'); expect(html).toContain('href="/?status=paid"'); expect(html).toContain('aria-current="page"');
    expect(html).toContain('aria-label="Show unpaid orders (1)"'); expect(html).toContain('aria-label="Show paid orders (2)"');
    expect(html).not.toContain("Filter purchases by payment status");
    expect(html).not.toContain("subscriptions/export"); expect(html).not.toContain("Export CSV");
    expect(html).toContain('aria-label="Paid package selections"'); expect(html).toContain('aria-valuenow="2"');
    expect(html).toContain('aria-label="Unpaid package selections"'); expect(html).toContain('aria-valuenow="1"');
  });
  it("marks the selected payment filter", () => {
    const html = render(subscription, true, { total: 3, paid: 2, unpaid: 1 }, "paid");
    expect(html).toContain('aria-current="page"'); expect(html).toContain('href="/?status=paid"');
    expect(html).toContain('aria-label="Show paid orders (2)"');
    expect(html).not.toContain("Export CSV");
  });
  it.each([false, true])("paid records have no unpaid actions (admin=%s)", admin => {
    const html = render({ ...subscription, status: "paid", paidAt: new Date("2026-10-03"), paidBy: "admin-id" }, admin);
    expect(html).toContain("Paid");
    if (admin) expect(html).toContain('aria-expanded="false"');
    else expect(html).toContain("Manual confirmation");
    expect(html).not.toContain("Delete unpaid"); expect(html).not.toContain("Mark as paid");
  });
});
