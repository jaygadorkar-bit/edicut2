import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_BASE_PATH, ADMIN_LOGIN_PATH } from "./lib/admin-paths";

const mocks = vi.hoisted(() => ({
  db: {}, database: vi.fn(), access: vi.fn(), profile: vi.fn(), counts: vi.fn(), pendingProjects: vi.fn(async () => 0), settings: vi.fn(),
  userSession: vi.fn(), adminSession: vi.fn(),
  captureError: vi.fn(),
}));
vi.mock("./lib/db.server", () => ({ getDbFromContext: mocks.database }));
vi.mock("./lib/session.server", () => ({
  createSignOutCsrfToken: async () => "csrf-test-token",
  getSession: mocks.userSession,
  getAdminSession: mocks.adminSession,
}));
vi.mock("./lib/admin-toolbar-access.server", () => ({ getAdminToolbarAccess: mocks.access }));
vi.mock("./lib/admin-profile.server", () => ({ getAdminProfileImage: mocks.profile }));
vi.mock("./lib/admin-navigation-counts.server", () => ({ getAdminNavigationCounts: mocks.counts, getAdminPendingProjectCount: mocks.pendingProjects }));
vi.mock("./lib/site-settings.server", () => ({ getSiteSettingsSnapshot: mocks.settings }));
vi.mock("./integrations/supabase/client.server", () => ({ getSupabaseClient: () => null, getRecaptchaSiteKey: () => "" }));
vi.mock("./lib/application-error-log.server", () => ({ scheduleApplicationErrorCapture: mocks.captureError }));
import { headers as rootHeaders, links as rootLinks, loader, meta as rootMeta } from "./root";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const settings = {
  adminToolbarEnabled: true, searchCrawlingEnabled: true, maintenanceModeEnabled: false,
  promoBarSettings: { enabled: false, message: "" },
};
const load = (path = ADMIN_BASE_PATH, requestPath = path) => loader({
  request: new Request(`http://localhost:3002${requestPath}`),
  url: new URL(`http://localhost:3002${path}`),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.database.mockReturnValue(mocks.db);
  mocks.userSession.mockResolvedValue({ get: () => undefined });
  mocks.adminSession.mockResolvedValue({ get: (key: string) => key === "adminUserId" ? "admin-id" : undefined });
  mocks.access.mockResolvedValue("verified");
  mocks.profile.mockResolvedValue(null);
  mocks.counts.mockResolvedValue({ pendingOrderCount: 3, unreadEnquiryCount: 2 });
  mocks.settings.mockResolvedValue(settings);
});

describe("fresh root admin data", () => {
  it("keys client and administrator services to separate session identities", async () => {
    mocks.userSession.mockResolvedValue({ get: (key: string) => key === "userId" ? "client-id" : undefined });
    const result = await load();
    expect(result.data).toMatchObject({ workspaceUserIdentity: "client-id", workspaceAdminIdentity: "admin-id" });
    mocks.access.mockResolvedValue("none");
    const revoked = await load();
    expect(revoked.data.workspaceAdminIdentity).toBeNull();
    mocks.userSession.mockResolvedValue({ get: () => undefined });
    const signedOut = await load();
    expect(signedOut.data.workspaceUserIdentity).toBeNull();
  });

  it("starts profile, badge and settings reads together after fresh authorization", async () => {
    const access = deferred<string>(), profile = deferred<null>();
    const counts = deferred<{ pendingOrderCount: number; unreadEnquiryCount: number }>();
    const configuration = deferred<typeof settings>();
    mocks.access.mockReturnValue(access.promise);
    mocks.profile.mockReturnValue(profile.promise);
    mocks.counts.mockReturnValue(counts.promise);
    mocks.settings.mockReturnValue(configuration.promise);
    const result = load();
    await vi.waitFor(() => expect(mocks.access).toHaveBeenCalledOnce());
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.counts).not.toHaveBeenCalled();
    access.resolve("verified");
    await vi.waitFor(() => {
      expect(mocks.profile).toHaveBeenCalledOnce();
      expect(mocks.counts).toHaveBeenCalledOnce();
      expect(mocks.settings).toHaveBeenCalledOnce();
    });
    profile.resolve(null);
    counts.resolve({ pendingOrderCount: 8, unreadEnquiryCount: 5 });
    configuration.resolve(settings);
    expect((await result).data).toMatchObject({ isAdminSignedIn: true, pendingOrderCount: 8, unreadEnquiryCount: 5 });
    expect(mocks.database).toHaveBeenCalledOnce();
  });

  it("rechecks access and reads changed counts on each request", async () => {
    const first = await load();
    mocks.counts.mockResolvedValueOnce({ pendingOrderCount: 0, unreadEnquiryCount: 7 });
    const next = await load();
    expect(first.data.pendingOrderCount).toBe(3);
    expect(next.data).toMatchObject({ pendingOrderCount: 0, unreadEnquiryCount: 7 });
    expect(mocks.access).toHaveBeenCalledTimes(2);
    expect(mocks.settings).toHaveBeenCalledTimes(2);
    expect(next.init?.headers).toMatchObject({ "Cache-Control": "private, no-store" });
  });

  it("skips private reads after access is revoked", async () => {
    mocks.access.mockResolvedValue("none");
    const result = await load();
    expect(result.data).toMatchObject({ isAdminSignedIn: false, adminProfile: null, pendingOrderCount: 0, unreadEnquiryCount: 0 });
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.counts).not.toHaveBeenCalled();
    expect(mocks.settings).toHaveBeenCalledWith(mocks.db, undefined, {
      includeAdminToolbar: false,
      includePromoBar: false,
      includeErrorDiagnostics: false,
    });
  });

  it("skips badge reads on admin sign-in", async () => {
    await load(ADMIN_LOGIN_PATH);
    expect(mocks.counts).not.toHaveBeenCalled();
  });

  it.each(["/dashboard/messages", "/dashboard/messages.data"])(
    "loads the inbox shell without waiting for sidebar counts on %s",
    async (requestPath) => {
      mocks.counts.mockRejectedValue(new Error("Sidebar counts are unavailable"));
      const result = await load("/dashboard/messages", requestPath);
      expect(result.data).toMatchObject({ isAdminSignedIn: true, workspaceAdminIdentity: "admin-id" });
      expect(mocks.profile).toHaveBeenCalledOnce();
      expect(mocks.counts).not.toHaveBeenCalled();
    },
  );

  it("returns safe root loader diagnostics with a request reference on server failures", async () => {
    mocks.access.mockResolvedValue("none");
    mocks.settings.mockRejectedValue(Object.assign(new Error("private connection detail"), { code: "08006" }));
    const error = await loader({
      request: new Request("https://edicut.com/dashboard", { headers: { "cf-ray": "a577a90c4ec041fc-DAC" } }),
      url: new URL("https://edicut.com/dashboard"),
    }).catch((value) => value);

    expect(error).toMatchObject({ init: { status: 500 }, data: { diagnostics: {
      requestReference: "a577a90c4ec041fc-DAC",
      route: "root",
      stage: "root-loader",
      status: 500,
      errorType: "Error",
      databaseCode: "08006",
    } } });
    expect(mocks.captureError).toHaveBeenCalledOnce();
  });

  it("still redirects non-admin visitors during maintenance", async () => {
    mocks.access.mockResolvedValue("none");
    mocks.settings.mockResolvedValue({ ...settings, maintenanceModeEnabled: true });
    const result = await load("/portfolio").catch(response => response as Response);
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get("Location")).toBe("/maintenance?redirectTo=%2Fportfolio");
  });
});

