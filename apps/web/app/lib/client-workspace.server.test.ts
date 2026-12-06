import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { type SQL } from "drizzle-orm";
import { creatorProfiles } from "@edicut/db/schema";
import type { DatabaseClient } from "@edicut/db/client";
import { assignActivePackageToProject, createPurchasedProject, createUnpaidProject, loadClientWorkspace, loadCreatorProfile, resetCreatorProfile, saveCreatorProfile } from "./client-workspace.server";
import type { CreatorProfile, ProjectBrief } from "./client-intake";
import { SHORT_FORM_PACKAGE_SLUG } from "./subscriptions";

const ownerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const subscriptionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const profile: CreatorProfile = {
  channelName: "Studio Channel", channelUrl: "https://youtube.com/@studio", brandUrl: "",
};
const brief: ProjectBrief = {
  title: "Launch video", objective: "Introduce the new channel", videoType: "YouTube video", finishedMinutes: 8,
  rawMinutes: 60, aspectRatio: "16:9", resolution: "1080p", deadline: "2026-10-20",
  footageUrl: "https://drive.google.com/file/d/abc", scriptUrl: "", referenceUrl: "", instructions: "Keep the pacing clear and friendly.",
  captions: "Burned-in", editingMinutes: 15,
};

describe("package status on recent orders", () => {
  it("distinguishes fully used allowances from an expired period and a remaining balance", async () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const rows = [
      { id: "available", paidAt: new Date("2026-11-20T12:00:00Z"), grantedUnits: 60, usedUnits: 20 },
      { id: "finished", paidAt: new Date("2026-10-05T12:00:00Z"), grantedUnits: 60, usedUnits: 60 },
      { id: "ended", paidAt: new Date("2026-11-05T12:00:00Z"), grantedUnits: 60, usedUnits: 20 },
      { id: "pending", paidAt: null, grantedUnits: 60, usedUnits: 0 },
    ].map(({ id, paidAt, grantedUnits, usedUnits }) => ({
      subscription: {
        id, paidAt, status: paidAt ? "paid" : "unpaid", purchaseType: "monthly",
        packageSlug: "creator-plus", planName: "Growth",
      },
      entitlement: { grantedUnits, usedUnits },
    }));
    const select = vi.fn(() => ({
      from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockResolvedValue(rows), limit: vi.fn().mockResolvedValue([]),
    }));
    const workspace = await loadClientWorkspace({ select } as unknown as DatabaseClient, ownerId, now);

    expect(workspace.subscriptions.map(({ id, packageStatus }) => [id, packageStatus])).toEqual([
      ["available", "active"], ["finished", "used"], ["ended", "expired"], ["pending", null],
    ]);
  });
});

describe("creator profile loading", () => {
  it("loads only supported fields for the requested owner", async () => {
    const chain = {
      from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ details: { channelName: "Studio", audience: "Creators", niche: "Legacy", language: "Legacy", cadence: "Legacy" } }]),
    };
    const db = { select: vi.fn(() => chain) } as unknown as DatabaseClient;

    await expect(loadCreatorProfile(db, ownerId)).resolves.toEqual({ channelName: "Studio" });
    const query = new PgDialect().sqlToQuery(chain.where.mock.calls[0]![0]);
    expect(query.sql).toContain("owner_id");
    expect(query.params).toEqual([ownerId]);
  });
  it("treats an empty saved profile as absent even if obsolete fields remain in storage", async () => {
    const chain = {
      from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ details: { niche: "Legacy", language: "Legacy", cadence: "Legacy" } }]),
    };
    await expect(loadCreatorProfile({ select: vi.fn(() => chain) } as unknown as DatabaseClient, ownerId)).resolves.toBeNull();
  });
});

