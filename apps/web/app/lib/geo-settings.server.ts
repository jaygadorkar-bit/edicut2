import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import {
  GEO_AI_CRAWLERS,
  getDefaultGeoCrawlerPolicies,
  getDefaultGeoSettings,
  type GeoAiCrawlerId,
  type GeoCrawlerPolicies,
  type GeoEntityProfile,
  type GeoSettings,
} from "./geo";
import { SeoSettingsValidationError } from "./seo-admin.server";
import { getSiteSettings, saveSiteSetting } from "./site-settings.server";

const GEO_SETTINGS_KEY = "geo_settings_v1";
const MAX_GEO_SETTINGS_BYTES = 16 * 1024;
const MAX_BRAND_SUMMARY_LENGTH = 420;
const MAX_AREA_SERVED_LENGTH = 100;
const MAX_LIST_ITEMS = 12;
const MAX_FACT_LENGTH = 160;
const MAX_TOPIC_LENGTH = 80;
const MAX_PROMPT_LENGTH = 180;

export async function getGeoSettings(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
  options: { failOnError?: boolean } = {},
): Promise<GeoSettings> {
  const values = await getSiteSettings(db, [GEO_SETTINGS_KEY], context, options);
  return parseGeoSettings(values[GEO_SETTINGS_KEY]);
}

export async function saveGeoSettings(
  db: DatabaseClient | null | undefined,
  input: GeoSettings,
  context?: SupabaseRuntimeContext,
): Promise<GeoSettings> {
  const validated = validateGeoSettings(input);
  const serialized = JSON.stringify(validated);
  if (serialized.length > MAX_GEO_SETTINGS_BYTES) {
    throw new SeoSettingsValidationError("GEO settings exceed the storage limit.");
  }
  await saveSiteSetting(db, GEO_SETTINGS_KEY, serialized, context);
  return validated;
}

export function validateGeoSettings(input: GeoSettings): GeoSettings {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SeoSettingsValidationError("GEO settings must be an object.");
  }

  const crawlers = validateCrawlerPolicies(input.crawlers);
  const entity = validateEntityProfile(input.entity);
  if (typeof input.includeLlmsDirectiveInRobots !== "boolean") {
    throw new SeoSettingsValidationError("robots.txt llms.txt directive flag must be true or false.");
  }

  return {
    crawlers,
    entity,
    includeLlmsDirectiveInRobots: input.includeLlmsDirectiveInRobots,
  };
}

function validateCrawlerPolicies(input: GeoCrawlerPolicies): GeoCrawlerPolicies {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SeoSettingsValidationError("AI crawler policies must be an object.");
  }
  const defaults = getDefaultGeoCrawlerPolicies();
  const result = { ...defaults };
  for (const crawler of GEO_AI_CRAWLERS) {
    const value = input[crawler.id as GeoAiCrawlerId];
    if (typeof value !== "boolean") {
      throw new SeoSettingsValidationError(`Crawler rule for ${crawler.id} must be enabled or blocked.`);
    }
    result[crawler.id] = value;
  }
  return result;
}

function validateEntityProfile(input: GeoEntityProfile): GeoEntityProfile {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SeoSettingsValidationError("GEO brand entity profile must be an object.");
  }

  const brandSummary = cleanRequiredText(input.brandSummary, MAX_BRAND_SUMMARY_LENGTH, "Brand summary");
  const areaServed = cleanRequiredText(input.areaServed, MAX_AREA_SERVED_LENGTH, "Service area");
  const keyFacts = cleanTextList(input.keyFacts, MAX_LIST_ITEMS, MAX_FACT_LENGTH, "Key fact");
  const knowsAbout = cleanTextList(input.knowsAbout, MAX_LIST_ITEMS, MAX_TOPIC_LENGTH, "Expertise topic");
  const targetPrompts = cleanTextList(input.targetPrompts, MAX_LIST_ITEMS, MAX_PROMPT_LENGTH, "Target prompt");
  const sameAs = cleanHttpsUrlList(input.sameAs, MAX_LIST_ITEMS);

  return {
    brandSummary,
    keyFacts,
    knowsAbout,
    areaServed,
    sameAs,
    targetPrompts,
  };
}

function cleanRequiredText(value: unknown, maxLength: number, label: string): string {
  if (typeof value !== "string") throw new SeoSettingsValidationError(`${label} must be text.`);
  const trimmed = value.trim();
  if (!trimmed) throw new SeoSettingsValidationError(`${label} cannot be empty.`);
  if (trimmed.length > maxLength) throw new SeoSettingsValidationError(`${label} must be ${maxLength} characters or fewer.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed)) {
    throw new SeoSettingsValidationError(`${label} contains unsupported control characters.`);
  }
  return trimmed;
}

function cleanTextList(value: unknown, maxItems: number, maxLength: number, label: string): string[] {
  if (!Array.isArray(value)) throw new SeoSettingsValidationError(`${label} list must be an array.`);
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") throw new SeoSettingsValidationError(`${label} entries must be text.`);
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxLength) {
      throw new SeoSettingsValidationError(`${label} entries must be ${maxLength} characters or fewer.`);
    }
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed)) {
      throw new SeoSettingsValidationError(`${label} contains unsupported control characters.`);
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(trimmed);
    }
    if (deduped.length >= maxItems) break;
  }
  return deduped;
}

function cleanHttpsUrlList(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) throw new SeoSettingsValidationError("Entity verification URLs must be a list.");
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") throw new SeoSettingsValidationError("Entity URL entries must be text.");
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 512 || /[\u0000-\u0020\u007f<>"`]/.test(trimmed)) {
      throw new SeoSettingsValidationError("Entity verification URL contains invalid characters or is too long.");
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new SeoSettingsValidationError(`Invalid entity profile URL: ${trimmed}`);
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash) {
      throw new SeoSettingsValidationError("Entity verification URLs must use HTTPS without credentials or fragments.");
    }
    const normalized = parsed.toString();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      deduped.push(normalized);
    }
    if (deduped.length >= maxItems) break;
  }
  return deduped;
}

function parseGeoSettings(raw: string | undefined): GeoSettings {
  const defaults = getDefaultGeoSettings();
  if (!raw || raw.length > MAX_GEO_SETTINGS_BYTES) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return defaults;
    const candidate = parsed as Partial<GeoSettings>;
    return validateGeoSettings({
      crawlers: { ...defaults.crawlers, ...(candidate.crawlers ?? {}) },
      entity: {
        brandSummary: candidate.entity?.brandSummary ?? defaults.entity.brandSummary,
        keyFacts: candidate.entity?.keyFacts ?? defaults.entity.keyFacts,
        knowsAbout: candidate.entity?.knowsAbout ?? defaults.entity.knowsAbout,
        areaServed: candidate.entity?.areaServed ?? defaults.entity.areaServed,
        sameAs: candidate.entity?.sameAs ?? defaults.entity.sameAs,
        targetPrompts: candidate.entity?.targetPrompts ?? defaults.entity.targetPrompts,
      },
      includeLlmsDirectiveInRobots:
        typeof candidate.includeLlmsDirectiveInRobots === "boolean"
          ? candidate.includeLlmsDirectiveInRobots
          : defaults.includeLlmsDirectiveInRobots,
    });
  } catch {
    return defaults;
  }
}
