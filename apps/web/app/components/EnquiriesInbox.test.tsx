// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./AdminPanelShell", () => ({
  AdminPanelShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./WorkspaceShell", () => ({
  WorkspaceShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { EnquiriesInbox } from "./EnquiriesInbox";

let host: HTMLDivElement;
let root: Root;

const baseData = {
  user: { name: "Admin", email: "admin@example.com", role: "admin" },
  allowedFeatures: ["support"] as const,
  messages: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Alex Creator",
      email: "alex@example.com",
      projectType: "YouTube video editing",
      monthlyVolume: "8 videos / month",
      message: "Looking for weekly long-form editing with fast turnaround.",
      lastReply: null,
      repliedAt: null,
      status: "new",
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Sam Studio",
      email: "sam@example.com",
      projectType: null,
      monthlyVolume: null,
      message: "Can you share pricing for podcast editing?",
      lastReply: "Sent our studio rates.",
      repliedAt: "2026-12-01T11:00:00.000Z",
      status: "replied",
      createdAt: "2026-12-01T09:00:00.000Z",
    },
  ],
  blockedEmails: [],
  filter: "all" as const,
  page: 1,
  pageSize: 10,
  total: 2,
  totalPages: 1,
  repliedCount: 1,
  unrepliedCount: 1,
  unreadCount: 1,
  flash: "",
  error: "",
};

function renderInbox(data = baseData) {
  const router = createMemoryRouter(
    [{ id: "root", path: "/dashboard/messages", element: <EnquiriesInbox data={data} /> }],
    { initialEntries: ["/dashboard/messages"] },
  );
  act(() => {
    root.render(<RouterProvider router={router} />);
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

describe("EnquiriesInbox", () => {
  it("keeps all enquiries collapsed by default and expands when clicked", () => {
    renderInbox();

    const disclosures = Array.from(host.querySelectorAll<HTMLDetailsElement>("details.enquiry-content"));
    expect(disclosures).toHaveLength(2);
    expect(disclosures.every((details) => !details.open)).toBe(true);

    const firstSummary = disclosures[0].querySelector<HTMLElement>("summary.enquiry-header");
    expect(firstSummary).not.toBeNull();
    expect(firstSummary?.textContent).toContain("Alex Creator");
    expect(firstSummary?.textContent).toContain("alex@example.com");
    expect(firstSummary?.querySelector("a")).toBeNull();

    act(() => {
      firstSummary?.click();
    });

    expect(disclosures[0].open).toBe(true);
    expect(disclosures[1].open).toBe(false);
    expect(disclosures[0].querySelector(".enquiry-body")?.textContent).toContain("Looking for weekly long-form editing with fast turnaround.");
    expect(disclosures[0].querySelector('a[href="mailto:alex@example.com"]')).not.toBeNull();
  });
});