function purchasedProjectDb(packageSlug: string) {
  const selectResults = [
    [{ details: profile }],
    [{
      subscription: {
        id: subscriptionId, ownerId, packageSlug, planName: packageSlug, purchaseType: "single",
        status: "paid", paidAt: new Date(Date.now() - 1_000), deletedAt: null,
      },
      entitlement: { grantedUnits: 1, usedUnits: 0 },
    }],
    [],
  ];
  let index = 0;
  const select = vi.fn(() => {
    const rows = selectResults[index++] ?? [];
    return {
      from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockResolvedValue(rows), limit: vi.fn().mockResolvedValue(rows),
    };
  });
  const execute = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ project_id: "project-id" }]);
  return { db: { select, execute } as unknown as DatabaseClient, execute };
}

describe("purchased project concurrency", () => {
  it.each([
    { purchaseType: "monthly", pendingMigration: false },
    { purchaseType: "single", pendingMigration: false },
    { purchaseType: "monthly", pendingMigration: true },
  ] as const)("preserves $purchaseType billing units (pending migration: $pendingMigration)", async ({ purchaseType, pendingMigration }) => {
    const selectResults = [
      [{ details: profile }],
      [{
        subscription: {
          id: subscriptionId, ownerId, packageSlug: purchaseType === "monthly" ? "creator-pro" : "single-creator", planName: "Studio", purchaseType,
          status: "paid", paidAt: new Date(Date.now() - 1_000), deletedAt: null,
        },
        entitlement: { grantedUnits: 6600, usedUnits: 0 },
      }],
      [],
    ];
    let selectIndex = 0;
    const select = vi.fn(() => {
      const rows = selectResults[selectIndex++];
      const chain = {
        from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(rows), limit: vi.fn().mockResolvedValue(rows),
      };
      return chain;
    });
    const execute = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ project_id: "project-id" }]);
    if (pendingMigration) execute.mockReset().mockResolvedValueOnce([]).mockRejectedValueOnce({ cause: { code: "23514", constraint: "project_intakes_reserved_check" } });
    const db = { select, execute } as unknown as DatabaseClient;

    expect(await createPurchasedProject(db, ownerId, subscriptionId, "cccccccc-cccc-4ccc-8ccc-cccccccccccc", brief)).toEqual(pendingMigration ? { error: expect.stringContaining("Your balance was not charged") } : { id: expect.any(String) });
    const compiled = new PgDialect().sqlToQuery(execute.mock.calls[1][0]);
    const query = compiled.sql;
    expect(query).toContain("WITH eligible AS MATERIALIZED");
    expect(query).toContain("FOR UPDATE OF s");
    expect(query).toContain("NULL::varchar, NULL::varchar");
    expect(query.indexOf("FOR UPDATE OF s")).toBeLessThan(query.indexOf("UPDATE purchase_entitlements"));
    expect(query).toContain("e.used_units < e.granted_units");
    const unitParameter = Number(query.match(/used_units = used_units \+ \$(\d+)/)![1]) - 1;
    expect(compiled.params[unitParameter]).toBe(purchaseType === "monthly" ? 0 : 1);
    const savedBrief = compiled.params.find(value => typeof value === "string" && value.startsWith('{"title":'));
    expect(JSON.parse(String(savedBrief))).toMatchObject({ editingMinutes: 0 });
    expect(compiled.params.some(value => typeof value === "string" && value.includes(purchaseType === "monthly" ? "no hours deducted at submission" : "Uses one purchased video credit"))).toBe(true);
  });
  it("rejects a short-form brief longer than 60 seconds before consuming a video credit", async () => {
    const { db, execute } = purchasedProjectDb(SHORT_FORM_PACKAGE_SLUG);
    const shortBrief = { ...brief, finishedMinutes: 1.01, aspectRatio: "9:16" };

    await expect(createPurchasedProject(db, ownerId, subscriptionId, "dddddddd-dddd-4ddd-8ddd-dddddddddddd", shortBrief))
      .resolves.toEqual({ error: expect.stringContaining("up to 60 seconds") });
    expect(execute).not.toHaveBeenCalled();
  });
  it("keeps already-paid retired Studio orders fulfillable at their original limit", async () => {
    const { db, execute } = purchasedProjectDb("single-studio");
    const legacyBrief = { ...brief, finishedMinutes: 15 };

    await expect(createPurchasedProject(db, ownerId, subscriptionId, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", legacyBrief))
      .resolves.toEqual({ id: expect.any(String) });
    expect(execute).toHaveBeenCalledTimes(2);
  });
  it("creates a project without a creator profile using the account name or Personal fallback", async () => {
    const selectResults = [
      [],
      [{
        subscription: {
          id: subscriptionId, ownerId, packageSlug: "single-creator", planName: "Creator Video", purchaseType: "single",
          status: "paid", paidAt: new Date(Date.now() - 1_000), deletedAt: null,
        },
        entitlement: { grantedUnits: 1, usedUnits: 0 },
      }],
      [],
      [{ name: "Alex Creator" }],
    ];
    let index = 0;
    const select = vi.fn(() => {
      const rows = selectResults[index++] ?? [];
      return {
        from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(rows), limit: vi.fn().mockResolvedValue(rows),
      };
    });
    const execute = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ project_id: "project-id" }]);
    const db = { select, execute } as unknown as DatabaseClient;

    await expect(createPurchasedProject(db, ownerId, subscriptionId, "ffffffff-ffff-4fff-8fff-ffffffffffff", brief))
      .resolves.toEqual({ id: expect.any(String) });
    const compiled = new PgDialect().sqlToQuery(execute.mock.calls[1][0]);
    expect(compiled.sql).not.toContain("JOIN creator_profiles");
    expect(compiled.params).toContain("Alex Creator");
    expect(compiled.params).toContain("{}");
    expect(compiled.params.some(value => typeof value === "string" && value.includes("Creator profile: Not provided (optional)"))).toBe(true);
  });
  it("allows starting an unpaid project before payment and records a quote_requested project", async () => {
    const selectResults = [
      [],
      [],
      [],
      [{ name: "Unpaid Client" }],
      [],
    ];
    let index = 0;
    const select = vi.fn(() => {
      const rows = selectResults[index++] ?? [];
      return {
        from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(rows), limit: vi.fn().mockResolvedValue(rows),
      };
    });
    const insertedValues: Array<Record<string, unknown>> = [];
    const insert = vi.fn(() => {
      const chain = {
        values: vi.fn((vals: Record<string, unknown>) => {
          insertedValues.push(vals);
          return {
            onConflictDoUpdate: vi.fn(() => ({
              returning: vi.fn().mockResolvedValue([{ id: "unpaid-sub-id" }]),
            })),
          };
        }),
      };
      return chain;
    });
    const db = { select, insert } as unknown as DatabaseClient;

    await expect(createUnpaidProject(db, ownerId, "single-creator", "11111111-1111-4111-8111-111111111111", brief))
      .resolves.toEqual({ id: expect.any(String) });
    expect(insertedValues[0]).toMatchObject({
      ownerId,
      title: brief.title,
      channelName: "Unpaid Client",
      packageSlug: "single-creator",
      billingStatus: "quote_requested",
      estimatedAmountCents: 8000,
    });
    expect(insertedValues[1]).toMatchObject({
      ownerId,
      kind: "source",
      shareUrl: brief.footageUrl,
    });
    expect(insertedValues[2]).toMatchObject({
      ownerId,
      packageSlug: "single-creator",
      planName: "Creator Video",
      amountCents: 8000,
    });
  });
  it("preserves legacy channel fields when saving the reduced profile", async () => {
    const execute = vi.fn().mockResolvedValue([{ owner_id: ownerId }]);
    const db = { execute } as unknown as DatabaseClient;
    expect(await saveCreatorProfile(db, ownerId, profile)).toBe(true);
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]).sql;
    expect(query).toContain("details = creator_profiles.details || EXCLUDED.details");
    expect(query).not.toContain("customer_subscriptions");
  });
});

