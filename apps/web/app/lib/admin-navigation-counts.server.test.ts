import type { DatabaseClient } from "@edicut/db/client";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { getAdminNavigationCounts, getAdminPendingProjectCount, markAdminProjectsViewed } from "./admin-navigation-counts.server";

describe("admin notification counts", () => {
  it("excludes paid/deleted orders, read/replied enquiries, and partner applications", async () => {
    const execute = vi.fn().mockResolvedValue([{ pendingOrderCount: "3", unreadEnquiryCount: "7" }]);
    const db = { execute } as unknown as DatabaseClient;
    expect(await getAdminNavigationCounts(db)).toEqual({ pendingOrderCount: 3, unreadEnquiryCount: 7 });
    const dialect = new PgDialect();
    expect(execute).toHaveBeenCalledOnce();
    const orders = dialect.sqlToQuery(execute.mock.calls[0][0]);
    expect(orders.sql).toContain('"customer_subscriptions"."deleted_at" IS NULL');
    expect(orders.sql).toContain('"customer_subscriptions"."status" =');
    expect(orders.sql).toContain("= 'unpaid'");
    expect(orders.sql).toContain('"contact_messages"."replied_at" IS NULL');
    expect(orders.sql).toContain('"contact_messages"."status" <>');
    expect(orders.sql).toContain("<> 'read'");
    expect(orders.sql.toLowerCase()).toContain('"contact_messages"."project_type" is null');
    expect(orders.sql).toContain('"contact_messages"."project_type" <>');
    expect(orders.params).toContain("Video editor partner application");
  });

  it("filters pending project badge by per-admin database view receipts and persists viewed project IDs", async () => {
    const adminId = "11111111-1111-4111-8111-111111111111";
    const projectId = "22222222-2222-4222-8222-222222222222";
    const execute = vi.fn().mockResolvedValue([{ pendingProjectCount: 1 }]);
    const db = { execute } as unknown as DatabaseClient;

    expect(await getAdminPendingProjectCount(db, adminId)).toBe(1);
    const dialect = new PgDialect();
    const countQuery = dialect.sqlToQuery(execute.mock.calls[0][0]);
    expect(countQuery.sql).toContain("admin_workspace_event_reads");
    expect(countQuery.sql).toContain("project-queue-seen:");
    expect(countQuery.params).toContain(adminId);

    await markAdminProjectsViewed(db, adminId, [projectId]);
    const insertQuery = dialect.sqlToQuery(execute.mock.calls[1][0]);
    expect(insertQuery.sql).toContain("INSERT INTO admin_workspace_event_reads");
    expect(insertQuery.params).toContain(`project-queue-seen:${projectId}`);
  });
});
