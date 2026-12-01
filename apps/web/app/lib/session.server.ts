import { createCookie, createCookieSessionStorage, redirect } from "react-router";
import { findAdminUserById } from "@edicut/db/repositories/admin-users";
import { findAdminUserByEmail } from "@edicut/db/repositories/admin-users";
import type { DatabaseClient } from "@edicut/db/client";
import { findUserById } from "@edicut/db/repositories/users";
import { getDbFromContext } from "./db.server";
import { retryDatabaseRead } from "./database-errors";
import { ADMIN_ACCESS_PATH, ADMIN_BASE_PATH } from "./admin-paths";
import { safeAdminRedirect } from "./safe-redirect";
import {
  getSupabaseUserByAccessToken,
  refreshSupabaseSession,
  revokeSupabaseSession,
} from "../integrations/supabase/client.server";
import { adminUsers, users } from "@edicut/db/schema";
import { and, eq } from "drizzle-orm";

export type SessionContext = {
  cf?: { env?: Record<string, string | undefined> };
  cloudflare?: { env?: Record<string, string | undefined> };
};

const LOCAL_SESSION_SECRET = "local-dev-session-secret-change-in-production";
const USER_SESSION_SECONDS = 12 * 60 * 60;
const REMEMBERED_SESSION_SECONDS = 7 * 24 * 60 * 60;
const ADMIN_SESSION_SECONDS = 2 * 60 * 60;
const AUTH_CSRF_TOKEN_SECONDS = 2 * 60 * 60;
const REFRESH_SESSION_RESULT_CACHE_MS = 15_000;
const MAX_CACHED_REFRESH_SESSIONS = 100;
const userStorageCache = new Map<string, ReturnType<typeof createCookieSessionStorage>>();
const adminStorageCache = new Map<string, ReturnType<typeof createCookieSessionStorage>>();
const authCsrfCookieCache = new Map<string, ReturnType<typeof createCookie>>();
type RefreshedSupabaseSession = Awaited<ReturnType<typeof refreshSupabaseSession>>;
type RefreshSessionEntry = { promise: Promise<RefreshedSupabaseSession>; cacheUntil: number | null };
const refreshSessionCache = new Map<string, RefreshSessionEntry>();

function readSessionSecret(context?: SessionContext) {
  const secret =
    context?.cf?.env?.SESSION_SECRET ??
    context?.cloudflare?.env?.SESSION_SECRET ??
    globalThis.process?.env?.SESSION_SECRET;

  if (secret && (!isSecureCookie(context) || secret !== LOCAL_SESSION_SECRET)) {
    return secret;
  }

  if (isSecureCookie(context)) {
    throw new Error("SESSION_SECRET is required in production.");
  }

  return LOCAL_SESSION_SECRET;
}

function isSecureCookie(context?: SessionContext) {
  const env = context?.cloudflare?.env ?? context?.cf?.env;
  // Workers do not promise a NODE_ENV value. A deployed runtime must fail closed.
  return globalThis.process?.env?.NODE_ENV === "production" || env?.NODE_ENV === "production"
    || Boolean(env && (env.NODE_ENV !== "development" || env.APP_URL?.startsWith("https://")));
}

export function getGoogleOAuthCookie(context?: SessionContext) {
  const secure = isSecureCookie(context);
  return createCookie(secure ? "__Host-edicut_google_oauth" : "_edicut_google_oauth", {
    httpOnly: true,
    maxAge: 600,
    path: secure ? "/" : "/api/auth/callback/google",
    sameSite: "lax",
    secure,
    secrets: [`${readSessionSecret(context)}:google-oauth`],
  });
}

function getUserSessionStorage(context?: SessionContext) {
  const secret = readSessionSecret(context);
  const cacheKey = `${secret}:${isSecureCookie(context)}`;
  const cached = userStorageCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const storage = createCookieSessionStorage({
    cookie: {
      name: "_session",
      sameSite: "lax",
      path: "/",
      httpOnly: true,
      secrets: [secret],
      secure: isSecureCookie(context),
    },
  });

  userStorageCache.set(cacheKey, storage);

  return storage;
}