describe("creator profile reset", () => {
  it("deletes only the profile row belonging to the selected user", async () => {
    const filters: SQL[] = [];
    const returning = vi.fn().mockResolvedValue([{ ownerId }]);
    const where = vi.fn((condition: SQL) => {
      filters.push(condition);
      return { returning };
    });
    const deleteFrom = vi.fn(() => ({ where }));
    const db = { delete: deleteFrom } as unknown as DatabaseClient;

    expect(await resetCreatorProfile(db, ownerId)).toBe(true);
    expect(deleteFrom).toHaveBeenCalledWith(creatorProfiles);
    expect(returning).toHaveBeenCalledOnce();

    const query = new PgDialect().sqlToQuery(filters[0]!);
    expect(query.sql).toContain("owner_id");
    expect(query.params).toEqual([ownerId]);
  });

  it("reports when the user has no saved profile", async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ returning });
    const deleteFrom = vi.fn().mockReturnValue({ where });
    const db = { delete: deleteFrom } as unknown as DatabaseClient;

    expect(await resetCreatorProfile(db, ownerId)).toBe(false);
  });
});

describe("unassigned brief submission and admin active package assignment", () => {
  it("saves a pre-payment project without creating a subscription order when no active package is chosen", async () => {
    const insertedValues: Array<Record<string, unknown>> = [];
    const select = vi.fn(() => {
      const chain = {
        from: vi.fn(() => chain),
        leftJoin: vi.fn(() => chain),
        where: vi.fn(() => chain),
        orderBy: vi.fn().mockResolvedValue([]),
        limit: vi.fn().mockResolvedValue([]),
      };
      return chain;
    });
    const insert = vi.fn(() => ({
      values: vi.fn((vals: Record<string, unknown>) => {
        insertedValues.push(vals);
        return Promise.resolve([]);
      }),
    }));
    const db = { select, insert } as unknown as DatabaseClient;

    await expect(createUnpaidProject(db, ownerId, "", "11111111-1111-4111-8111-111111111111", brief))
      .resolves.toEqual({ id: expect.any(String) });
    expect(insertedValues[0]).toMatchObject({
      ownerId,
      packageSlug: "unassigned",
      billingStatus: "quote_requested",
      estimatedAmountCents: 0,
    });
    expect(insertedValues).toHaveLength(2);
  });

  it("assigns an active paid package to an existing project and updates billing and intake", async () => {
    const projectId = "99999999-9999-4999-8999-999999999999";
    const updatedSets: Array<Record<string, unknown>> = [];
    const tx = {
      execute: vi.fn(async (query: unknown) => {
        const sqlText = JSON.stringify(query);
        if (sqlText.includes("FROM workspace_projects")) {
          return [{
            id: projectId,
            ownerId,
            title: "Project Alpha",
            packageSlug: "unassigned",
            estimatedAmountCents: 0,
            finalAmountCents: null,
          }];
        }
        if (sqlText.includes("UPDATE purchase_entitlements")) {
          return [{ subscription_id: subscriptionId }];
        }
        return [];
      }),
      select: vi.fn(() => {
        const chain = {
          from: vi.fn(() => chain),
          where: vi.fn(() => chain),
          limit: vi.fn(async () => {
            if (tx.select.mock.calls.length === 1) return [];
            return [{
              id: subscriptionId,
              ownerId,
              packageSlug: "single-creator",
              planName: "Creator Video",
              purchaseType: "single",
              status: "paid",
              paidAt: new Date("2026-12-01T00:00:00.000Z"),
              amountCents: 8000,
            }];
          }),
        };
        return chain;
      }),
      update: vi.fn(() => ({
        set: vi.fn((vals: Record<string, unknown>) => {
          updatedSets.push(vals);
          return { where: vi.fn().mockResolvedValue([]) };
        }),
      })),
    };
    const db = {
      transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    } as unknown as DatabaseClient;

    const result = await assignActivePackageToProject(db, { projectId, subscriptionId });
    expect(result).toEqual({
      success: "Assigned Creator Video to “Project Alpha”.",
      packageSlug: "single-creator",
      subscriptionId,
    });
    expect(updatedSets[0]).toMatchObject({
      packageSlug: "single-creator",
      billingStatus: "paid",
      estimatedAmountCents: 8000,
      finalAmountCents: 8000,
    });
  });
});
