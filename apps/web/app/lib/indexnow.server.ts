import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { DEFAULT_PUBLIC_SITE_ORIGIN, getCanonicalSiteOrigin } from "./seo";
import { getSiteSettings, saveSiteSetting } from "./site-settings.server";

const INDEXNOW_KEY_SETTING = "seo_indexnow_key_v1";
const INDEXNOW_LOG_SETTING = "seo_indexnow_log_v1";
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const INDEXNOW_KEY_FILENAME = "indexnow-key.txt";
const MAX_URLS_PER_SUBMISSION = 100;

export type IndexNowStatusSnapshot = {
  configured: boolean;
  key: string | null;
  keyLocation: string;
  lastSubmittedAt?: string;
  lastStatus?: number;
  lastCount?: number;
  lastError?: string;
};

export type IndexNowSubmitResult = {
  ok: boolean;
  status: number;
  submittedCount: number;
  submittedAt: string;
  error?: string;
};

export function isValidIndexNowKey(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9-]{8,128}$/.test(value.trim());
}

export function generateIndexNowKey() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function getIndexNowKeyLocation(origin = DEFAULT_PUBLIC_SITE_ORIGIN) {
  return `${getCanonicalSiteOrigin(origin)}/${INDEXNOW_KEY_FILENAME}`;
}

export async function getIndexNowStatus(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
): Promise<IndexNowStatusSnapshot> {
  const envKey = (context as { env?: Record<string, string | undefined> } | undefined)?.env?.INDEXNOW_API_KEY?.trim();
  const values = await getSiteSettings(db, [INDEXNOW_KEY_SETTING, INDEXNOW_LOG_SETTING], context).catch(() => ({} as Record<string, string>));
  const storedKey = values[INDEXNOW_KEY_SETTING]?.trim();
  const key = isValidIndexNowKey(envKey) ? envKey : isValidIndexNowKey(storedKey) ? storedKey : null;
  const log = parseIndexNowLog(values[INDEXNOW_LOG_SETTING]);

  return {
    configured: Boolean(key),
    key,
    keyLocation: getIndexNowKeyLocation(),
    ...log,
  };
}

export async function ensureIndexNowKey(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
  customKey?: string,
) {
  const nextKey = customKey?.trim() || generateIndexNowKey();
  if (!isValidIndexNowKey(nextKey)) {
    throw new Error("IndexNow key must be 8–128 alphanumeric or hyphen characters.");
  }
  await saveSiteSetting(db, INDEXNOW_KEY_SETTING, nextKey, context);
  return nextKey;
}

export async function submitIndexNowUrls(options: {
  db?: DatabaseClient | null;
  context?: SupabaseRuntimeContext;
  key: string;
  urls: readonly string[];
  fetchImpl?: typeof fetch;
}): Promise<IndexNowSubmitResult> {
  const submittedAt = new Date().toISOString();
  const origin = DEFAULT_PUBLIC_SITE_ORIGIN;
  const host = new URL(origin).hostname;
  const cleanUrls = [...new Set(options.urls)]
    .filter((url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" && parsed.hostname === host;
      } catch {
        return false;
      }
    })
    .slice(0, MAX_URLS_PER_SUBMISSION);

  if (!isValidIndexNowKey(options.key)) {
    return { ok: false, status: 400, submittedCount: 0, submittedAt, error: "Invalid IndexNow API key." };
  }
  if (cleanUrls.length === 0) {
    return { ok: false, status: 400, submittedCount: 0, submittedAt, error: "No valid edicut.com URLs to submit." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key: options.key,
        keyLocation: getIndexNowKeyLocation(origin),
        urlList: cleanUrls,
      }),
      signal: AbortSignal.timeout(8_000),
    });

    const ok = response.status === 200 || response.status === 202;
    const result: IndexNowSubmitResult = {
      ok,
      status: response.status,
      submittedCount: ok ? cleanUrls.length : 0,
      submittedAt,
      ...(ok ? {} : { error: `IndexNow responded with HTTP ${response.status}.` }),
    };

    if (options.db !== undefined || options.context !== undefined) {
      await saveSiteSetting(
        options.db,
        INDEXNOW_LOG_SETTING,
        JSON.stringify({
          lastSubmittedAt: result.submittedAt,
          lastStatus: result.status,
          lastCount: result.submittedCount,
          ...(result.error ? { lastError: result.error } : {}),
        }),
        options.context,
      ).catch(() => {});
    }

    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "IndexNow request failed.";
    const result: IndexNowSubmitResult = {
      ok: false,
      status: 0,
      submittedCount: 0,
      submittedAt,
      error: message,
    };
    if (options.db !== undefined || options.context !== undefined) {
      await saveSiteSetting(
        options.db,
        INDEXNOW_LOG_SETTING,
        JSON.stringify({
          lastSubmittedAt: result.submittedAt,
          lastStatus: 0,
          lastCount: 0,
          lastError: message.slice(0, 200),
        }),
        options.context,
      ).catch(() => {});
    }
    return result;
  }
}

function parseIndexNowLog(raw: string | undefined) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      ...(typeof parsed.lastSubmittedAt === "string" ? { lastSubmittedAt: parsed.lastSubmittedAt } : {}),
      ...(typeof parsed.lastStatus === "number" ? { lastStatus: parsed.lastStatus } : {}),
      ...(typeof parsed.lastCount === "number" ? { lastCount: parsed.lastCount } : {}),
      ...(typeof parsed.lastError === "string" ? { lastError: parsed.lastError } : {}),
    };
  } catch {
    return {};
  }
}
