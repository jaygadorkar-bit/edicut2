import { PUBLIC_PAGE_PATHS } from "../app/lib/public-pages";

const CANONICAL_HOST = "edicut.com";
const CANONICAL_PUBLIC_PATHS = new Set(PUBLIC_PAGE_PATHS.map((path) => path.toLowerCase()));

function isCanonicalPublicHtmlPath(pathname: string) {
  const normalizedPath = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  return CANONICAL_PUBLIC_PATHS.has(normalizedPath) || /^\/pricing\/[a-z0-9-]{1,100}$/.test(normalizedPath);
}

/** Redirect legacy public URLs before Cloudflare serves a prerendered asset. */
export function getCanonicalSiteRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, "").toLowerCase() || "/";
  const isReadRequest = request.method === "GET" || request.method === "HEAD";
  const isLegacyAboutPage = isReadRequest && pathname === "/about";
  const isAlternateHost = url.hostname.toLowerCase() === `www.${CANONICAL_HOST}`;
  const hasTrailingSlash = url.pathname.length > 1 && url.pathname.endsWith("/");
  const isPublicTrailingSlash = isReadRequest && hasTrailingSlash && isCanonicalPublicHtmlPath(url.pathname);

  if (!isLegacyAboutPage && !isAlternateHost && !isPublicTrailingSlash) return null;

  if (isLegacyAboutPage) url.pathname = "/why-hire-us";
  if (isAlternateHost) url.hostname = CANONICAL_HOST;
  if (isPublicTrailingSlash) url.pathname = url.pathname.replace(/\/+$/, "") || "/";

  return Response.redirect(url.toString(), 308);
}
