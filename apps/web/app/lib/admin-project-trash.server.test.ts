import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { DatabaseClient } from "@edicut/db/client";
import {
  loadAssignedProjects,
  loadTrashedProjectCount,
  permanentlyDeleteAdminProject,
  projectReviewAccessSql,
  restoreAdminProject,
  trashAdminProject,
} from "./project-review.server";

const adminActor = {
  id: "11111111-1111-4111-8111-111111111111",
  key: "admin:11111111-1111-4111-8111-111111111111",
  name: "Admin",
  role: "admin",
  admin: true,
};

const managerActor = {
  id: "22222222-2222-4222-8222-222222222222",
  key: "user:22222222-2222-4222-8222-222222222222",
  name: "Manager",
  role: "project_manager",
  admin: false,
};

const projectId = "33333333-3333-4333-8333-333333333333";

describe("projectReviewAccessSql deleted_at filtering", () => {
  it("excludes trashed projects by default for all roles", () => {
    const adminSql = new PgDialect().sqlToQuery(projectReviewAccessSql(adminActor)).sql;
    const managerSql = new PgDialect().sqlToQuery(projectReviewAccessSql(managerActor)).sql;
    expect(adminSql).toContain("p.deleted_at IS NULL");
    expect(managerSql).toContain("p.deleted_at IS NULL");
  });

  it("allows includeTrashed only for admin actors", () => {
    const adminTrashSql = new PgDialect().sqlToQuery(
      projectReviewAccessSql(adminActor, "read", true),
    ).sql;
    const managerTrashSql = new PgDialect().sqlToQuery(
      projectReviewAccessSql(managerActor, "read", true),
    ).sql;
    expect(adminTrashSql).not.toContain("p.deleted_at IS NULL");
    expect(managerTrashSql).toContain("p.deleted_at IS NULL");
  });

  it("queries trashed projects only when view=trash and actor is admin", async () => {
    const execute = vi.fn(async (_query: SQL) => []);
    const db = { execute } as unknown as DatabaseClient;
    await loadAssignedProjects(db, adminActor, "", "trash", 1);
    const countQuery = new PgDialect().sqlToQuery(execute.mock.calls[0][0]).sql;
    expect(countQuery).toContain("p.deleted_at IS NOT NULL");
    expect(countQuery).not.toContain("p.deleted_at IS NULL");
  });
});

describe("admin project trash, restore, and permanent delete", () => {
  it("rejects non-admin actors for trash, restore, and permanent delete", async () => {
    const db = {} as unknown as DatabaseClient;
    expect(await trashAdminProject(db, managerActor, projectId)).toEqual({
      error: "Only administrators can delete projects.",
    });
    expect(await restoreAdminProject(db, managerActor, projectId)).toEqual({
      error: "Only administrators can restore projects.",
    });
    expect(await permanentlyDeleteAdminProject(db, managerActor, projectId)).toEqual({
      error: "Only administrators can permanently delete projects.",
    });
    expect(await loadTrashedProjectCount(db, managerActor)).toBe(0);
  });

  it("moves an active project to Trash with optimistic concurrency", async () => {
    const execute = vi.fn(async (_query: SQL) => [{ id: projectId }]);
    const db = { execute } as unknown as DatabaseClient;
    const result = await trashAdminProject(db, adminActor, projectId, "2026-12-08T10:00:00.000Z");
    expect(result).toEqual({ success: "Project moved to Trash." });
    const sqlText = new PgDialect().sqlToQuery(execute.mock.calls[0][0]).sql;
    expect(sqlText).toContain("SET deleted_at = now(), updated_at = now()");
    expect(sqlText).toContain("deleted_at IS NULL");
  });

  it("restores a trashed project from Trash", async () => {
    const execute = vi.fn(async (_query: SQL) => [{ id: projectId }]);
    const db = { execute } as unknown as DatabaseClient;
    const result = await restoreAdminProject(db, adminActor, projectId, "2026-12-08T10:00:00.000Z");
    expect(result).toEqual({ success: "Project restored from Trash." });
    const sqlText = new PgDialect().sqlToQuery(execute.mock.calls[0][0]).sql;
    expect(sqlText).toContain("SET deleted_at = NULL, updated_at = now()");
    expect(sqlText).toContain("deleted_at IS NOT NULL");
  });

  it("blocks permanent deletion if the project is not in Trash yet", async () => {
    const txExecute = vi.fn(async (_query: SQL) => [
      { id: projectId, deletedAt: null, updatedAt: "2026-12-08T10:00:00.000Z" },
    ]);
    const db = {
      transaction: async <T>(fn: (tx: { execute: typeof txExecute }) => Promise<T>) =>
        fn({ execute: txExecute }),
    } as unknown as DatabaseClient;
    const result = await permanentlyDeleteAdminProject(db, adminActor, projectId);
    expect(result).toEqual({
      error: "Move this project to Trash before permanently deleting it.",
    });
  });

  it("blocks permanent deletion if linked to an affiliate payout item", async () => {
    const txExecute = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: projectId,
          deletedAt: "2026-12-08T10:05:00.000Z",
          updatedAt: "2026-12-08T10:05:00.000Z",
        },
      ])
      .mockResolvedValueOnce([{ id: "44444444-4444-4444-8444-444444444444" }]);
    const db = {
      transaction: async <T>(fn: (tx: { execute: typeof txExecute }) => Promise<T>) =>
        fn({ execute: txExecute }),
    } as unknown as DatabaseClient;
    const result = await permanentlyDeleteAdminProject(db, adminActor, projectId);
    expect(result).toEqual({
      error: "This project is linked to an affiliate payout and cannot be permanently deleted.",
    });
  });

  it("releases reserved entitlement units before deleting a trashed project permanently", async () => {
    const subId = "55555555-5555-4555-8555-555555555555";
    const txExecute = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: projectId,
          deletedAt: "2026-12-08T10:05:00.000Z",
          updatedAt: "2026-12-08T10:05:00.000Z",
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ subscriptionId: subId, reservedUnits: 2 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const db = {
      transaction: async <T>(fn: (tx: { execute: typeof txExecute }) => Promise<T>) =>
        fn({ execute: txExecute }),
    } as unknown as DatabaseClient;
    const result = await permanentlyDeleteAdminProject(
      db,
      adminActor,
      projectId,
      "2026-12-08T10:05:00.000Z",
    );
    expect(result).toEqual({ success: "Project permanently deleted." });
    expect(txExecute).toHaveBeenCalledTimes(5);
    const releaseSql = new PgDialect().sqlToQuery(txExecute.mock.calls[3][0]).sql;
    const deleteSql = new PgDialect().sqlToQuery(txExecute.mock.calls[4][0]).sql;
    expect(releaseSql).toContain("UPDATE purchase_entitlements");
    expect(releaseSql).toContain("GREATEST(0, used_units -");
    expect(deleteSql).toContain("DELETE FROM workspace_projects");
  });
});
