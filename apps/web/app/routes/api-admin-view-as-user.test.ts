import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionFunctionArgs } from "react-router";

const mocks = vi.hoisted(() => ({
  requireAdminUser: vi.fn(),
  findUserById: vi.fn(),
  adminUsersFindFirst: vi.fn(async () => null),
  getDbFromContext: vi.fn(),
  consumeUsageLimit: vi.fn(async () => "allowed"),
  getSession: vi.fn(),
  commitSession: vi.fn(async () => "_edicut_session=user-cookie; HttpOnly"),
  getAdminSession: vi.fn(),
  destroyAdminSession: vi.fn(async () => "_edicut_admin=; Max-Age=0"),
  getSessionCredentialVersion: vi.fn(async () => "cred-v1"),
}));

vi.mock("@edicut/db/repositories/users", () => ({
  findUserById: mocks.findUserById,
}));
vi.mock("../lib/db.server", () => ({
  getDbFromContext: mocks.getDbFromContext,
}));
vi.mock("../lib/usage-protection.server", () => ({
  consumeUsageLimit: mocks.consumeUsageLimit,
}));
vi.mock("../lib/session.server", () => ({
  requireAdminUser: mocks.requireAdminUser,
  getSession: mocks.getSession,
  commitSession: mocks.commitSession,
  getAdminSession: mocks.getAdminSession,
  destroyAdminSession: mocks.destroyAdminSession,
  getSessionCredentialVersion: mocks.getSessionCredentialVersion,
}));

import { action } from "./api-admin-view-as-user";

function makePostRequest(userId: string, sameSite = true) {
  const body = new URLSearchParams();
  if (userId) body.set("userId", userId);
  return new Request("https://edicut.com/api/admin/view-as-user", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: sameSite ? "https://edicut.com" : "https://evil.example",
      "Sec-Fetch-Site": sameSite ? "same-origin" : "cross-site",
    },
    body: body.toString(),
  });
}

describe("api-admin-view-as-user action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminUsersFindFirst.mockResolvedValue(null);
    mocks.getDbFromContext.mockReturnValue({
      query: { adminUsers: { findFirst: mocks.adminUsersFindFirst } },
    });
    mocks.requireAdminUser.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      email: "admin@edicut.com",
      role: "admin",
      active: true,
    });
    mocks.consumeUsageLimit.mockResolvedValue("allowed");
  });

  it("rejects POST requests missing an Origin header with 403", async () => {
    const body = new URLSearchParams({ userId: "22222222-2222-4222-8222-222222222222" });
    const req = new Request("https://edicut.com/api/admin/view-as-user", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const res = await action({ request: req, params: {}, context: {} as never } as ActionFunctionArgs);
    expect(res.status).toBe(403);
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();
  });

  it("rejects impersonating an admin role, self email, or admin_users email with 403", async () => {
    mocks.findUserById.mockResolvedValueOnce({
      id: "22222222-2222-4222-8222-222222222222",
      email: "other-admin@edicut.com",
      role: "admin",
      active: true,
      deletedAt: null,
    });
    const resRole = await action({
      request: makePostRequest("22222222-2222-4222-8222-222222222222", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(resRole.status).toBe(403);

    mocks.findUserById.mockResolvedValueOnce({
      id: "33333333-3333-4333-8333-333333333333",
      email: "admin@edicut.com",
      role: "customer",
      active: true,
      deletedAt: null,
    });
    const resSelf = await action({
      request: makePostRequest("33333333-3333-4333-8333-333333333333", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(resSelf.status).toBe(403);

    mocks.findUserById.mockResolvedValueOnce({
      id: "44444444-4444-4444-8444-444444444444",
      email: "boss@edicut.com",
      role: "customer",
      active: true,
      deletedAt: null,
    });
    mocks.adminUsersFindFirst.mockResolvedValueOnce({ id: "admin-row-1" });
    const resLinkedAdmin = await action({
      request: makePostRequest("44444444-4444-4444-8444-444444444444", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(resLinkedAdmin.status).toBe(403);
  });

  it("rejects cross-site POST requests with 403", async () => {
    const res = await action({
      request: makePostRequest("22222222-2222-4222-8222-222222222222", false),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(res.status).toBe(403);
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();
  });

  it("rejects invalid userId values with 400", async () => {
    const res = await action({
      request: makePostRequest("not-a-uuid", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(res.status).toBe(400);
  });

  it("rejects inactive or deleted target users with 404", async () => {
    mocks.findUserById.mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      email: "inactive@example.com",
      active: false,
      deletedAt: null,
    });
    const res = await action({
      request: makePostRequest("22222222-2222-4222-8222-222222222222", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);
    expect(res.status).toBe(404);
  });

  it("issues a fresh user session, destroys the admin session, and redirects to /dashboard", async () => {
    const store = new Map<string, unknown>();
    const userSession = {
      set: vi.fn((k: string, v: unknown) => store.set(k, v)),
      unset: vi.fn((k: string) => store.delete(k)),
      get: (k: string) => store.get(k),
    };
    const adminSession = { id: "admin-sess" };
    mocks.getSession.mockResolvedValue(userSession);
    mocks.getAdminSession.mockResolvedValue(adminSession);
    mocks.findUserById.mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Md. Mahatab Hossain",
      email: "mahatabh1@gmail.com",
      role: "customer",
      active: true,
      deletedAt: null,
    });

    const res = await action({
      request: makePostRequest("22222222-2222-4222-8222-222222222222", true),
      params: {},
      context: {} as never,
    } as ActionFunctionArgs);

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/dashboard");
    expect(userSession.set).toHaveBeenCalledWith("userId", "22222222-2222-4222-8222-222222222222");
    expect(userSession.set).toHaveBeenCalledWith("authExpiresAt", expect.any(Number));
    expect(userSession.set).toHaveBeenCalledWith("authCredentialVersion", "cred-v1");
    expect(mocks.commitSession).toHaveBeenCalledWith(userSession, { maxAge: 3600 }, {});
    expect(userSession.unset).toHaveBeenCalledWith("adminUserId");
    expect(userSession.unset).toHaveBeenCalledWith("adminAccessVerified");
    expect(mocks.destroyAdminSession).toHaveBeenCalledWith(adminSession, {});
    const cookies = res.headers.getSetCookie?.() ?? [res.headers.get("Set-Cookie") ?? ""];
    expect(cookies.join(";")).toContain("_edicut_session=user-cookie");
    expect(cookies.join(";")).toContain("_edicut_admin=;");
  });
});
