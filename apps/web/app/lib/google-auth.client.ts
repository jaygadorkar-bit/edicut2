export type GoogleAuthStartPayload = {
  authorizationUrl?: unknown;
  redirectUrl?: unknown;
  error?: unknown;
};

function isLoopbackHost(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

function resolveSafeRedirectUrl(value: unknown, currentHref: string): string | null {
  if (typeof value !== "string") return null;
  try {
    const current = new URL(currentHref);
    const target = new URL(value, current.origin);
    const sameOrigin = target.origin === current.origin;
    const sameLoopback =
      target.protocol === current.protocol &&
      target.port === current.port &&
      isLoopbackHost(target.hostname) &&
      isLoopbackHost(current.hostname);
    return sameOrigin || sameLoopback ? target.href : null;
  } catch {
    return null;
  }
}

export function resolveSafeGoogleNavigationUrl(
  payload: GoogleAuthStartPayload | null | undefined,
  currentHref: string,
): string | null {
  if (typeof payload?.authorizationUrl === "string") {
    try {
      const target = new URL(payload.authorizationUrl);
      if (target.origin === "https://accounts.google.com" && target.pathname === "/o/oauth2/v2/auth") {
        return target.href;
      }
    } catch {
      return null;
    }
  }

  return resolveSafeRedirectUrl(payload?.redirectUrl, currentHref);
}

/**
 * Initiates Google OAuth via a same-origin POST fetch and navigates the
 * existing tab directly with window.location.assign() instead of relying on
 * a cross-origin form POST -> 303 redirect chain.
 */
export async function startSameTabGoogleSignIn(
  form: HTMLFormElement,
  options?: {
    fetchImpl?: typeof fetch;
    navigate?: (url: string) => void;
    currentHref?: string;
    formData?: FormData;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const navigate = options?.navigate ?? ((url: string) => window.location.assign(url));
  const currentHref = options?.currentHref ?? window.location.href;
  const action = form.getAttribute("action") || form.action;
  const body = new URLSearchParams();
  for (const [key, value] of (options?.formData ?? new FormData(form)).entries()) {
    if (typeof value === "string") body.append(key, value);
  }

  let response: Response;
  try {
    response = await fetchImpl(action, {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      body: body.toString(),
    });
  } catch {
    return { ok: false, error: "Could not connect to start Google sign-in. Please try again." };
  }

  let payload: GoogleAuthStartPayload | null = null;
  try {
    payload = (await response.json()) as GoogleAuthStartPayload;
  } catch {
    payload = null;
  }

  if (response.ok) {
    const nextUrl = resolveSafeGoogleNavigationUrl(payload, currentHref);
    if (nextUrl) {
      navigate(nextUrl);
      return { ok: true };
    }
  }

  if (response.status === 403) {
    const refreshUrl = resolveSafeRedirectUrl(payload?.redirectUrl, currentHref);
    if (refreshUrl) {
      navigate(refreshUrl);
      return { ok: true };
    }
  }

  if (response.status === 429) {
    return { ok: false, error: "Too many sign-in attempts. Wait a minute and try again." };
  }

  const error =
    typeof payload?.error === "string" && payload.error.trim().length > 0
      ? payload.error
      : "Google sign-in could not be completed. Please start a new sign-in attempt.";
  return { ok: false, error };
}
