import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { getSiteSettings, saveSiteSetting } from "./site-settings.server";

const SEO_NOT_FOUND_LOG_KEY = "seo_not_found_log_v1";
const MAX_NOT_FOUND_ENTRIES = 80;
const MAX_NOT_FOUND_BYTES = 24 * 1024;

export type NotFoundLogEntry = {
  path: string;
  occurrences: number;
  lastSeenAt: string;
  referrer?: string;
};

const IGNORED_PATH_PATTERNS = [
  /^\/assets\//i,
  /^\/fonts\//i,
  /^\/images\//i,
  /^\/icons\//i,
  /^\/media\//i,
  /^\/audio\//i,
  /^\/artwork\//i,
  /^\/api\//i,
  /^\/site\/node-logmin/i,
  /^\/\.well-known\//i,
  /\.(?:js|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|mp4|wav|php|env|git|xml|txt)$/i,
  /\/wp-(?:admin|login|content|includes)/i,
];

export function normalizeTrackableNotFoundPath(rawPath: string): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return null;
  const clean = trimmed.split(/[?#]/)[0]?.replace(/\/+$/, "") || "/";
  if (clean === "/" || clean.length > 240) return null;
  if (IGNORED_PATH_PATTERNS.some((pattern) => pattern.test(clean))) return null;
  return clean;
}

function sanitizeReferrer(rawReferrer: string | null | undefined): string | undefined {
  if (!rawReferrer) return undefined;
  try {
    const url = new URL(rawReferrer);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return `${url.origin}${url.pathname}`.slice(0, 240);
  } catch {
    return undefined;
  }
}

export function parseNotFoundLog(raw: string | undefined): NotFoundLogEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is NotFoundLogEntry =>
        Boolean(item)
        && typeof item === "object"
        && typeof item.path === "string"
        && typeof item.occurrences === "number"
        && Number.isFinite(item.occurrences)
        && item.occurrences > 0
        && typeof item.lastSeenAt === "string",
      )
      .slice(0, MAX_NOT_FOUND_ENTRIES);
  } catch {
    return [];
  }
}

export function upsertNotFoundEntry(
  entries: readonly NotFoundLogEntry[],
  input: { path: string; referrer?: string | null; now?: string },
): NotFoundLogEntry[] {
  const normalizedPath = normalizeTrackableNotFoundPath(input.path);
  if (!normalizedPath) return [...entries];
  const now = input.now ?? new Date().toISOString();
  const referrer = sanitizeReferrer(input.referrer);
  const existing = entries.find((item) => item.path === normalizedPath);
  const nextEntry: NotFoundLogEntry = existing
    ? {
        path: normalizedPath,
        occurrences: existing.occurrences + 1,
        lastSeenAt: now,
        referrer: referrer ?? existing.referrer,
      }
    : {
        path: normalizedPath,
        occurrences: 1,
        lastSeenAt: now,
        ...(referrer ? { referrer } : {}),
      };

  const merged = [nextEntry, ...entries.filter((item) => item.path !== normalizedPath)];
  merged.sort((left, right) =>
    right.occurrences - left.occurrences || right.lastSeenAt.localeCompare(left.lastSeenAt),
  );
  return merged.slice(0, MAX_NOT_FOUND_ENTRIES);
}

export async function getNotFoundRecords(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
): Promise<NotFoundLogEntry[]> {
  const values = await getSiteSettings(db, [SEO_NOT_FOUND_LOG_KEY], context).catch(() => ({} as Record<string, string>));
  return parseNotFoundLog(values[SEO_NOT_FOUND_LOG_KEY]);
}

export async function recordNotFoundRequest(
  db: DatabaseClient | null | undefined,
  input: { path: string; referrer?: string | null },
  context?: SupabaseRuntimeContext,
) {
  const normalizedPath = normalizeTrackableNotFoundPath(input.path);
  if (!normalizedPath) return;
  try {
    const current = await getNotFoundRecords(db, context);
    const next = upsertNotFoundEntry(current, { path: normalizedPath, referrer: input.referrer });
    let serialized = JSON.stringify(next);
    while (serialized.length > MAX_NOT_FOUND_BYTES && next.length > 1) {
      next.pop();
      serialized = JSON.stringify(next);
    }
    await saveSiteSetting(db, SEO_NOT_FOUND_LOG_KEY, serialized, context);
  } catch {
    // Non-blocking telemetry capture: never fail a response on 404 logging errors.
  }
}

export async function dismissNotFoundPath(
  db: DatabaseClient | null | undefined,
  path: string,
  context?: SupabaseRuntimeContext,
) {
  const current = await getNotFoundRecords(db, context);
  const next = current.filter((item) => item.path !== path);
  await saveSiteSetting(db, SEO_NOT_FOUND_LOG_KEY, JSON.stringify(next), context);
}

export async function clearNotFoundRecords(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
) {
  await saveSiteSetting(db, SEO_NOT_FOUND_LOG_KEY, "[]", context);
}
