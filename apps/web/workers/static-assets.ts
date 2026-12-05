import { ALL_EDITING_PACKAGES } from "../app/lib/subscriptions";
import { PUBLIC_PAGE_PATHS } from "../app/lib/public-pages";

const IMMUTABLE_ASSET_PATH = /^\/assets\/.+\.[a-z0-9]+$/i;
const PRICING_WORKFLOW_AUDIO_PATH = /^\/audio\/pricing-workflow\/pricing-workflow-[a-f0-9]{10}\.m4a$/i;
const PUBLIC_ASSET_PATH = /^\/(?:images\/.+|icons\/.+|audio\/.+|artwork\/.+|fonts\/.+|media\/blog\/[^/]+\.(?:mp4|m4a|vtt|webp)|[^/]+\.(?:ico|svg|png|jpg|jpeg|webp|avif))$/i;
const STATIC_PUBLIC_PAGE_PATHS = new Set([
  ...PUBLIC_PAGE_PATHS,
  ...ALL_EDITING_PACKAGES.map((item) => `/pricing/${item.slug}`),
]);

export function isImmutableAssetPath(pathname: string) {
  return IMMUTABLE_ASSET_PATH.test(pathname) || isPricingWorkflowAudioPath(pathname);
}

export function isPricingWorkflowAudioPath(pathname: string) {
  return PRICING_WORKFLOW_AUDIO_PATH.test(pathname);
}

export async function withAudioByteRange(request: Request, response: Response) {
  if (response.status !== 200) return response;

  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const range = request.method === "GET" && /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("Range")?.trim() ?? "");
  const ifRange = request.headers.get("If-Range");
  const matchesValidator = !ifRange || (!ifRange.startsWith("W/") && (
    ifRange === headers.get("ETag") || ifRange === headers.get("Last-Modified")
  ));
  // Leave unsupported ranges and stale If-Range requests as full responses.
  if (!range || (!range[1] && !range[2]) || !matchesValidator) {
    return new Response(response.body, { status: 200, headers });
  }

  const audio = new Uint8Array(await response.arrayBuffer());
  const size = audio.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || end < start) {
    headers.set("Content-Range", `bytes */${size}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }

  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(audio.subarray(start, end + 1), { status: 206, headers });
}

export function shouldServeStaticAsset(method: string, pathname: string) {
  if (method !== "GET" && method !== "HEAD") return false;
  return isImmutableAssetPath(pathname) || PUBLIC_ASSET_PATH.test(pathname);
}

export function hasLivePricingContent(pathname: string) {
  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  return normalizedPath === "/"
    || normalizedPath === "/pricing"
    || normalizedPath.startsWith("/pricing/")
    || normalizedPath === "/services"
    || normalizedPath.startsWith("/services/")
    || normalizedPath === "/portfolio";
}

export function hasSessionCredentials(headers: Headers) {
  return /(?:^|;\s*)(?:_session|_edicut_admin)=/.test(headers.get("Cookie") ?? "") || headers.has("Authorization");
}

/** Public HTML must pass through the Worker so host redirects run before assets. */
export function shouldServeStaticPublicPage(method: string, pathname: string, headers?: Headers) {
  if (method !== "GET" && method !== "HEAD") return false;
  if (headers && hasSessionCredentials(headers)) return false;
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  return !hasLivePricingContent(normalizedPath) && STATIC_PUBLIC_PAGE_PATHS.has(normalizedPath);
}
