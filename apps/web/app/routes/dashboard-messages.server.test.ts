import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
const mocks = vi.hoisted(() => {
  const offset = vi.fn(async () => [{ id: "message-last-page" }]);
  const count = vi.fn(async () => [{ count: 21 }]);
  const inboxRows = vi.fn(async () => [{ id: "message-1", email: "Alex@Example.com" }]);
  const blockedEmails = vi.fn(async () => [{ email: "blocked@example.com", createdAt: new Date("2026-11-01T00:00:00Z") }]);
  const whereCalls: unknown[] = [];
  const select = vi.fn((columns?: Record<string, unknown>) => ({ from: () => ({
    where: (condition: unknown) => {
      whereCalls.push(condition);
      if (columns && "count" in columns) return count();
      return columns
        ? { limit: inboxRows }
        : { orderBy: () => ({ limit: () => ({ offset }) }) };
    },
    orderBy: () => blockedEmails(),
  }) }));
  const deletedMessages = vi.fn(async () => [{ id: "message-1" }]);
  const deleteWhere = vi.fn(() => ({ returning: deletedMessages }));
  const remove = vi.fn(() => ({ where: deleteWhere }));
  const insertOnConflict = vi.fn();
  const insertValues = vi.fn(() => ({ onConflictDoNothing: insertOnConflict }));
  const insert = vi.fn(() => ({ values: insertValues }));
  return { db: { select, delete: remove, insert }, offset, count, inboxRows, blockedEmails, whereCalls, deletedMessages, deleteWhere, insertValues, insertOnConflict };
});
vi.mock("../lib/db.server", () => ({ getDbFromContext: () => mocks.db }));
vi.mock("../lib/contact-inbox-access.server", () => ({ requireContactInboxAccess: async () => ({ db: mocks.db, user: { id: "admin-1", email: "admin@example.com", name: "Admin", role: "admin" }, allowedFeatures: ["support"] }) }));
vi.mock("../lib/usage-protection.server", () => ({ consumeUsageLimit: async () => "allowed", requestBodyExceedsLimit: () => false }));
import { action, loader } from "./dashboard-messages";
const args = (search: string) => {
  const url = new URL(`http://localhost:3002/dashboard/messages?${search}`);
  return { request: new Request(url), url, params: {}, context: {} } as Parameters<typeof loader>[0];
};
beforeEach(() => { vi.clearAllMocks(); mocks.count.mockResolvedValue([{ count: 21 }]); mocks.inboxRows.mockResolvedValue([{ id: "message-1", email: "Alex@Example.com" }]); mocks.blockedEmails.mockResolvedValue([]); mocks.deletedMessages.mockResolvedValue([{ id: "message-1" }]); mocks.whereCalls.length = 0; });
describe("contact inbox pagination", () => {
  it("fetches the last real page when the requested page is too large", async () => {
    const result = await loader(args("page=999999999999"));
    expect(mocks.offset).toHaveBeenCalledWith(20);
    expect(result).toMatchObject({ page: 3, totalPages: 3, unreadCount: 21, messages: [{ id: "message-last-page" }] });
    expect(mocks.count).toHaveBeenCalledTimes(4);
  });
  it.each(["NaN", "Infinity", "-2", "1.5"])("uses the first page for invalid input %s", async (page) => {
    const result = await loader(args(`page=${page}`));
    expect(mocks.offset).toHaveBeenCalledWith(0);
    expect(result).toMatchObject({ page: 1 });
  });
  it("keeps empty inboxes on page one", async () => {
    mocks.count.mockResolvedValue([{ count: 0 }]);
    expect(await loader(args("page=9"))).toMatchObject({ page: 1, totalPages: 1, total: 0 });
    expect(mocks.offset).toHaveBeenCalledWith(0);
  });

  it("excludes partner applications from the inbox, metrics, and unread count", async () => {
    await loader(args(""));

    expect(mocks.whereCalls).toHaveLength(5);
    for (const condition of mocks.whereCalls) {
      const query = new PgDialect().sqlToQuery(condition as SQL);
      const normalizedSql = query.sql.toLowerCase();
      expect(normalizedSql).toContain('"contact_messages"."project_type" is null');
      expect(normalizedSql).toContain('"contact_messages"."project_type" <>');
      expect(query.params).toContain("Video editor partner application");
    }
  });

  it("loads the blocked-address list with the inbox", async () => {
    mocks.blockedEmails.mockResolvedValue([{ email: "blocked@example.com", createdAt: new Date("2026-11-01T00:00:00Z") }]);
    const result = await loader(args(""));
    expect(result).toMatchObject({ blockedEmails: [{ email: "blocked@example.com" }] });
    expect(mocks.blockedEmails).toHaveBeenCalledOnce();
  });

  it("removes the stale unknown-action alert while preserving other inbox filters", async () => {
    const response = await loader(args("filter=unreplied&page=2&error=Unknown+messages+action."));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(302);
    expect((response as Response).headers.get("Location")).toBe("/dashboard/messages?filter=unreplied&page=2");
    expect((response as Response).headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.count).not.toHaveBeenCalled();
  });
});

function actionArgs(intent: string, fields: Record<string, string> = {}) {
  const formData = new FormData();
  formData.set("intent", intent);
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  const url = new URL("https://edicut.com/dashboard/messages");
  const request = new Request(url, { method: "POST", headers: { Origin: url.origin }, body: formData });
  return { request, url, params: {}, context: {} } as Parameters<typeof action>[0];
}

describe("enquiry actions", () => {
  it("deletes an enquiry from its own row", async () => {
    const response = await action(actionArgs("delete", {
      messageId: "00000000-0000-0000-0000-000000000001",
      returnTo: "/dashboard/messages?page=2",
    }));

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toContain("flash=Deleted+1+enquiry.");
    expect(mocks.deleteWhere).toHaveBeenCalledOnce();
    const query = new PgDialect().sqlToQuery(mocks.deleteWhere.mock.calls[0][0] as SQL);
    expect(query.params).toContain("00000000-0000-0000-0000-000000000001");
  });

  it("adds an enquiry sender to the email blacklist in normalized form", async () => {
    const response = await action(actionArgs("block-sender", {
      messageId: "00000000-0000-0000-0000-000000000001",
    }));

    expect(response).toBeInstanceOf(Response);
    expect(mocks.insertValues).toHaveBeenCalledWith({ email: "alex@example.com" });
    expect(mocks.insertOnConflict).toHaveBeenCalledOnce();
  });

  it("neutralizes dot-segment open redirect attempts in returnTo", async () => {
    const response = await action(actionArgs("delete", {
      messageId: "00000000-0000-0000-0000-000000000001",
      returnTo: "/dashboard/messages/../../..//attacker.example/phish",
    }));

    expect(response).toBeInstanceOf(Response);
    const location = (response as Response).headers.get("Location") ?? "";
    expect(location.startsWith("/dashboard/messages?")).toBe(true);
    expect(location).not.toContain("attacker.example");
  });
});
