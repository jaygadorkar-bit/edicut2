import type { DatabaseClient } from "@edicut/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { hasPaidPackagePurchase, shouldSuppressFirstOrderOffer } from "./first-order-offer.server";

const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function fakeDb(rows: unknown[] = []) {
  const chain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(rows),
  };
  return {
    db: { select: vi.fn(() => chain) } as unknown as DatabaseClient,
    chain,
  };
}

describe("first-order offer purchase check", () => {
  it("matches paid packages to the signed-in customer and stops after one result", async () => {
    const { db, chain } = fakeDb([{ id: "purchase-1" }]);

    await expect(hasPaidPackagePurchase(db, userId)).resolves.toBe(true);

    const filter = new PgDialect().sqlToQuery(chain.where.mock.calls[0][0] as SQL);
    expect(filter.sql).toContain('"customer_subscriptions"."owner_id" = $1');
    expect(filter.sql).toContain('"customer_subscriptions"."status" = $2');
    expect(filter.params).toEqual([userId, "paid"]);
    expect(chain.limit).toHaveBeenCalledWith(1);
  });

  it("keeps the offer eligible when the customer has no paid package", async () => {
    const { db } = fakeDb();
    await expect(hasPaidPackagePurchase(db, userId)).resolves.toBe(false);
  });

  it("does not query purchase data for a visitor without a signed-in session", async () => {
    await expect(shouldSuppressFirstOrderOffer(new Request("https://edicut.test/pricing"), {})).resolves.toBe(false);
  });
});
