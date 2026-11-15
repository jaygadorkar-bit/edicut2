import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { ALL_EDITING_PACKAGES, calculateSalePrice, formatPackagePrice, formatVideoRange, getCatalogPackage, parsePackagePrice, type EditingPackage } from "./subscriptions";
import { getSiteSetting, saveSiteSetting } from "./site-settings.server";
import { withoutIncludedThumbnails } from "./package-addons";
import { canonicalPricingPackageSlug } from "./pricing-slugs";

const PRICING_PACKAGES_KEY = "pricing_packages";
const PRICING_PACKAGES_VERSION = 1;

export type PricingPackage = {
  id: string;
  name: string;
  slug: string;
  packageType: "single" | "monthly";
  editingHoursPerMonth: number | null;
  editingHoursPerWorkday: number | null;
  price: string;
  interval: string;
  description: string;
  features: string[];
  deliverables: string[];
  galleryImages: string[];
  bestFor: string;
  turnaround: string;
  revisions: string;
  badge: string;
  popular: boolean;
  active: boolean;
  sortOrder: number;
};

export const defaultPricingPackages: PricingPackage[] = ALL_EDITING_PACKAGES.map((editingPackage, index) => ({
  id: editingPackage.slug,
  name: editingPackage.name,
  slug: editingPackage.slug,
  packageType: editingPackage.packageType,
  editingHoursPerMonth: editingPackage.packageType === "monthly" ? editingPackage.editingHoursPerMonth : null,
  editingHoursPerWorkday: editingPackage.packageType === "monthly" ? editingPackage.editingHoursPerWorkday : null,
  price: formatPackagePrice(editingPackage.regularPrice ?? editingPackage.basePrice),
  interval: editingPackage.packageType === "monthly" ? "/month" : "one-time",
  description: editingPackage.description,
  features: editingPackage.features,
  deliverables: editingPackage.deliverables,
  galleryImages: [],
  bestFor: editingPackage.bestFor,
  turnaround: editingPackage.packageType === "monthly"
    ? `${editingPackage.editingHoursPerWorkday} editing ${editingPackage.editingHoursPerWorkday === 1 ? "hour" : "hours"} per workday across ${editingPackage.workingDaysPerMonth} working days`
    : `First cut within ${editingPackage.firstCutHours} hours`,
  revisions: editingPackage.packageType === "monthly"
    ? "Editing and feedback use the reserved monthly hours"
    : `${editingPackage.revisionRounds} revision ${editingPackage.revisionRounds === 1 ? "round" : "rounds"}`,
  badge: editingPackage.badge,
  popular: editingPackage.slug === "creator-plus" || editingPackage.slug === "single-creator",
  active: true,
  sortOrder: index + 1,
}));

function normalizeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function createPackageId() {
  return `pkg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function packageSlug(value: string, fallback: string) {
  return normalizeSlug(value) || normalizeSlug(fallback) || createPackageId();
}

function stringList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function migrateLegacyMonthlyPackageName(slug: string, name: string) {
  const currentName = name.trim().toLocaleLowerCase();
  const renames: Record<string, { previous: string[]; current: string }> = {
    creator: { previous: ["basic", "starter"], current: "Essential" },
    "creator-plus": { previous: ["medium", "growth"], current: "Pro" },
    "creator-pro": { previous: ["pro", "studio"], current: "Max" },
  };
  const rename = renames[slug];
  return rename?.previous.includes(currentName) ? rename.current : name;
}

function includePackageRequirements(items: string[], catalogPackage: EditingPackage, list: "features" | "deliverables") {
  items = withoutIncludedThumbnails(items);
  const revisionRoundCount = /\b(?:at least\s+)?(?:one|two|three|\d+)\s+revision rounds?\b/i;
  const withoutSupersededCounts = items.filter((item) =>
    !/\bdedicated video editors?\b/i.test(item) && !revisionRoundCount.test(item),
  );
  const capacityLine = /\bediting hours?\s+per\s+(?:month|standard workday|workday across \d+ working days)\b/i;
  // Older saved cards used fixed video quotas. Keep their estimates aligned
  // with the capacity facts and metadata instead of retaining stale counts.
  const monthlyVideoCountLine = /^\s*\d+(?:\s*[-–—]\s*\d+)?\s+(?:estimated\s+)?(?:edited\s+)?videos?(?:\s*\/\s*month|\s+(?:per\s+month|monthly))\s*\.?\s*$/i;
  const withoutStaleCapacity = catalogPackage.packageType === "monthly"
    ? withoutSupersededCounts.filter((item) => !capacityLine.test(item) && !monthlyVideoCountLine.test(item))
    : withoutSupersededCounts;
  const currentCapacity = catalogPackage.packageType === "monthly"
    ? catalogPackage[list].filter((item) => capacityLine.test(item))
    : [];
  const currentRevisionPolicy = catalogPackage[list].filter((item) => revisionRoundCount.test(item));
  const currentThumbnail = catalogPackage[list].filter((item) => /\bthumbnail\b/i.test(item));
  const currentStaffing = catalogPackage.features.filter((item) => /personal project manager|dedicated video editor/i.test(item));
  const videoEstimate = catalogPackage.packageType === "monthly"
    ? [`${formatVideoRange(catalogPackage.estimatedVideosPerMonth)} estimated videos per month`]
    : [];
  const combined = [...videoEstimate, ...withoutStaleCapacity, ...currentCapacity, ...currentRevisionPolicy, ...currentThumbnail];
  const included = new Set(combined.map((item) => item.toLocaleLowerCase()));
  return [...combined, ...currentStaffing.filter((item) => !included.has(item.toLocaleLowerCase()))];
}

function normalizePackage(value: unknown, index: number): PricingPackage | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<PricingPackage>;
  const savedName = String(row.name || "").trim();
  const slug = canonicalPricingPackageSlug(packageSlug(String(row.slug || savedName), savedName));
  const name = migrateLegacyMonthlyPackageName(slug, savedName);
  const price = String(row.price || "").trim();
  const description = String(row.description || "").trim();
  const savedSortOrder = typeof row.sortOrder === "number" ? row.sortOrder : null;

  const catalogPackage = getCatalogPackage(slug);
  if (!name || !slug || !price || !description || !catalogPackage) return null;

  return {
    id: String(row.id || slug),
    name,
    slug,
    packageType: catalogPackage.packageType,
    editingHoursPerMonth: catalogPackage.packageType === "monthly" ? catalogPackage.editingHoursPerMonth : null,
    editingHoursPerWorkday: catalogPackage.packageType === "monthly" ? catalogPackage.editingHoursPerWorkday : null,
    price,
    interval: catalogPackage.packageType === "monthly" ? "/month" : "one-time",
    description,
    features: includePackageRequirements(stringList(row.features), catalogPackage, "features"),
    deliverables: includePackageRequirements(stringList(row.deliverables), catalogPackage, "deliverables"),
    galleryImages: stringList(row.galleryImages),
    bestFor: String(row.bestFor || "").trim(),
    turnaround: catalogPackage.packageType === "monthly"
      ? `${catalogPackage.editingHoursPerWorkday} editing ${catalogPackage.editingHoursPerWorkday === 1 ? "hour" : "hours"} per workday across ${catalogPackage.workingDaysPerMonth} working days`
      : String(row.turnaround || "").trim(),
    revisions: catalogPackage.packageType === "monthly"
      ? "Editing and feedback use the reserved monthly hours"
      : `${catalogPackage.revisionRounds} revision ${catalogPackage.revisionRounds === 1 ? "round" : "rounds"}`,
    badge: String(row.badge || "").trim(),
    popular: Boolean(row.popular),
    active: row.active !== false,
    sortOrder: savedSortOrder !== null && Number.isSafeInteger(savedSortOrder) && savedSortOrder >= 0 ? savedSortOrder : index + 1,
  };
}

export function sortPackages(packages: PricingPackage[]) {
  const catalogOrder = new Map<string, number>(ALL_EDITING_PACKAGES.map((item, index): [string, number] => [item.slug, index]));
  return [...packages].sort((a, b) => a.sortOrder - b.sortOrder
    || (catalogOrder.get(a.slug) ?? Number.MAX_SAFE_INTEGER) - (catalogOrder.get(b.slug) ?? Number.MAX_SAFE_INTEGER)
    || a.name.localeCompare(b.name));
}

function hasOutdatedDefaultCapacityCopy(pkg: PricingPackage) {
  const previousDefaultDescriptions: Record<string, string> = {
    creator: "Four editing hours each workday, with clear monthly capacity for a steady publishing schedule.",
    "creator-plus": "Five editing hours each workday for creators who want a reliable weekly rhythm and room to repurpose footage.",
    "creator-pro": "Five editing hours each workday shared by two editors for established channels with a larger production pipeline.",
  };
  const oldDescriptionStarts: Record<string, string> = {
    creator: "a focused hour of editing each workday",
    "creator-plus": "two editing hours per workday",
    "creator-pro": "three editing hours per workday",
  };
  const oldStart = oldDescriptionStarts[pkg.slug];
  const description = pkg.description.trim();
  return Boolean(
    (oldStart && description.toLocaleLowerCase().startsWith(oldStart))
    || description === previousDefaultDescriptions[pkg.slug],
  );
}

function replaceLegacyDefaultPricing(packages: PricingPackage[], migrateLegacyPrices = false) {
  const previousSingleVideoDefaults = new Map([["single-creator", 109], ["single-feature", 249]]);
  const legacyMonthlyPriceSnapshots = [
    new Map([["creator", "$80"], ["creator-plus", "$120"], ["creator-pro", "$300"]]),
    new Map([["creator", "$249"], ["creator-plus", "$549"], ["creator-pro", "$1,099"]]),
    new Map([["creator", "$549"], ["creator-plus", "$1,049"], ["creator-pro", "$1,549"]]),
    new Map([["creator", "$3,049"], ["creator-plus", "$3,699"], ["creator-pro", "$4,299"]]),
  ];
  const monthlyPackages = packages.filter((pkg) => pkg.packageType === "monthly");
  const isLegacyMonthlySnapshot = migrateLegacyPrices && monthlyPackages.length === 3 && legacyMonthlyPriceSnapshots.some((snapshot) =>
    snapshot.size === monthlyPackages.length && [...snapshot].every(([slug, price]) =>
      monthlyPackages.some((pkg) => pkg.slug === slug && pkg.price === price),
    ),
  );

  const merged = defaultPricingPackages.map((plan) => {
    const previous = packages.find((pkg) => pkg.slug === plan.slug);
    if (!previous) return { ...plan };
    const refreshDefaults = (plan.packageType === "monthly" && isLegacyMonthlySnapshot)
      || parsePackagePrice(previous.price) === null;
    const refreshFeaturePrice = migrateLegacyPrices && plan.slug === "single-feature" && parsePackagePrice(previous.price) === 189;
    const refreshSingleVideoDefaultPrice = plan.packageType === "single"
      && parsePackagePrice(previous.price) === previousSingleVideoDefaults.get(plan.slug);
    return {
      ...plan,
      ...(!refreshDefaults ? previous : {}),
      // Product type, time allowance, and billing interval come from the catalog.
      packageType: plan.packageType,
      editingHoursPerMonth: plan.editingHoursPerMonth,
      editingHoursPerWorkday: plan.editingHoursPerWorkday,
      interval: plan.interval,
      price: refreshDefaults || refreshFeaturePrice || refreshSingleVideoDefaultPrice ? plan.price : previous.price,
      description: (plan.packageType === "monthly" && isLegacyMonthlySnapshot) || hasOutdatedDefaultCapacityCopy(previous)
        ? plan.description
        : previous.description,
      id: previous.id || plan.id,
      galleryImages: previous.galleryImages,
      active: previous.active,
      sortOrder: previous.sortOrder,
    };
  });

  if (!packages.some((pkg) => pkg.slug === "short-form-video-editing")) {
    const firstOtherSingleOrder = Math.min(...merged
      .filter((pkg) => pkg.packageType === "single" && pkg.slug !== "short-form-video-editing")
      .map((pkg) => pkg.sortOrder));
    const shortForm = merged.find((pkg) => pkg.slug === "short-form-video-editing");
    if (shortForm && Number.isFinite(firstOtherSingleOrder)) shortForm.sortOrder = Math.min(shortForm.sortOrder, Math.max(0, firstOtherSingleOrder - 1));
  }

  return sortPackages(merged);
}

export async function getPricingPackages(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
  options: { failOnError?: boolean } = {},
) {
  const value = await getSiteSetting(db, PRICING_PACKAGES_KEY, context, { failOnError: true });

  if (value == null) {
    return defaultPricingPackages;
  }
  if (!value.trim()) {
    if (options.failOnError) throw new Error("Saved pricing packages are empty.");
    return defaultPricingPackages;
  }

  try {
    const parsed = JSON.parse(value);
    const legacyArray = Array.isArray(parsed);
    const savedPackages = legacyArray
      ? parsed
      : parsed && typeof parsed === "object"
        && (parsed as { version?: unknown }).version === PRICING_PACKAGES_VERSION
        && Array.isArray((parsed as { packages?: unknown }).packages)
        ? (parsed as { packages: unknown[] }).packages
        : null;
    if (!savedPackages) {
      if (options.failOnError) throw new Error("Saved pricing packages have an unsupported format.");
      return defaultPricingPackages;
    }

    const packages = savedPackages.map(normalizePackage).filter((item): item is PricingPackage => Boolean(item));
    if (options.failOnError) {
      const discardedPackages = savedPackages.filter((item) => !normalizePackage(item, 0));
      const hasUnexpectedPackage = discardedPackages.some((item) => {
        const row = item && typeof item === "object" ? item as { slug?: unknown } : {};
        // Retired package rows are intentionally discarded when migrating the catalog.
        return row.slug !== "single-short" && row.slug !== "single-studio";
      });
      if (hasUnexpectedPackage || !packages.length) {
        throw new Error("Saved pricing packages could not be read safely.");
      }
    }

    return packages.length ? replaceLegacyDefaultPricing(packages, legacyArray) : defaultPricingPackages;
  } catch (error) {
    if (options.failOnError) throw error;
    return defaultPricingPackages;
  }
}

export async function savePricingPackages(db: DatabaseClient | null | undefined, packages: PricingPackage[], context?: SupabaseRuntimeContext) {
  const value = JSON.stringify({ version: PRICING_PACKAGES_VERSION, packages: sortPackages(packages) });
  await saveSiteSetting(db, PRICING_PACKAGES_KEY, value, context);
}

export function publicPricingPackages(packages: PricingPackage[]) {
  return sortPackages(packages).filter((pkg) => pkg.active).map((pkg) => {
    const catalogPackage = getCatalogPackage(pkg.slug);
    if (!catalogPackage) return pkg;
    return {
      ...pkg,
      features: includePackageRequirements(pkg.features, catalogPackage, "features"),
      deliverables: includePackageRequirements(pkg.deliverables, catalogPackage, "deliverables"),
    };
  });
}

export function configuredEditingPackage(slug: string, packages: PricingPackage[]): EditingPackage | null {
  const catalogPackage = getCatalogPackage(slug);
  const configuredPackage = packages.find((pkg) => pkg.slug === slug && pkg.active);
  if (!catalogPackage || !configuredPackage) return null;

  const configuredPrice = parsePackagePrice(configuredPackage.price);
  const regularPrice = configuredPrice ?? catalogPackage.regularPrice ?? catalogPackage.basePrice;
  const saleDiscountPercent = catalogPackage.saleDiscountPercent;
  return {
    ...catalogPackage,
    name: configuredPackage.name,
    description: configuredPackage.description,
    features: includePackageRequirements(configuredPackage.features.length ? configuredPackage.features : catalogPackage.features, catalogPackage, "features"),
    deliverables: includePackageRequirements(configuredPackage.deliverables.length ? configuredPackage.deliverables : catalogPackage.deliverables, catalogPackage, "deliverables"),
    bestFor: configuredPackage.bestFor || catalogPackage.bestFor,
    badge: configuredPackage.badge || catalogPackage.badge,
    basePrice: saleDiscountPercent === undefined
      ? regularPrice
      : calculateSalePrice(regularPrice, saleDiscountPercent),
    ...(saleDiscountPercent === undefined ? {} : { regularPrice, saleDiscountPercent }),
  };
}

export function configuredPublicEditingPackages(packages: PricingPackage[]) {
  return sortPackages(packages).flatMap((savedPackage) => {
    const configured = configuredEditingPackage(savedPackage.slug, packages);
    return configured ? [configured] : [];
  });
}