function getAdminSessionStorage(context?: SessionContext) {
  const secret = `${readSessionSecret(context)}:admin`;
  const cacheKey = `${secret}:${isSecureCookie(context)}`;
  const cached = adminStorageCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const storage = createCookieSessionStorage({
    cookie: {
      name: "_edicut_admin",
      sameSite: "strict",
      path: "/",
      httpOnly: true,
      secrets: [secret],
      secure: isSecureCookie(context),
    },
  });

  adminStorageCache.set(cacheKey, storage);

  return storage;
}

type AppSession = any;

type CredentialIdentity = { id: string; email?: string | null; passwordHash?: string | null; sessionVersion?: string };
type SessionKind = "user" | "admin";

async function credentialKey(context?: SessionContext) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(readSessionSecret(context)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signOutCsrfData(cookieHeader: string | null, context?: SessionContext) {
  const [user, admin]: [AppSession, AppSession] = await Promise.all([
    getUserSessionStorage(context).getSession(cookieHeader),
    getAdminSessionStorage(context).getSession(cookieHeader),
  ]);
  const kind = user.has("userId") ? "user" : "admin";
  const session = kind === "user" ? user : admin;
  const id = session.get(kind === "user" ? "userId" : "adminUserId");
  if (typeof id !== "string" || !id) return null;
  // Provider token rotation and profile display updates do not change the login.
  return new TextEncoder().encode(JSON.stringify(["edicut-signout-v2", kind, id, session.get("authExpiresAt"), session.get("authCredentialVersion")]));
}

/** Bind the sign-out form token to the signed browser sessions without exposing cookie contents. */
export async function createSignOutCsrfToken(cookieHeader: string | null, context?: SessionContext) {
  const data = await signOutCsrfData(cookieHeader, context);
  if (!data) return null;
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await credentialKey(context), data));
  return btoa(String.fromCharCode(...signature)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function verifySignOutCsrfToken(token: unknown, cookieHeader: string | null, context?: SessionContext) {
  const data = await signOutCsrfData(cookieHeader, context);
  if (!data || typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  try {
    const signature = Uint8Array.from(atob(token.replaceAll("-", "+").replaceAll("_", "/") + "="), character => character.charCodeAt(0));
    return await crypto.subtle.verify("HMAC", await credentialKey(context), signature, data);
  } catch {
    return false;
  }
}

function credentialData(identity: CredentialIdentity, kind: SessionKind) {
  return new TextEncoder().encode(JSON.stringify([kind, identity.id, identity.email?.trim().toLowerCase(), identity.passwordHash ?? null, identity.sessionVersion ?? null]));
}
export async function getSessionCredentialVersion(identity: CredentialIdentity, context?: SessionContext, kind: SessionKind = "user") {
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await credentialKey(context), credentialData(identity, kind)));
  return btoa(String.fromCharCode(...signature)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export async function hasCurrentSessionCredentials(version: unknown, identity: CredentialIdentity, context?: SessionContext, kind: SessionKind = "user") {
  if (typeof version !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(version)) return false;
  const signature = Uint8Array.from(atob(version.replaceAll("-", "+").replaceAll("_", "/") + "="), character => character.charCodeAt(0));
  return crypto.subtle.verify("HMAC", await credentialKey(context), signature, credentialData(identity, kind));
}

function sessionHasExpired(session: AppSession, identityKey: string) {
  if (!session.has(identityKey)) return false;
  const expiresAt = session.get("authExpiresAt");
  return !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now();
}

/** Reuse one rotated provider session across parallel loaders sharing an old cookie. */
function refreshSupabaseSessionOnce(context: SessionContext | undefined, refreshToken: string) {
  const now = Date.now();
  for (const [token, entry] of refreshSessionCache) {
    if (entry.cacheUntil !== null && entry.cacheUntil <= now) refreshSessionCache.delete(token);
  }

  const cached = refreshSessionCache.get(refreshToken);
  if (cached) return cached.promise;

  const entry: RefreshSessionEntry = { promise: Promise.resolve(null), cacheUntil: null };
  const promise = refreshSupabaseSession(context, refreshToken).then(
    refreshed => {
      if (!refreshed) {
        refreshSessionCache.delete(refreshToken);
        return null;
      }

      entry.cacheUntil = Date.now() + REFRESH_SESSION_RESULT_CACHE_MS;
      if (refreshSessionCache.size > MAX_CACHED_REFRESH_SESSIONS) {
        for (const [token, cachedEntry] of refreshSessionCache) {
          if (cachedEntry.cacheUntil !== null && token !== refreshToken) {
            refreshSessionCache.delete(token);
            break;
          }
        }
      }
      return refreshed;
    },
    error => {
      refreshSessionCache.delete(refreshToken);
      throw error;
    },
  );
  entry.promise = promise;
  refreshSessionCache.set(refreshToken, entry);
  return promise;
}

function adminReauthenticationPath(redirectTo: string, error: "auth-required" | "session-expired") {
  const returnTo = safeAdminRedirect(redirectTo, ADMIN_BASE_PATH);
  const accessPath = `${ADMIN_ACCESS_PATH}?returnTo=${encodeURIComponent(returnTo)}`;
  const params = new URLSearchParams({ mode: "signin", redirectTo: accessPath, error });
  return `/signin?${params}`;
}

async function redirectAdminToMainSignIn(
  session: AppSession,
  context: SessionContext | undefined,
  redirectTo: string,
  error: "auth-required" | "session-expired",
): Promise<never> {
  throw redirect(adminReauthenticationPath(redirectTo, error), {
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": await destroyAdminSession(session, context),
    },
  });
}

async function prepareSession(session: AppSession, maximumSeconds: number, kind: SessionKind, context?: SessionContext) {
  const id = session.get(kind === "admin" ? "adminUserId" : "userId");
  if (typeof id !== "string" || !id) return;
  if (!session.has("authExpiresAt")) session.set("authExpiresAt", Date.now() + maximumSeconds * 1000);
  if (!session.has("authCredentialVersion")) {
    const db = getDbFromContext(context ?? {});
    const identity = kind === "admin" ? await findAdminUserById(db, id) : await findUserById(db, id);
    if (!identity) throw new Error("Cannot create a session for an unavailable account.");
    session.set("authCredentialVersion", await getSessionCredentialVersion(identity, context, kind));
  }
}

export async function getSession(cookieHeader: string | null, context?: SessionContext): Promise<AppSession> {
  const storage = getUserSessionStorage(context);
  const session = await storage.getSession(cookieHeader);
  // Old cookies without a signed deadline are invalidated instead of upgraded.
  return sessionHasExpired(session, "userId") ? storage.getSession() : session;
}

export async function commitSession(
  session: AppSession,
  options?: Parameters<ReturnType<typeof createCookieSessionStorage>["commitSession"]>[1],
  context?: SessionContext
) {
  const maximumSeconds = options?.maxAge === REMEMBERED_SESSION_SECONDS ? REMEMBERED_SESSION_SECONDS : USER_SESSION_SECONDS;
  await prepareSession(session, maximumSeconds, "user", context);
  if (!session.has("authExpiresAt")) return getUserSessionStorage(context).commitSession(session, options);
  const remaining = Math.max(0, Math.ceil((session.get("authExpiresAt") - Date.now()) / 1000));
  return getUserSessionStorage(context).commitSession(session, options?.maxAge === undefined ? options : { ...options, maxAge: Math.min(options.maxAge, remaining) });
}

export async function destroySession(
  session: AppSession,
  context?: SessionContext
) {
  return getUserSessionStorage(context).destroySession(session);
}

export async function getAdminSession(cookieHeader: string | null, context?: SessionContext): Promise<AppSession> {
  const storage = getAdminSessionStorage(context);
  const session = await storage.getSession(cookieHeader);
  return sessionHasExpired(session, "adminUserId") ? storage.getSession() : session;
}

export async function commitAdminSession(
  session: AppSession,
  options?: Parameters<ReturnType<typeof createCookieSessionStorage>["commitSession"]>[1],
  context?: SessionContext
) {
  await prepareSession(session, ADMIN_SESSION_SECONDS, "admin", context);
  if (!session.has("authExpiresAt")) return getAdminSessionStorage(context).commitSession(session, options);
  const remaining = Math.max(0, Math.ceil((session.get("authExpiresAt") - Date.now()) / 1000));
  return getAdminSessionStorage(context).commitSession(session, { ...options, maxAge: Math.min(options?.maxAge ?? ADMIN_SESSION_SECONDS, remaining) });
}

export async function destroyAdminSession(
  session: AppSession,
  context?: SessionContext
) {
  return getAdminSessionStorage(context).destroySession(session);
}

function getAuthCsrfCookie(context?: SessionContext) {
  const secret = readSessionSecret(context);
  const secure = isSecureCookie(context);
  const cacheKey = `${secret}:${secure}`;
  const cached = authCsrfCookieCache.get(cacheKey);
  if (cached) return cached;

  const cookie = createCookie("_edicut_auth_csrf", {
    httpOnly: true,
    maxAge: AUTH_CSRF_TOKEN_SECONDS,
    path: "/",
    sameSite: "strict",
    secrets: [secret],
    secure,
  });
  authCsrfCookieCache.set(cacheKey, cookie);
  return cookie;
}

function isAuthCsrfToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function createAuthCsrfToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function issueAuthCsrfToken(request: Request, context?: SessionContext) {
  const cookie = getAuthCsrfCookie(context);
  const existing = await cookie.parse(request.headers.get("Cookie"));
  if (isAuthCsrfToken(existing)) return { token: existing, setCookie: null };

  const token = createAuthCsrfToken();
  return { token, setCookie: await cookie.serialize(token) };
}

export async function verifyAuthCsrfToken(
  request: Request,
  submittedToken: unknown,
  context?: SessionContext,
) {
  if (request.method !== "POST" || request.headers.get("Sec-Fetch-Site") === "cross-site") return false;
  if (!isAuthCsrfToken(submittedToken)) return false;

  const cookie = getAuthCsrfCookie(context);
  const storedToken = await cookie.parse(request.headers.get("Cookie"));
  if (!isAuthCsrfToken(storedToken) || storedToken.length !== submittedToken.length) return false;

  let difference = 0;
  for (let index = 0; index < storedToken.length; index += 1) {
    difference |= storedToken.charCodeAt(index) ^ submittedToken.charCodeAt(index);
  }
  return difference === 0;
}

/** End provider sessions and revoke all application cookies for these identities. */
export async function revokeAuthenticatedSessions(session: AppSession, adminSession: AppSession, context?: SessionContext) {
  const db = session.has("userId") || adminSession.has("adminUserId") ? getDbFromContext(context ?? {}) : null;
  const revoke = async (current: AppSession, kind: SessionKind) => {
    const id = current.get(kind === "admin" ? "adminUserId" : "userId");
    if (!db || typeof id !== "string" || !id) return;
    const identity = kind === "admin" ? await findAdminUserById(db, id) : await findUserById(db, id);
    if (!identity || !await hasCurrentSessionCredentials(current.get("authCredentialVersion"), identity, context, kind)) return;
    if (!identity.sessionVersion) throw new Error("Session revocation migration is required.");
    await revokeSupabaseSession(context, current.get("supabaseAccessToken"), current.get("supabaseRefreshToken"));
    const table = kind === "admin" ? adminUsers : users;
    // A replay of an already-revoked cookie cannot invalidate a newer login.
    await db.update(table).set({ sessionVersion: crypto.randomUUID() })
      .where(and(eq(table.id, id), eq(table.sessionVersion, identity.sessionVersion)));
  };
  await Promise.all([revoke(session, "user"), revoke(adminSession, "admin")]);
}

export async function requireUserProfile(
  request: Request,
  context?: SessionContext,
  returnTo: string | URL = new URL(request.url).pathname
) {
  const session = await getSession(request.headers.get("Cookie"), context);
  const userId = session.get("userId");
  // Page routes can pass React Router's normalized URL to retry the page after a refresh.
  const redirectTo = typeof returnTo === "string" ? returnTo : `${returnTo.pathname}${returnTo.search}`;

  const accessToken = session.get("supabaseAccessToken");
  if (typeof accessToken === "string" && accessToken.length > 0) {
    const user = await getSupabaseUserByAccessToken(context, accessToken);
    if (!user) {
      const refreshToken = session.get("supabaseRefreshToken");
      if (typeof refreshToken === "string" && refreshToken.length > 0) {
        const refreshed = await refreshSupabaseSessionOnce(context, refreshToken);
        if (refreshed) {
          session.set("userId", typeof userId === "string" ? userId : refreshed.user.id);
          session.set("supabaseAccessToken", refreshed.session.access_token);
          session.set("supabaseRefreshToken", refreshed.session.refresh_token);
          throw redirect(typeof returnTo === "string" ? request.url : returnTo.href, {
            status: request.method === "GET" ? 302 : 307,
            headers: {
              "Set-Cookie": await commitSession(session, undefined, context),
            },
          });
        }
      }

      const searchParams = new URLSearchParams([["redirectTo", redirectTo]]);
      throw redirect(`/signin?${searchParams}`, {
        headers: { "Set-Cookie": await destroySession(session, context) },
      });
    }
    const profileId = typeof userId === "string" ? userId : user.id;
    const db = getDbFromContext(context ?? {});
    const profile = await retryDatabaseRead(() => findUserById(db, profileId));
    if (!profile?.active || profile.deletedAt || !await hasCurrentSessionCredentials(session.get("authCredentialVersion"), profile, context)) {
      const searchParams = new URLSearchParams([["redirectTo", redirectTo]]);
      throw redirect(`/signin?${searchParams}`, {
        headers: { "Set-Cookie": await destroySession(session, context) },
      });
    }

    if (typeof userId === "string" && userId !== user.id) {
      if (!user.email_confirmed_at || !user.email || profile.email.toLowerCase() !== user.email.trim().toLowerCase()) {
        throw redirect("/signin", {
          headers: { "Set-Cookie": await destroySession(session, context) },
        });
      }
    }
    return profile;
  }

  if (!userId || typeof userId !== "string") {
    const searchParams = new URLSearchParams([["redirectTo", redirectTo]]);
    throw redirect(`/signin?${searchParams}`);
  }
  const db = getDbFromContext(context ?? {});
  const profile = await retryDatabaseRead(() => findUserById(db, userId));
  if (!profile?.active || profile.deletedAt || !await hasCurrentSessionCredentials(session.get("authCredentialVersion"), profile, context)) {
    const searchParams = new URLSearchParams([["redirectTo", redirectTo]]);
    throw redirect(`/signin?${searchParams}`, {
      headers: { "Set-Cookie": await destroySession(session, context) },
    });
  }
  return profile;
}

export async function requireUserId(request: Request, context?: SessionContext, returnTo?: string | URL) {
  return (await requireUserProfile(request, context, returnTo)).id;
}

export async function createUserSession({
  request,
  context,
  userId,
  remember,
  redirectTo,
  accessToken,
  refreshToken,
  adminUserId,
  adminAccessVerified,
}: {
  request: Request;
  context?: SessionContext;
  userId: string;
  remember: boolean;
  redirectTo: string;
  accessToken?: string;
  refreshToken?: string;
  adminUserId?: string;
  adminAccessVerified?: boolean;
}) {
  const session = await getSession(null, context);
  session.set("userId", userId);
  session.unset("supabaseAccessToken");
  session.unset("supabaseRefreshToken");
  if (accessToken) session.set("supabaseAccessToken", accessToken);
  if (refreshToken) session.set("supabaseRefreshToken", refreshToken);
  if (adminUserId && adminAccessVerified) {
    const admin = await findAdminUserById(getDbFromContext(context ?? {}), adminUserId);
    if (admin?.active && isAdminRole(admin.role)) {
      session.set("adminUserId", adminUserId);
      session.set("adminAccessVerified", true);
      session.set("adminCredentialVersion", await getSessionCredentialVersion(admin, context, "admin"));
    }
  } else {
    session.unset("adminUserId");
    session.unset("adminAccessVerified");
  }
  return redirect(redirectTo, {
    headers: {
      "Set-Cookie": await commitSession(session, {
        maxAge: remember
          ? 60 * 60 * 24 * 7 // 7 days
          : undefined, // session cookie
      }, context),
    },
  });
}

export function isAdminRole(role: string) {
  return role === "admin";
}

export async function requireAdminUser(
  request: Request,
  db: DatabaseClient,
  context?: SessionContext,
  redirectTo: string = `${new URL(request.url).pathname}${new URL(request.url).search}`
) {
  const session = await getAdminSession(request.headers.get("Cookie"), context);
  const adminUserId = session.get("adminUserId");

  const accessToken = session.get("supabaseAccessToken");
  if (typeof accessToken === "string" && accessToken.length > 0) {
    const authUser = await getSupabaseUserByAccessToken(context, accessToken);
    if (!authUser?.email || !authUser.email_confirmed_at) {
      const refreshToken = session.get("supabaseRefreshToken");
      if (typeof refreshToken === "string" && refreshToken.length > 0) {
        const refreshed = await refreshSupabaseSessionOnce(context, refreshToken);
        if (refreshed?.user.email && refreshed.user.email_confirmed_at) {
          session.set("supabaseAccessToken", refreshed.session.access_token);
          session.set("supabaseRefreshToken", refreshed.session.refresh_token);
          throw redirect(request.url, {
            status: request.method === "GET" ? 302 : 307,
            headers: {
              "Set-Cookie": await commitAdminSession(session, undefined, context),
            },
          });
        }
      }

      return redirectAdminToMainSignIn(session, context, redirectTo, "session-expired");
    }

    const supabaseAdmin = await findAdminUserByEmail(db, authUser.email);
    if (supabaseAdmin?.active && isAdminRole(supabaseAdmin.role) && await hasCurrentSessionCredentials(session.get("authCredentialVersion"), supabaseAdmin, context, "admin")) {
      return supabaseAdmin;
    }

    return redirectAdminToMainSignIn(session, context, redirectTo, "session-expired");
  }

  if (!adminUserId || typeof adminUserId !== "string") {
    // The main workspace login can outlive the dedicated admin cookie. Restore
    // only the same explicitly verified admin grant, checking both accounts fresh.
    const workspaceSession = await getSession(request.headers.get("Cookie"), context);
    const verifiedAdminId = workspaceSession.get("adminUserId");
    if (workspaceSession.get("adminAccessVerified") === true && typeof verifiedAdminId === "string" && verifiedAdminId) {
      const profile = await requireUserProfile(request, context);
      const admin = await retryDatabaseRead(() => findAdminUserById(db, verifiedAdminId));
      if (admin?.active && isAdminRole(admin.role)
        && profile.email.trim().toLowerCase() === admin.email.trim().toLowerCase()
        && await hasCurrentSessionCredentials(workspaceSession.get("adminCredentialVersion"), admin, context, "admin")) {
        const restored = await getAdminSession(null, context);
        restored.set("adminUserId", admin.id);
        throw redirect(request.url, {
          status: request.method === "GET" ? 302 : 307,
          headers: { "Cache-Control": "no-store", "Set-Cookie": await commitAdminSession(restored, undefined, context) },
        });
      }
    }
    return redirectAdminToMainSignIn(session, context, redirectTo, "auth-required");
  }

  const user = await findAdminUserById(db, adminUserId);

  if (!user || !user.active || !isAdminRole(user.role) || !await hasCurrentSessionCredentials(session.get("authCredentialVersion"), user, context, "admin")) {
    return redirectAdminToMainSignIn(session, context, redirectTo, "session-expired");
  }

  return user;
}

export async function createAdminSession({
  request,
  context,
  userId,
  redirectTo,
  accessToken,
  refreshToken,
}: {
  request: Request;
  context?: SessionContext;
  userId: string;
  redirectTo: string;
  accessToken?: string;
  refreshToken?: string;
}) {
  const session = await getAdminSession(null, context);
  session.set("adminUserId", userId);
  session.unset("supabaseAccessToken");
  session.unset("supabaseRefreshToken");
  if (accessToken) session.set("supabaseAccessToken", accessToken);
  if (refreshToken) session.set("supabaseRefreshToken", refreshToken);

  return redirect(redirectTo, {
    headers: {
      "Set-Cookie": await commitAdminSession(session, {
        maxAge: 60 * 60 * 2,
      }, context),
    },
  });
}
