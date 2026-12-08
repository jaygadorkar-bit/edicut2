import { sql, type SQL } from "drizzle-orm";
import type { ReviewActor } from "./project-review";

/** Current DB permissions are checked again in every read/write, beyond the session. Alias p is always workspace_projects. */
export function projectReviewAccessSql(
  actor: ReviewActor,
  mode: "read" | "upload" | "decide" | "assign" = "read",
  includeTrashed = false,
): SQL {
  const deletedGuard = includeTrashed && actor.admin ? sql`` : sql`p.deleted_at IS NULL AND `;
  if (actor.admin)
    return mode === "decide"
      ? sql`false`
      : sql`${deletedGuard}EXISTS (SELECT 1 FROM admin_users viewer WHERE viewer.id=${actor.id}::uuid AND viewer.active AND viewer.role='admin')`;
  const staff = ["editor", "project_manager"].includes(actor.role);
  const eligible =
    (mode === "upload" && !staff) ||
    (mode === "decide" && staff) ||
    (mode === "assign" && actor.role !== "project_manager")
      ? sql`false`
      : actor.role === "project_manager" && mode !== "upload"
        ? sql`EXISTS (SELECT 1 FROM client_project_managers assignment JOIN users assigned_manager ON assigned_manager.id=assignment.manager_id JOIN users assigned_client ON assigned_client.id=assignment.client_id WHERE assignment.client_id=p.owner_id AND assignment.manager_id=${actor.id}::uuid AND assigned_manager.active AND assigned_manager.deleted_at IS NULL AND assigned_manager.role='project_manager' AND assigned_client.active AND assigned_client.deleted_at IS NULL AND assigned_client.role IN ('user','customer'))`
        : staff
          ? sql`EXISTS (SELECT 1 FROM project_review_members membership WHERE membership.project_id=p.id AND membership.user_id=${actor.id}::uuid)`
          : sql`p.owner_id=${actor.id}::uuid`;
  return sql`${deletedGuard}${eligible} AND EXISTS (SELECT 1 FROM users viewer WHERE viewer.id=${actor.id}::uuid AND viewer.active AND viewer.deleted_at IS NULL AND viewer.role=${actor.role})`;
}