it("returns live, private homepage session data for a client-side navigation", async () => {
  mocks.adminSession.mockResolvedValue({ get: () => undefined });
  const signedOut = await load("/", "/_.data?_routes=root");
  expect(signedOut.data.isSignedIn).toBe(false);
  expect(signedOut.init?.headers).toMatchObject({ "Cache-Control": "private, no-store" });
  mocks.userSession.mockResolvedValue({ get: (key: string) => key === "userId" ? "customer-id" : undefined });
  mocks.access.mockResolvedValue("none");
  const signedIn = await load("/", "/_.data?_routes=root");
  expect(signedIn.data.isSignedIn).toBe(true);
  expect(signedIn.init?.headers).toMatchObject({ "Cache-Control": "private, no-store" });
});

describe("root response headers", () => {
  it("keeps known public errors out of search results", () => {
    const headers = rootHeaders({
      parentHeaders: new Headers(),
      loaderHeaders: new Headers({ "X-Robots-Tag": "index, follow" }),
      actionHeaders: new Headers(),
      errorHeaders: new Headers(),
    });

    expect(new Headers(headers).get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
  });

  it("preserves normal indexability when no route error occurred", () => {
    const headers = rootHeaders({
      parentHeaders: new Headers(),
      loaderHeaders: new Headers({ "X-Robots-Tag": "index, follow" }),
      actionHeaders: new Headers(),
      errorHeaders: undefined,
    });

    expect(new Headers(headers).get("X-Robots-Tag")).toBe("index, follow");
  });
});

describe("root error metadata", () => {
  it("marks nested 404 routes noindex in the root metadata too", () => {
    const rootData: NonNullable<Parameters<typeof rootMeta>[0]["loaderData"]> = {
      appName: "EdiCut",
      appUrl: "https://edicut.com",
      nodeApiBaseUrl: "",
      isSignedIn: false,
      isAdminSignedIn: false,
      signOutCsrfToken: null,
      workspaceUserIdentity: null,
      workspaceAdminIdentity: null,
      adminProfile: null,
      adminToolbarAccess: "none",
      unreadEnquiryCount: 0,
      pendingOrderCount: 0,
      adminToolbarEnabled: false,
      searchCrawlingEnabled: true,
      maintenanceModeEnabled: false,
      promoBarSettings: { enabled: false, message: "" },
      recaptchaSiteKey: "",
      debugEnabled: false,
    };
    const meta = rootMeta({
      location: { pathname: "/pricing/not-a-package", search: "", hash: "", state: null, key: "test" },
      matches: [],
      error: new Response("Not found", { status: 404 }),
      params: {},
      loaderData: rootData,
    });

    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow, noarchive" });
  });
});

describe("root favicon metadata", () => {
  it("advertises valid ICO and SVG icons at site-root URLs", () => {
    expect(rootLinks()).toEqual(expect.arrayContaining([
      expect.objectContaining({ rel: "icon", href: "/favicon.ico?v=d8469f69", type: "image/x-icon" }),
      expect.objectContaining({ rel: "icon", href: "/favicon.svg?v=31b9f7e0", type: "image/svg+xml" }),
    ]));
  });
});
