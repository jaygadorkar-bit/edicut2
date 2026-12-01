import { describe, expect, it, vi } from "vitest";
import { resolveSafeGoogleNavigationUrl, startSameTabGoogleSignIn } from "./google-auth.client";

function createGoogleForm(action = "/auth/google", fields: Record<string, string> = { mode: "user", returnTo: "/dashboard" }) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    formData.append(name, value);
  }
  const form = {
    action,
    getAttribute: (name: string) => (name === "action" ? action : null),
  } as unknown as HTMLFormElement;
  return { form, formData };
}

describe("same-tab Google sign-in helper", () => {
  it("allows only Google's OAuth authorization endpoint or safe same-origin/loopback redirects", () => {
    expect(
      resolveSafeGoogleNavigationUrl(
        { authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&prompt=select_account" },
        "https://edicut.com/signin",
      ),
    ).toBe("https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&prompt=select_account");

    expect(
      resolveSafeGoogleNavigationUrl(
        { redirectUrl: "http://localhost:3002/signin?redirectTo=%2Fdashboard" },
        "http://127.0.0.1:3002/signin",
      ),
    ).toBe("http://localhost:3002/signin?redirectTo=%2Fdashboard");

    expect(
      resolveSafeGoogleNavigationUrl(
        { authorizationUrl: "https://evil.example/o/oauth2/v2/auth" },
        "https://edicut.com/signin",
      ),
    ).toBeNull();

    expect(
      resolveSafeGoogleNavigationUrl(
        { authorizationUrl: "https://accounts.google.com/ServiceLogin" },
        "https://edicut.com/signin",
      ),
    ).toBeNull();

    expect(
      resolveSafeGoogleNavigationUrl(
        { redirectUrl: "https://evil.example/signin" },
        "https://edicut.com/signin",
      ),
    ).toBeNull();
  });

  it("posts the form via same-origin fetch and navigates the current tab to Google's account chooser", async () => {
    const authorizationUrl = "https://accounts.google.com/o/oauth2/v2/auth?client_id=test&prompt=select_account&state=abc";
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ authorizationUrl }, { status: 200 }),
    );
    const navigate = vi.fn<(url: string) => void>();
    const { form, formData } = createGoogleForm();

    const result = await startSameTabGoogleSignIn(form, {
      fetchImpl,
      navigate,
      currentHref: "https://edicut.com/signin",
      formData,
    });

    expect(result).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      "/auth/google",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        redirect: "manual",
        headers: expect.objectContaining({
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        }),
        body: "mode=user&returnTo=%2Fdashboard",
      }),
    );
    expect(navigate).toHaveBeenCalledWith(authorizationUrl);
  });

  it("refreshes the login page on 403 CSRF expiry and surfaces errors on 429/503/network failure", async () => {
    const navigate = vi.fn<(url: string) => void>();
    const admin = createGoogleForm("/site/node-logmin/login/google");
    const csrfExpired = await startSameTabGoogleSignIn(admin.form, {
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(
        Response.json(
          { error: "Your sign-in request expired.", redirectUrl: "https://edicut.com/site/node-logmin/login?error=auth-request" },
          { status: 403 },
        ),
      ),
      navigate,
      currentHref: "https://edicut.com/site/node-logmin/login",
      formData: admin.formData,
    });
    expect(csrfExpired).toEqual({ ok: true });
    expect(navigate).toHaveBeenCalledWith("https://edicut.com/site/node-logmin/login?error=auth-request");

    const customer = createGoogleForm();
    const rateLimited = await startSameTabGoogleSignIn(customer.form, {
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(new Response("Too many requests", { status: 429 })),
      navigate,
      currentHref: "https://edicut.com/signin",
      formData: customer.formData,
    });
    expect(rateLimited).toEqual({ ok: false, error: "Too many sign-in attempts. Wait a minute and try again." });

    const networkFailed = await startSameTabGoogleSignIn(customer.form, {
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch")),
      navigate,
      currentHref: "https://edicut.com/signin",
      formData: customer.formData,
    });
    expect(networkFailed).toEqual({ ok: false, error: "Could not connect to start Google sign-in. Please try again." });
  });
});
