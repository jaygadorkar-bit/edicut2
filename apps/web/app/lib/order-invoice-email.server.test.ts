import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configureGmailRuntimeEnv: vi.fn(),
  sendMailViaGmail: vi.fn(async () => ({ success: true })),
}));

vi.mock("@edicut/platform-core/lib/gmail", () => ({
  configureGmailRuntimeEnv: mocks.configureGmailRuntimeEnv,
  sendMailViaGmail: mocks.sendMailViaGmail,
}));

import {
  buildOrderInvoiceEmail,
  buildPaymentReceivedEmail,
  EDICUT_EMAIL_LOGO_URL,
  sendOrderInvoiceEmail,
  sendPaymentReceivedEmail,
} from "./order-invoice-email.server";

describe("order invoice email", () => {
  it("builds a complete branded invoice email with hosted PNG logo, plain text, billing info, line items, and escaped HTML", () => {
    const { subject, text, html } = buildOrderInvoiceEmail({
      orderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      recipientEmail: "billing@example.test",
      customerName: "Alex <script>alert(1)</script>",
      accountEmail: "alex@example.test",
      billingEmail: "billing@example.test",
      country: "US",
      phone: "+12025550123",
      address: "100 Main St",
      zipCode: "10001",
      planName: "Creator Video",
      purchaseType: "single",
      addOns: [{ id: "short-form", label: "Short-form video", amountCents: 2000 }],
      subtotalCents: 10000,
      discountCents: 1000,
      amountCents: 9000,
      currency: "USD",
      couponCode: "SAVE10",
      paymentUrl: "https://pay.stripe.com/c/pay/cs_live_123",
      createdAt: "2026-10-15T00:00:00.000Z",
    });

    expect(subject).toBe("Payment link for your EdiCut order (Creator Video)");
    expect(text).toContain("INV-AAAAAAAA");
    expect(text).toContain("$90.00");
    expect(text).toContain("https://pay.stripe.com/c/pay/cs_live_123");
    expect(text).toContain("assign your project manager");
    expect(html).toContain("Your project manager will be assigned after the payment is complete.");
    expect(html).toContain(`src="${EDICUT_EMAIL_LOGO_URL}"`);
    expect(html).toContain("Creator Video");
    expect(html).toContain("Short-form video");
    expect(html).toContain("SAVE10");
    expect(html).toContain("100 Main St");
    expect(html).toContain("United States");
    expect(html).toContain("https://pay.stripe.com/c/pay/cs_live_123");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("sends the multipart invoice email with EdiCut sender metadata and plain-text fallback", async () => {
    await sendOrderInvoiceEmail(
      { cf: { env: { GMAIL_SENDER_EMAIL: "studio@edicut.test" } } },
      {
        orderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        recipientEmail: "billing@example.test",
        customerName: "Alex Morgan",
        accountEmail: "alex@example.test",
        billingEmail: "billing@example.test",
        country: "US",
        phone: "+12025550123",
        address: "100 Main St",
        zipCode: "10001",
        planName: "Creator Video",
        purchaseType: "single",
        addOns: [],
        subtotalCents: 8000,
        discountCents: 0,
        amountCents: 8000,
        currency: "USD",
        couponCode: null,
        paymentUrl: "https://pay.stripe.com/c/pay/cs_live_123",
        createdAt: "2026-10-15T00:00:00.000Z",
      },
    );

    expect(mocks.configureGmailRuntimeEnv).toHaveBeenCalledWith(
      expect.objectContaining({ GMAIL_SENDER_EMAIL: "studio@edicut.test" }),
    );
    expect(mocks.sendMailViaGmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "billing@example.test",
        fromName: "EdiCut",
        replyTo: "studio@edicut.test",
        text: expect.stringContaining("https://pay.stripe.com/c/pay/cs_live_123"),
        html: expect.stringContaining(EDICUT_EMAIL_LOGO_URL),
      }),
    );
  });

  it("builds and sends a branded payment received confirmation email", async () => {
    const { subject, text, html } = buildPaymentReceivedEmail({
      orderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      recipientEmail: "billing@example.test",
      customerName: "Alex <script>alert(1)</script>",
      accountEmail: "alex@example.test",
      billingEmail: "billing@example.test",
      country: "US",
      phone: "+12025550123",
      address: "100 Main St",
      zipCode: "10001",
      planName: "Creator Video",
      purchaseType: "single",
      addOns: [{ id: "short-form", label: "Short-form video", amountCents: 2000 }],
      subtotalCents: 10000,
      discountCents: 1000,
      amountCents: 9000,
      currency: "USD",
      couponCode: "SAVE10",
      createdAt: "2026-10-15T00:00:00.000Z",
      paidAt: "2026-10-16T00:00:00.000Z",
    });

    expect(subject).toBe("Payment received for your EdiCut order (Creator Video)");
    expect(text).toContain("We have received your payment of $90.00");
    expect(text).toContain("https://edicut.com/dashboard");
    expect(html).toContain("Payment Receipt");
    expect(html).toContain("Payment confirmed");
    expect(html).toContain("Total Paid (USD)");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");

    await sendPaymentReceivedEmail(
      { cf: { env: { GMAIL_SENDER_EMAIL: "studio@edicut.test" } } },
      {
        orderId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        recipientEmail: "billing@example.test",
        customerName: "Alex Morgan",
        accountEmail: "alex@example.test",
        billingEmail: "billing@example.test",
        country: "US",
        phone: "+12025550123",
        address: "100 Main St",
        zipCode: "10001",
        planName: "Creator Video",
        purchaseType: "single",
        addOns: [],
        subtotalCents: 8000,
        discountCents: 0,
        amountCents: 8000,
        currency: "USD",
        couponCode: null,
        createdAt: "2026-10-15T00:00:00.000Z",
        paidAt: "2026-10-16T00:00:00.000Z",
      },
    );

    expect(mocks.sendMailViaGmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        to: "billing@example.test",
        subject: "Payment received for your EdiCut order (Creator Video)",
        fromName: "EdiCut",
        replyTo: "studio@edicut.test",
      }),
    );
  });
});
