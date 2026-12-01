import { packageAddOnQuery } from "./package-addons";

export type PackageBase = {
  name: string;
  slug: string;
  description: string;
  badge: string;
  bestFor: string;
  features: string[];
  deliverables: string[];
  /** Current amount charged at checkout. */
  basePrice: number;
  /** Pre-sale price for offers with a discount. */
  regularPrice?: number;
  saleDiscountPercent?: number;
};

export type SubscriptionPackage = PackageBase & {
  packageType: "monthly";
  revisionRounds: number;
  editingHoursPerMonth: number;
  editingHoursPerWorkday: number;
  workingDaysPerMonth: 24;
  estimatedVideosPerMonth: { minimum: number; maximum: number };
};

export type SingleVideoPackage = PackageBase & {
  packageType: "single";
  videoFormat: string;
  finishedLength: string;
  maxFinishedSeconds?: number;
  rawFootageLimit: string;
  revisionRounds: number;
  firstCutHours: number;
};

export const SHORT_FORM_PACKAGE_SLUG = "short-form-video-editing";
export const PAYMENT_TEST_PACKAGE_SLUG = "payment-test";
export const INCLUDED_PACKAGE_THUMBNAIL = "Free thumbnail included with every video edit";

export type EditingPackage = SubscriptionPackage | SingleVideoPackage;

export const REQUIRED_PACKAGE_STAFFING = ["Personal project manager"] as const;
export const SINGLE_EDITOR_PACKAGE_STAFFING = [...REQUIRED_PACKAGE_STAFFING, "One dedicated video editor"] as const;
export const STUDIO_PACKAGE_STAFFING = [...REQUIRED_PACKAGE_STAFFING, "Two dedicated video editors"] as const;
export const PACKAGE_SALE_DISCOUNT_PERCENT = 20;

