import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import type { DatabaseClient } from "@edicut/db/client";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => {
  const limit = vi.fn(async () => []);
  const where = vi.fn(() => ({ limit }));
  const selectFrom = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from: selectFrom }));
  const onConflictDoNothing = vi.fn();
  const insertValues = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values: insertValues }));
  const deleteWhere = vi.fn();
  const remove = vi.fn(() => ({ where: deleteWhere }));
  const db = { select, insert, delete: remove } as unknown as DatabaseClient;
  return { db, limit, where, select, insert, insertValues, onConflictDoNothing, remove, deleteWhere };
});

import {
  addContactEmailToBlacklist,
  isContactEmailBlacklisted,
  normalizeContactEmail,
  removeContactEmailFromBlacklist,
} from "./contact-email-blacklist.server";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limit.mockResolvedValue([]);
});

describe("contact email blacklist", () => {
  it("normalizes valid email addresses and rejects invalid addresses", () => {
    expect(normalizeContactEmail("  Alex+New@Example.com ")).toBe("alex+new@example.com");
    expect(normalizeContactEmail("not-an-email")).toBeNull();
    expect(normalizeContactEmail("x".repeat(250) + "@example.com")).toBeNull();
  });

  it("checks using a normalized address", async () => {
    mocks.limit.mockResolvedValueOnce([{ email: "alex@example.com" }]);

    await expect(isContactEmailBlacklisted(mocks.db, "Alex@Example.com")).resolves.toBe(true);
    const query = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0] as SQL);
    expect(query.params).toContain("alex@example.com");
  });

  it("stores normalized addresses idempotently", async () => {
    await expect(addContactEmailToBlacklist(mocks.db, "Alex@Example.com")).resolves.toBe("alex@example.com");
    expect(mocks.insertValues).toHaveBeenCalledWith({ email: "alex@example.com" });
    expect(mocks.onConflictDoNothing).toHaveBeenCalledOnce();
    await expect(addContactEmailToBlacklist(mocks.db, "invalid")).resolves.toBeNull();
    expect(mocks.insert).toHaveBeenCalledOnce();
  });

  it("removes normalized addresses", async () => {
    await expect(removeContactEmailFromBlacklist(mocks.db, "Alex@Example.com")).resolves.toBe("alex@example.com");
    const query = new PgDialect().sqlToQuery(mocks.deleteWhere.mock.calls[0][0] as SQL);
    expect(query.params).toContain("alex@example.com");
  });
});
