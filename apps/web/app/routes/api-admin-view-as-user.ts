import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { users } from "@edicut/db/schema";
import { findUserById } from "@edicut/db/repositories/users";
import { getDbFromContext } from "../lib/db.server";
import {
  commitSession,
  destroyAdminSession,
  getAdminSession,
  getSession,
  getSessionCredentialVersion,
  requireAdminUser,
} from "../lib/session.server";
import { isSameSiteMutation, readMutationForm } from "../lib/mutation-request.server";
import { consumeUsageLimit } from "../lib/usage-protection.server";
import { isWorkspaceRecordId } from "../lib/workspace";

const JSON_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "same-origin",
};

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context);
  const limit = await consumeUsageLimit({
    request,
    context,
    bindingName: "USER_ACTION_LIMITER",
    key: `admin-view-as-search:${admin.id}`,
    localLimit: 60,
    localPeriodSeconds: 60,
  });
  if (limit !== "allowed") {
    return Response.json(
      { error: "Too many search requests. Please wait a moment." },
      { status: 429, headers: JSON_HEADERS },
    );
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const pattern = q ? `%${escapeLikePattern(q)}%` : null;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      profileImageUrl: users.profileImageUrl,
    })
    .from(users)
    .where(
      and(
        eq(users.active, true),
        isNull(users.deletedAt),
        pattern ? or(ilike(users.name, pattern), ilike(users.email, pattern)) : undefined,
      ),
    )
    .orderBy(asc(users.name), asc(users.email))
    .limit(20);

  return Response.json({ users: rows }, { headers: JSON_HEADERS });
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (!isSameSiteMutation(request)) {
    return Response.json(
      { error: "Submit this request from the EdiCut admin panel." },
      { status: 403, headers: JSON_HEADERS },
    );
  }

  const db = getDbFromContext(context);
  const admin = await requireAdminUser(request, db, context);
  const limit = await consumeUsageLimit({
    request,
    context,
    bindingName: "AUTH_REQUEST_LIMITER",
    key: `admin-view-as:${admin.id}`,
    localLimit: 10,
    localPeriodSeconds: 60,
  });
  if (limit !== "allowed") {
    return Response.json(
      { error: "Too many session switch attempts. Please wait a minute." },
      { status: 429, headers: JSON_HEADERS },
    );
  }

  const form = await readMutationForm(request, 8 * 1024);
  if (!form) {
    return Response.json(
      { error: "Invalid request." },
      { status: 400, headers: JSON_HEADERS },
    );
  }

  const userId = String(form.get("userId") ?? "").trim();
  if (!isWorkspaceRecordId(userId)) {
    return Response.json(
      { error: "Select a valid user account." },
      { status: 400, headers: JSON_HEADERS },
    );
  }

  const targetUser = await findUserById(db, userId);
  if (!targetUser || !targetUser.active || targetUser.deletedAt) {
    return Response.json(
      { error: "User account not found or inactive." },
      { status: 404, headers: JSON_HEADERS },
    );
  }

  console.info("[admin-view-as-user]", {
    adminId: admin.id,
    adminEmail: admin.email,
    targetUserId: targetUser.id,
    targetEmail: targetUser.email,
    targetRole: targetUser.role,
  });

  const userSession = await getSession(null, context);
  userSession.set("userId", targetUser.id);
  userSession.set(
    "authCredentialVersion",
    await getSessionCredentialVersion(targetUser, context, "user"),
  );
  userSession.unset("supabaseAccessToken");
  userSession.unset("supabaseRefreshToken");
  userSession.unset("adminUserId");
  userSession.unset("adminAccessVerified");
  userSession.unset("adminCredentialVersion");

  const adminSession = await getAdminSession(request.headers.get("Cookie"), context);

  const headers = new Headers(JSON_HEADERS);
  headers.append("Set-Cookie", await commitSession(userSession, { maxAge: undefined }, context));
  headers.append("Set-Cookie", await destroyAdminSession(adminSession, context));

  return redirect("/dashboard", { headers });
}