export const SUBSCRIPTION_PACKAGES: SubscriptionPackage[] = [
  {
    packageType: "monthly",
    name: "Essential",
    slug: "creator",
    description: "Four editing hours each workday across 24 working days, with 96 monthly hours for an estimated 4–6 videos.",
    badge: "Start steady",
    bestFor: "Solo creators who want dependable editing help without reserving a full-time editor.",
    revisionRounds: 2,
    editingHoursPerMonth: 96,
    editingHoursPerWorkday: 4,
    workingDaysPerMonth: 24,
    estimatedVideosPerMonth: { minimum: 4, maximum: 6 },
    features: ["96 reserved editing hours per month (estimated 4–6 videos/month)", "4 editing hours per standard workday", "Captions, basic color and audio cleanup", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", "Unused hours do not roll over", ...SINGLE_EDITOR_PACKAGE_STAFFING],
    deliverables: ["96 editing hours per month (estimated 4–6 videos/month)", "4 editing hours per workday across 24 working days", "Captions, basic color and audio cleanup", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", ...SINGLE_EDITOR_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(2149, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 2149,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
  {
    packageType: "monthly",
    name: "Pro",
    slug: "creator-plus",
    description: "Eight editing hours each workday across 24 working days, with 192 monthly hours for an estimated 8–12 videos.",
    badge: "Most popular",
    bestFor: "Creators and small teams with a steady pipeline of long-form and short-form edits.",
    revisionRounds: 2,
    editingHoursPerMonth: 192,
    editingHoursPerWorkday: 8,
    workingDaysPerMonth: 24,
    estimatedVideosPerMonth: { minimum: 8, maximum: 12 },
    features: ["192 reserved editing hours per month (estimated 8–12 videos/month)", "8 editing hours per standard workday", "Captions, color and audio finishing", "Licensed stock and B-roll from our included asset library", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", "Unused hours do not roll over", ...SINGLE_EDITOR_PACKAGE_STAFFING],
    deliverables: ["192 editing hours per month (estimated 8–12 videos/month)", "8 editing hours per workday across 24 working days", "Captions, color and audio finishing", "Licensed stock and B-roll from our included asset library", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", ...SINGLE_EDITOR_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(900, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 900,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
  {
    packageType: "monthly",
    name: "Max",
    slug: "creator-pro",
    description: "Sixteen editing hours each workday across 24 working days, with 384 monthly hours for an estimated 16–24 videos.",
    badge: "More capacity",
    bestFor: "Established creators and production teams with regular editing work throughout the month.",
    revisionRounds: 2,
    editingHoursPerMonth: 384,
    editingHoursPerWorkday: 16,
    workingDaysPerMonth: 24,
    estimatedVideosPerMonth: { minimum: 16, maximum: 24 },
    features: ["384 reserved editing hours per month (estimated 16–24 videos/month)", "16 editing hours per standard workday shared by two editors", "Captions, color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", "Unused hours do not roll over", ...STUDIO_PACKAGE_STAFFING],
    deliverables: ["384 editing hours per month (estimated 16–24 videos/month)", "16 editing hours per workday across 24 working days", "Captions, color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", INCLUDED_PACKAGE_THUMBNAIL, "Editing and feedback use reserved hours", ...STUDIO_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(1800, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 1800,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
];

export const SINGLE_VIDEO_PACKAGES: SingleVideoPackage[] = [
  {
    packageType: "single",
    name: "Short-form Video",
    slug: SHORT_FORM_PACKAGE_SLUG,
    description: "One focused, captioned vertical edit from your supplied footage for Reels, TikTok, or YouTube Shorts.",
    badge: "Short-form",
    bestFor: "Creators and brands who need one clear, vertical clip for TikTok, Instagram Reels, or YouTube Shorts.",
    videoFormat: "One short-form vertical edit",
    finishedLength: "Up to 60 seconds",
    maxFinishedSeconds: 60,
    rawFootageLimit: "Up to 15 minutes",
    revisionRounds: 2,
    firstCutHours: 48,
    features: ["Vertical 9:16 export for TikTok, Instagram Reels, or YouTube Shorts", "Readable burned-in captions", "Clean cuts and basic color and audio finishing", INCLUDED_PACKAGE_THUMBNAIL, "At least 2 revision rounds", ...STUDIO_PACKAGE_STAFFING],
    deliverables: ["1 vertical short-form video up to 60 seconds", "9:16 export for TikTok, Instagram Reels, or YouTube Shorts", "Burned-in captions", "Basic color and audio finishing", INCLUDED_PACKAGE_THUMBNAIL, "At least 2 revision rounds", ...STUDIO_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(25, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 25,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
  {
    packageType: "single",
    name: "Creator Video",
    slug: "single-creator",
    description: "A complete, clean long-form edit for your next creator upload.",
    badge: "Most popular",
    bestFor: "A YouTube, podcast, or educational video with a clear brief and established style.",
    videoFormat: "One standard long-form edit",
    finishedLength: "Up to 8 minutes",
    maxFinishedSeconds: 8 * 60,
    rawFootageLimit: "Up to 60 minutes",
    revisionRounds: 2,
    firstCutHours: 48,
    features: ["Captions, pacing, and clean cuts", "Basic color and audio finishing", INCLUDED_PACKAGE_THUMBNAIL, "At least 2 revision rounds", ...STUDIO_PACKAGE_STAFFING],
    deliverables: ["1 edited video up to 8 minutes", "Captions", "Basic color and audio finishing", INCLUDED_PACKAGE_THUMBNAIL, "At least 2 revision rounds", ...STUDIO_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(100, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 100,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
  {
    packageType: "single",
    name: "Feature Video",
    slug: "single-feature",
    description: "A larger long-form edit with more runtime, footage, and room for thoughtful storytelling.",
    badge: "Extended edit",
    bestFor: "Feature videos, deep-dive tutorials, or creator stories that need more structure and polish.",
    videoFormat: "One feature-length edit",
    finishedLength: "Up to 30 minutes",
    maxFinishedSeconds: 30 * 60,
    rawFootageLimit: "Up to 240 minutes",
    revisionRounds: 3,
    firstCutHours: 48,
    features: ["Narrative structure and advanced pacing", "Color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", INCLUDED_PACKAGE_THUMBNAIL, "Three revision rounds", ...STUDIO_PACKAGE_STAFFING],
    deliverables: ["1 edited video up to 30 minutes", "Narrative structure and advanced pacing", "Color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", INCLUDED_PACKAGE_THUMBNAIL, "3 revision rounds", ...STUDIO_PACKAGE_STAFFING],
    basePrice: calculateSalePrice(250, PACKAGE_SALE_DISCOUNT_PERCENT),
    regularPrice: 250,
    saleDiscountPercent: PACKAGE_SALE_DISCOUNT_PERCENT,
  },
];

export const ALL_EDITING_PACKAGES: EditingPackage[] = [...SUBSCRIPTION_PACKAGES, ...SINGLE_VIDEO_PACKAGES];

export function formatPackagePrice(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function calculateSalePrice(regularPrice: number, discountPercent: number) {
  const regularPriceCents = Math.round(regularPrice * 100);
  const discountCents = Math.round(regularPriceCents * discountPercent / 100);
  return Math.max(0, regularPriceCents - discountCents) / 100;
}

export function formatVideoRange(estimate: { minimum: number; maximum: number }) {
  return `${estimate.minimum}–${estimate.maximum}`;
}

export function getIncludedEditorCount(editingPackage: EditingPackage) {
  return editingPackage.features.includes("Two dedicated video editors") ? 2 : 1;
}

export function getIncludedPackageStaffing(editingPackage: EditingPackage) {
  return editingPackage.features.filter((feature) => /personal project manager|dedicated video editor/i.test(feature));
}

export function parsePackagePrice(value: string) {
  const raw = value.trim().replace(/^\$/, "");
  if (!/^(?:(?:0|[1-9]\d{0,5})|(?:[1-9]\d{0,2}(?:,\d{3})+))(?:\.00)?$/.test(raw)) return null;
  const amount = Number(raw.replaceAll(",", ""));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function getCatalogPackage(slug: string) {
  return ALL_EDITING_PACKAGES.find((item) => item.slug === slug);
}

const LEGACY_STUDIO_SINGLE_PACKAGE: SingleVideoPackage = {
  packageType: "single",
  name: "Studio Video",
  slug: "single-studio",
  description: "A more detailed long-form edit with extra room for branded polish.",
  badge: "More polish",
  bestFor: "A channel launch, feature video, or more involved edit that needs additional finishing.",
  videoFormat: "One enhanced long-form edit",
  finishedLength: "Up to 15 minutes",
  maxFinishedSeconds: 15 * 60,
  rawFootageLimit: "Up to 120 minutes",
  revisionRounds: 2,
  firstCutHours: 48,
  features: ["Captions and advanced pacing", "Color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", "Two revision rounds", ...STUDIO_PACKAGE_STAFFING],
  deliverables: ["1 edited video up to 15 minutes", "Captions", "Color and audio finishing", "Licensed stock and B-roll from our included asset library", "Light template-based branded motion", "2 revision rounds", ...STUDIO_PACKAGE_STAFFING],
  basePrice: 179,
};

/** Includes the retired Studio SKU only so clients can submit projects from already-paid orders. */
export function getProjectFulfillmentPackage(slug: string) {
  return getCatalogPackage(slug) ?? (slug === LEGACY_STUDIO_SINGLE_PACKAGE.slug ? LEGACY_STUDIO_SINGLE_PACKAGE : undefined);
}

/** Internal $1 checkout package for payment gateway testing; excluded from public pricing and project fulfillment. */
export const PAYMENT_TEST_PACKAGE: SingleVideoPackage = {
  packageType: "single",
  name: "Payment Gateway Test",
  slug: PAYMENT_TEST_PACKAGE_SLUG,
  description: "Internal $1.00 test package for verifying payment gateway checkout and webhook flows.",
  badge: "Internal test",
  bestFor: "Payment gateway verification",
  videoFormat: "Gateway test order",
  finishedLength: "N/A (test only)",
  maxFinishedSeconds: 0,
  rawFootageLimit: "N/A (test only)",
  revisionRounds: 0,
  firstCutHours: 0,
  features: ["$1.00 USD test charge", "Excluded from public frontend", "No editing deliverables"],
  deliverables: ["Payment gateway test transaction only"],
  basePrice: 1,
};

export function getHiddenCheckoutPackage(slug: string): EditingPackage | undefined {
  return slug === PAYMENT_TEST_PACKAGE_SLUG ? PAYMENT_TEST_PACKAGE : undefined;
}

export function getFinishedLengthLimitSeconds(editingPackage: SingleVideoPackage) {
  if (editingPackage.maxFinishedSeconds !== undefined) return editingPackage.maxFinishedSeconds;
  const match = editingPackage.finishedLength.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const amount = Number(match[1]);
  return amount * (/seconds?/i.test(editingPackage.finishedLength) ? 1 : 60);
}

export function getPackageIndex(slug: string, packages: Array<{ slug: string }>) {
  return packages.findIndex((item) => item.slug === slug);
}

export function getSubscriptionPackage(name: string, slug: string, index: number): SubscriptionPackage {
  const canonical = SUBSCRIPTION_PACKAGES.find((item) => item.slug === slug);
  if (canonical) return canonical;

  const key = `${name} ${slug}`.toLowerCase();
  if (key.includes("plus") || index === 1) return SUBSCRIPTION_PACKAGES[1];
  if (key.includes("pro") || index === 2) return SUBSCRIPTION_PACKAGES[2];
  return SUBSCRIPTION_PACKAGES[0];
}

export function getCheckoutTotal(editingPackage: EditingPackage, _legacyCoverage?: { runtime?: boolean; raw?: boolean }) {
  return editingPackage.basePrice;
}

export function formatRequestedCoverageNotes(
  _subscription: SubscriptionPackage,
  userNotes: string,
  options: { runtime?: boolean; raw?: boolean } = {},
) {
  const selectedCoverage = [
    options.runtime ? "60 additional finished minutes (availability and price to be confirmed)" : null,
    options.raw ? "600 additional raw footage minutes (availability and price to be confirmed)" : null,
  ].filter((item): item is string => item !== null);
  const brief = userNotes.trim();
  if (!selectedCoverage.length) return brief || null;

  const coverage = `Additional coverage request: ${selectedCoverage.join("; ")}. This work is outside the package scope and will be quoted separately.`;
  return brief ? `${coverage}\n\nCustomer brief:\n${brief}` : coverage;
}

export function getCheckoutUrl(editingPackage: EditingPackage, options: { runtime?: boolean; raw?: boolean; affiliateCode?: string; addOns?: readonly string[] } = {}) {
  const params = new URLSearchParams();
  if (options.runtime && editingPackage.packageType === "monthly") params.set("runtime", "1");
  if (options.raw && editingPackage.packageType === "monthly") params.set("raw", "1");
  packageAddOnQuery(options.addOns ?? [], editingPackage.packageType, params, editingPackage.slug);
  const affiliateCode = options.affiliateCode?.trim().toUpperCase();
  if (affiliateCode && /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(affiliateCode)) params.set("ref", affiliateCode);
  const query = params.toString();
  return `/checkout/${editingPackage.slug}${query ? `?${query}` : ""}`;
}
