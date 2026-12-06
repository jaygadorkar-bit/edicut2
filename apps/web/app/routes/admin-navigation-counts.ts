import type { LoaderFunctionArgs } from "react-router";
import { getAdminNavigationCounts, getAdminPendingProjectCount } from "../lib/admin-navigation-counts.server";
import { countAvailableSoftwareUpdates } from "../lib/admin-software-versions";
import { getAdminSoftwareVersionSnapshot } from "../lib/admin-software-versions.server";
import { getAdminToolbarAccess } from "../lib/admin-toolbar-access.server";
import { getDbFromContext } from "../lib/db.server";
import { getAdminSession, getSession } from "../lib/session.server";

export async function loader({ request, context }: LoaderFunctionArgs) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const cookie = request.headers.get("Cookie");
  const [session, adminSession] = await Promise.all([getSession(cookie, context), getAdminSession(cookie, context)]);
  const userId = session.get("userId");
  const adminUserId = adminSession.get("adminUserId");
  if (!userId && !adminUserId) return Response.json({ error: "Permission denied" }, { status: 403, headers });
  const db = getDbFromContext(context);
  const access = await getAdminToolbarAccess(db, {
    userId,
    userCredentialVersion: session.get("authCredentialVersion"),
    userAccessToken: session.get("supabaseAccessToken"),
    adminUserId,
    adminCredentialVersion: adminSession.get("authCredentialVersion"),
    adminAccessToken: adminSession.get("supabaseAccessToken"),
    verifiedUserAdminId: session.get("adminAccessVerified") === true ? session.get("adminUserId") : undefined,
    verifiedUserAdminCredentialVersion: session.get("adminCredentialVersion"),
  }, context);
  if (access !== "verified") return Response.json({ error: "Permission denied" }, { status: 403, headers });
  const verifiedAdminId = typeof adminUserId === "string"
    ? adminUserId
    : (session.get("adminAccessVerified") === true && typeof session.get("adminUserId") === "string"
        ? String(session.get("adminUserId"))
        : null);
  const [counts, softwareVersions, pendingProjectCount] = await Promise.all([
    getAdminNavigationCounts(db),
    getAdminSoftwareVersionSnapshot(db),
    getAdminPendingProjectCount(db, verifiedAdminId),
  ]);
  return Response.json({
    ...counts,
    availableUpdateCount: countAvailableSoftwareUpdates(softwareVersions.versions),
    pendingProjectCount,
  }, { headers });
}
