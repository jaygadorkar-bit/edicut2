import { sql } from "drizzle-orm";
import type { DatabaseClient } from "@edicut/db/client";
import { contactMessages, customerSubscriptions } from "@edicut/db/schema";
import { VIDEO_EDITOR_PARTNER_APPLICATION_TYPE } from "./contact-message-filters.server";

/** Outstanding manual confirmations and enquiries that have not been read or replied to. */
export async function getAdminNavigationCounts(db: DatabaseClient) {
  const result = await db.execute(sql`SELECT
    (SELECT count(*) FROM ${customerSubscriptions} WHERE ${customerSubscriptions.deletedAt} IS NULL AND ${customerSubscriptions.status} = 'unpaid') AS "pendingOrderCount",
    (SELECT count(*) FROM ${contactMessages} WHERE ${contactMessages.repliedAt} IS NULL AND ${contactMessages.status} <> 'read' AND (${contactMessages.projectType} IS NULL OR ${contactMessages.projectType} <> ${VIDEO_EDITOR_PARTNER_APPLICATION_TYPE})) AS "unreadEnquiryCount"`);
  const rows = result as unknown as Array<{ pendingOrderCount: number | string; unreadEnquiryCount: number | string }>;
  return {
    pendingOrderCount: Number(rows[0]?.pendingOrderCount ?? 0),
    unreadEnquiryCount: Number(rows[0]?.unreadEnquiryCount ?? 0),
  };
}

/** Projects that still need an editor assignment and have not yet been viewed by this admin. */
export async function getAdminPendingProjectCount(db: DatabaseClient, adminId?: string | null) {
  const validAdmin = typeof adminId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(adminId) ? adminId : null;
  try {
    const result = await db.execute(sql`SELECT count(*)::integer AS "pendingProjectCount"
      FROM workspace_projects p
      WHERE p.deleted_at IS NULL AND p.status <> 'delivered'
        AND NOT EXISTS (
          SELECT 1
          FROM project_review_members m
          JOIN users u ON u.id = m.user_id
          WHERE m.project_id = p.id
            AND u.active
            AND u.deleted_at IS NULL
            AND u.role = 'editor'
        )
        AND (
          ${validAdmin}::uuid IS NULL OR NOT EXISTS (
            SELECT 1
            FROM admin_workspace_event_reads r
            WHERE r.event_id = 'project-queue-seen:' || p.id::text
              AND r.read_by = ${validAdmin}::uuid
              AND r.is_read = true
          )
        )`);
    const rows = (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as Array<{ pendingProjectCount?: number | string }>;
    return Number(rows[0]?.pendingProjectCount ?? 0);
  } catch {
    return 0;
  }
}

/** Record per-admin database view receipts so seen project queue items clear the red sidebar badge. */
export async function markAdminProjectsViewed(db: DatabaseClient, adminId: string, projectIds: string[]) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(adminId)) return;
  const uniqueIds = [...new Set(projectIds.filter(id => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)))];
  if (!uniqueIds.length) return;
  try {
    await db.execute(sql`
      WITH viewer AS (SELECT id FROM admin_users WHERE id = ${adminId}::uuid AND active LIMIT 1)
      INSERT INTO admin_workspace_event_reads (event_id, is_read, read_at, updated_at, read_by)
      SELECT v.event_id, v.is_read, v.read_at, v.updated_at, a.id
      FROM viewer a
      CROSS JOIN (VALUES ${sql.join(uniqueIds.map(id => sql`(${`project-queue-seen:${id}`}, true, now(), now())`), sql`, `)}) AS v(event_id, is_read, read_at, updated_at)
      ON CONFLICT (event_id, read_by) DO UPDATE SET
        is_read = true,
        read_at = COALESCE(admin_workspace_event_reads.read_at, EXCLUDED.read_at),
        updated_at = EXCLUDED.updated_at
    `);
  } catch {
    // Ignore if workspace event read table is not migrated yet.
  }
}

/** Mark all active projects in the queue as viewed by this admin so no sidebar dot remains. */
export async function markAllAdminProjectsViewed(db: DatabaseClient, adminId: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(adminId)) return;
  try {
    await db.execute(sql`
      WITH viewer AS (SELECT id FROM admin_users WHERE id = ${adminId}::uuid AND active LIMIT 1)
      INSERT INTO admin_workspace_event_reads (event_id, is_read, read_at, updated_at, read_by)
      SELECT 'project-queue-seen:' || p.id::text, true, now(), now(), a.id
      FROM viewer a
      CROSS JOIN workspace_projects p
      WHERE p.status <> 'delivered'
        AND p.deleted_at IS NULL
      ON CONFLICT (event_id, read_by) DO UPDATE SET
        is_read = true,
        read_at = COALESCE(admin_workspace_event_reads.read_at, EXCLUDED.read_at),
        updated_at = EXCLUDED.updated_at
    `);
  } catch {
    // Ignore if workspace event read table or projects table is unavailable.
  }
}
