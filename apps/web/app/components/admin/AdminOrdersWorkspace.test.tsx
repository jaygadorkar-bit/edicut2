// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  AdminOrdersWorkspace,
  type AdminOrdersData,
} from "./AdminOrdersWorkspace";
import type { CustomerSubscription } from "../../lib/customer-subscriptions.server";

const record: CustomerSubscription = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ownerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  packageSlug: "creator-plus",
  planName: "Growth",
  purchaseType: "monthly",
  country: "BD",
  phone: "+8801712345678",
  addOns: [],
  subtotalCents: 104900,
  discountCents: 0,
  amountCents: 104900,
  currency: "USD",
  couponCode: null,
  affiliateId: null,
  affiliateCode: null,
  affiliateCommissionBps: 0,
  status: "unpaid",
  paidAt: null,
  paidBy: null,
  paymentProvider: null,
  manualPaymentUrl: null,
  manualPaymentLinkUpdatedAt: null,
  manualPaymentEmailSentAt: null,
  cryptomusInvoiceUuid: null,
  cryptomusPaymentUrl: null,
  cryptomusInvoiceExpiresAt: null,
  deletedAt: null,
  createdAt: new Date("2026-10-03"),
  updatedAt: new Date("2026-10-03"),
};
const base = "/site/node-logmin/orders";
let host: HTMLDivElement, root: Root;
const submit = vi.fn();
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  submit.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
async function render(
  patch: Partial<AdminOrdersData> = {},
  query = "",
) {
  const now = "2026-10-21T12:00:00.000Z";
  const data: AdminOrdersData = {
    records: [
      {
        subscription: record,
        name: "Client",
        email: "client@example.test",
        billingEmail: null,
        accountCountry: null,
        accountPhone: null,
        address: null,
        zipCode: null,
        isClient: true,
      },
    ],
    summary: { total: 1, paid: 0, unpaid: 1 },
    status: "all",
    page: 1,
    hasNext: false,
    eventId: null,
    ownerId: null,
    ...patch,
  };
  const routePath = data.ownerId ? "/site/node-logmin/clients" : base;
  const router = createMemoryRouter(
    [
      {
        path: routePath,
        element: <AdminOrdersWorkspace data={data} now={now} />,
        action: async ({ request }) => {
          submit(await request.formData());
          return { success: "Saved" };
        },
      },
    ],
    { initialEntries: [routePath + query] },
  );
  await act(async () => root.render(<RouterProvider router={router} />));
}
const button = (text: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find(
    (el) => el.textContent === text,
  )!;
async function click(el: HTMLElement) {
  await act(async () => el.click());
}
describe("minimal order workflow", () => {
  it("keeps order details and mutation controls collapsed until requested", async () => {
    await render();
    expect(host.textContent).toContain("Growth");
    expect(host.textContent).toContain("3 Oct 2026, 00:00 UTC");
    expect(host.textContent).toContain("18 days ago");
    expect(host.textContent).toContain("$1,049.00");
    expect(host.textContent).not.toContain("Record payment");
    await click(
      host.querySelector<HTMLButtonElement>(".client-order-summary")!,
    );
    expect(host.textContent).toContain("Bangladesh");
    expect(host.textContent).toContain("Record payment");
    expect(host.textContent).toContain("Delete");
    expect(submit).not.toHaveBeenCalled();
  });
  it("requires explicit payment confirmation and submits the displayed record revision", async () => {
    await render({ eventId: record.id });
    await click(button("Record payment"));
    expect(submit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("it does not charge a card");
    expect(document.activeElement).toBe(button("Confirm payment received"));
    await click(button("Confirm payment received"));
    expect(submit).toHaveBeenCalledTimes(1);
    const form = submit.mock.calls[0][0] as FormData;
    expect(form.get("intent")).toBe("mark-paid");
    expect(form.get("subscriptionId")).toBe(record.id);
    expect(form.get("expectedUpdatedAt")).toBe(record.updatedAt.toISOString());
  });
  it("cancels moving to trash without a mutation and returns focus", async () => {
    await render({ eventId: record.id });
    const remove = button("Delete");
    await click(remove);
    expect(host.textContent).toContain("move it to Trash");
    expect(host.textContent).toContain("Blocked after project work starts");
    await click(button("Cancel"));
    expect(submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Delete"));
  });
  it("uses client order pagination without changing directory pagination", async () => {
    await render(
      {
        ownerId: record.ownerId,
        summary: { total: 51, paid: 0, unpaid: 51 },
        hasNext: true,
      },
      `?client=${record.ownerId}&section=orders&page=3`,
    );
    const next = [...host.querySelectorAll<HTMLAnchorElement>("a")].find(
      (el) => el.textContent === "Next",
    )!;
    expect(next.getAttribute("href")).toContain("page=3&orderPage=2");
    expect(host.querySelector("a[download]")).toBeNull();
    expect(host.textContent).toContain("All clients' orders");
  });
  it("exports the complete ledger and clears selected-order context when changing status", async () => {
    await render(
      { eventId: record.id },
      `?event=${record.id}&page=9`,
    );
    expect(host.querySelector("a[download]")?.getAttribute("href")).toBe(
      "/site/node-logmin/subscriptions/export",
    );
    const paid = [...host.querySelectorAll<HTMLAnchorElement>("a")].find((el) =>
      el.textContent?.startsWith("Paid"),
    )!;
    expect(paid.getAttribute("href")).toBe(`${base}?status=paid`);
  });
  it("shows billing details and unlocks invoice email sending once a payment link is pasted or saved", async () => {
    await render({
      eventId: record.id,
      records: [
        {
          subscription: record,
          name: "Client",
          email: "client@example.test",
          billingEmail: "billing@example.test",
          accountCountry: "BD",
          accountPhone: "+8801712345678",
          address: "221B Baker St",
          zipCode: "1207",
          isClient: true,
        },
      ],
    });
    expect(host.textContent).toContain("Full name");
    expect(host.textContent).toContain("Account email");
    expect(host.textContent).toContain("Billing email");
    expect(host.textContent).toContain("billing@example.test");
    expect(host.textContent).toContain("Address");
    expect(host.textContent).toContain("221B Baker St");
    expect(host.textContent).toContain("ZIP / Postal code");
    expect(host.textContent).toContain("1207");
    expect(host.textContent).not.toContain("Send invoice & link email");

    const input = host.querySelector<HTMLInputElement>(
      `#payment-link-${record.id}`,
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      setter.call(input, "https://pay.stripe.com/c/pay/test_123");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("Send invoice & link email");
    expect(host.textContent).toContain("billing@example.test");

    await render({
      eventId: record.id,
      records: [
        {
          subscription: {
            ...record,
            manualPaymentUrl: "https://pay.stripe.com/c/pay/test_123",
          },
          name: "Client",
          email: "client@example.test",
          billingEmail: "billing@example.test",
          accountCountry: "BD",
          accountPhone: "+8801712345678",
          address: "221B Baker St",
          zipCode: "1207",
          isClient: true,
        },
      ],
    });
    expect(host.textContent).toContain("Send invoice & link email");
    expect(host.textContent).toContain("Open saved link");
  });
  it("renders Trash tab with restore and permanent delete confirmations", async () => {
    const trashedRecord = {
      ...record,
      deletedAt: new Date("2026-10-05T00:00:00.000Z"),
    };
    await render(
      {
        status: "trash",
        summary: { total: 1, paid: 0, unpaid: 1, trashed: 1 },
        records: [
          {
            subscription: trashedRecord,
            name: "Client",
            email: "client@example.test",
            billingEmail: null,
            accountCountry: null,
            accountPhone: null,
            address: null,
            zipCode: null,
            isClient: true,
          },
        ],
        eventId: trashedRecord.id,
      },
      `?status=trash&event=${trashedRecord.id}`,
    );
    expect(host.textContent).toContain("Trash1");
    expect(host.textContent).toContain("In trash");
    expect(host.textContent).toContain("Hidden from the client's portal");
    expect(host.textContent).not.toContain("Manual payment link");
    expect(button("Restore")).toBeTruthy();
    expect(button("Delete permanently")).toBeTruthy();

    await click(button("Restore"));
    await click(button("Restore order"));
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0][0] as FormData).get("intent")).toBe("restore-purchase");

    await click(button("Cancel"));
    await click(button("Delete permanently"));
    await click(
      [...host.querySelectorAll<HTMLButtonElement>("button")].find((el) =>
        el.className.includes("clients-button--danger"),
      )!,
    );
    expect(submit).toHaveBeenCalledTimes(2);
    expect((submit.mock.calls[1][0] as FormData).get("intent")).toBe(
      "permanently-delete-purchase",
    );
  });
  it("shows helpful empty state when Trash has no orders", async () => {
    await render({
      status: "trash",
      summary: { total: 0, paid: 0, unpaid: 0, trashed: 0 },
      records: [],
    });
    expect(host.textContent).toContain("Trash is empty");
  });
  it("allows admins to record payment on Cryptomus-initiated orders and revert admin-confirmed orders", async () => {
    const cryptomusUnpaid: CustomerSubscription = {
      ...record,
      paymentProvider: "cryptomus",
      cryptomusInvoiceUuid: "9d4d98aa-f971-4d85-9f21-2b4b2fb99360",
      cryptomusPaymentUrl: "https://pay.cryptomus.com/pay/test",
      cryptomusInvoiceExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    };
    await render({
      eventId: cryptomusUnpaid.id,
      records: [
        {
          subscription: cryptomusUnpaid,
          name: "Client",
          email: "client@example.test",
          billingEmail: null,
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });
    expect(host.textContent).toContain("Waiting for Cryptomus payment");
    await click(button("Record payment"));
    await click(button("Confirm payment received"));
    expect(submit).toHaveBeenCalledTimes(1);
    expect((submit.mock.calls[0][0] as FormData).get("intent")).toBe("mark-paid");
    await click(button("Cancel"));

    await render({
      eventId: cryptomusUnpaid.id,
      records: [
        {
          subscription: {
            ...cryptomusUnpaid,
            status: "paid",
            paidAt: new Date("2026-10-21T12:00:00.000Z"),
            paidBy: "admin-1",
          },
          name: "Client",
          email: "client@example.test",
          billingEmail: null,
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });
    expect(host.textContent).toContain("Manual confirmation");
    expect(button("Set unpaid")).toBeTruthy();
  });
  it("supports quick Set as paid and Set as unpaid row buttons with explicit confirmation and focus return", async () => {
    await render();
    const quickPaid = button("Set as paid");
    expect(quickPaid).toBeTruthy();
    await click(quickPaid);
    expect(submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Confirm payment received"));
    await click(button("Cancel"));
    expect(document.activeElement).toBe(button("Set as paid"));

    await click(button("Set as paid"));
    await click(button("Confirm payment received"));
    expect(submit).toHaveBeenCalledTimes(1);
    const paidForm = submit.mock.calls[0][0] as FormData;
    expect(paidForm.get("intent")).toBe("mark-paid");
    expect(paidForm.get("subscriptionId")).toBe(record.id);
    expect(paidForm.get("expectedUpdatedAt")).toBe(
      record.updatedAt.toISOString(),
    );

    const paidRecord: CustomerSubscription = {
      ...record,
      status: "paid",
      paidAt: new Date("2026-10-21T12:00:00.000Z"),
      paidBy: "admin-1",
    };
    await render({
      summary: { total: 1, paid: 1, unpaid: 0 },
      records: [
        {
          subscription: paidRecord,
          name: "Client",
          email: "client@example.test",
          billingEmail: null,
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });
    const quickUnpaid = button("Set as unpaid");
    expect(quickUnpaid).toBeTruthy();
    await click(quickUnpaid);
    expect(document.activeElement).toBe(button("Confirm unpaid"));
    await click(button("Cancel"));
    expect(document.activeElement).toBe(button("Set as unpaid"));

    await click(button("Set as unpaid"));
    await click(button("Confirm unpaid"));
    expect(submit).toHaveBeenCalledTimes(2);
    const unpaidForm = submit.mock.calls[1][0] as FormData;
    expect(unpaidForm.get("intent")).toBe("mark-unpaid");
    expect(unpaidForm.get("subscriptionId")).toBe(paidRecord.id);
  });
  it("hides quick payment toggles for trashed orders and Cryptomus-settled orders", async () => {
    await render({
      status: "trash",
      summary: { total: 0, paid: 0, unpaid: 0, trashed: 1 },
      records: [
        {
          subscription: {
            ...record,
            deletedAt: new Date("2026-10-05T00:00:00.000Z"),
          },
          name: "Client",
          email: "client@example.test",
          billingEmail: null,
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });
    expect(button("Set as paid")).toBeUndefined();
    expect(button("Set as unpaid")).toBeUndefined();

    await render({
      summary: { total: 1, paid: 1, unpaid: 0 },
      records: [
        {
          subscription: {
            ...record,
            status: "paid",
            paidAt: new Date("2026-10-21T12:00:00.000Z"),
            paidBy: null,
            paymentProvider: "cryptomus",
          },
          name: "Client",
          email: "client@example.test",
          billingEmail: null,
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });
    expect(button("Set as paid")).toBeUndefined();
    expect(button("Set as unpaid")).toBeUndefined();
  });
  it("shows payment received confirmation email buttons on paid orders and submits when pressed", async () => {
    await render();
    expect(button("Email confirmation")).toBeUndefined();

    const paidRecord: CustomerSubscription = {
      ...record,
      status: "paid",
      paidAt: new Date("2026-10-21T12:00:00.000Z"),
      paidBy: "admin-1",
    };
    await render({
      summary: { total: 1, paid: 1, unpaid: 0 },
      records: [
        {
          subscription: paidRecord,
          name: "Client",
          email: "client@example.test",
          billingEmail: "billing@example.test",
          accountCountry: null,
          accountPhone: null,
          address: null,
          zipCode: null,
          isClient: true,
        },
      ],
    });

    await click(button("Email confirmation"));
    expect(submit).toHaveBeenCalledTimes(1);
    const rowEmailForm = submit.mock.calls[0][0] as FormData;
    expect(rowEmailForm.get("intent")).toBe("send-payment-confirmation-email");
    expect(rowEmailForm.get("subscriptionId")).toBe(paidRecord.id);

    await click(
      host.querySelector<HTMLButtonElement>(".client-order-summary")!,
    );
    expect(host.textContent).toContain("billing@example.test");
    await click(button("Send payment confirmation email"));
    expect(submit).toHaveBeenCalledTimes(2);
    const detailEmailForm = submit.mock.calls[1][0] as FormData;
    expect(detailEmailForm.get("intent")).toBe(
      "send-payment-confirmation-email",
    );
    expect(detailEmailForm.get("subscriptionId")).toBe(paidRecord.id);
  });
});
