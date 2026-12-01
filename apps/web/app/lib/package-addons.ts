import type { CustomQuoteInput } from "@edicut/shared/contracts/custom-quotes";
import { PAYMENT_TEST_PACKAGE_SLUG, type EditingPackage } from "./subscriptions";

export const PACKAGE_ADD_ONS = [
  { id: "short-form", label: "Short-form video", description: "One vertical cut from your supplied footage.", amountCents: 2000 },
] as const;

export type PackageAddOnId = typeof PACKAGE_ADD_ONS[number]["id"];
export type PackageAddOn = { id: PackageAddOnId; label: string; amountCents: number };

export const MONTHLY_PACKAGE_ADD_ONS = [
  { id: "extra-editing-hours", label: "Extra editing hours", description: "More reserved editing time for a busier month.", service: "cuts" },
] as const;
export type MonthlyPackageAddOnId = typeof MONTHLY_PACKAGE_ADD_ONS[number]["id"];
export type MonthlyAddOnQuotePrefill = Pick<CustomQuoteInput, "title" | "brief" | "requestType" | "cadence" | "services">;

export function packageAddOnsFor(packageType: EditingPackage["packageType"], packageSlug?: string) {
  if (packageType !== "single" || packageSlug === PAYMENT_TEST_PACKAGE_SLUG) return [];
  return PACKAGE_ADD_ONS.filter(item => !(packageSlug === "short-form-video-editing" && item.id === "short-form"));
}

export function monthlyAddOnQuoteHref(packageSlug: string, id: MonthlyPackageAddOnId) {
  return `/custom-quote?${new URLSearchParams({ package: packageSlug, "monthly-addon": id })}`;
}

export function monthlyAddOnQuotePrefill(pack: EditingPackage, id: string): MonthlyAddOnQuotePrefill | null {
  if (pack.packageType !== "monthly") return null;
  const item = MONTHLY_PACKAGE_ADD_ONS.find(option => option.id === id);
  if (!item) return null;
  return {
    title: `${pack.name}: ${item.label}`.slice(0, 120),
    brief: `I'd like ${item.label.toLowerCase()} for my ${pack.name} monthly package (${pack.editingHoursPerMonth} editing hours per month). Please confirm the quantity, scope, availability, and price before work begins.`,
    requestType: "recurring", cadence: "monthly", services: [item.service],
  };
}

// Prices and labels always come from the catalog, never from submitted fields.
export function selectedPackageAddOns(ids: readonly string[], packageType: EditingPackage["packageType"], packageSlug?: string): PackageAddOn[] {
  return packageAddOnsFor(packageType, packageSlug).filter(item => ids.includes(item.id)).map(({ id, label, amountCents }) => ({ id, label, amountCents }));
}

export function parsePackageAddOns(values: readonly unknown[], packageType: EditingPackage["packageType"], packageSlug?: string): PackageAddOn[] | null {
  const options = packageAddOnsFor(packageType, packageSlug);
  if (values.length > options.length || values.some(value => typeof value !== "string" || !options.some(item => item.id === value))) return null;
  if (new Set(values).size !== values.length) return null;
  return selectedPackageAddOns(values as string[], packageType, packageSlug);
}

export function packageAddOnTotal(addOns: readonly { amountCents: number }[]) {
  return addOns.reduce((total, item) => total + item.amountCents, 0);
}

export function packageAddOnQuery(ids: readonly string[], packageType: EditingPackage["packageType"], query = new URLSearchParams(), packageSlug?: string) {
  query.delete("addon");
  selectedPackageAddOns(ids, packageType, packageSlug).forEach(item => query.append("addon", item.id));
  return query;
}

// Saved snapshots retain their original prices even if the catalog changes later.
export type SavedPackageAddOn = PackageAddOn | { id: "thumbnail"; label: string; amountCents: number };

export function savedPackageAddOns(value: unknown): SavedPackageAddOn[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SavedPackageAddOn => item && typeof item === "object"
    && (item.id === "thumbnail" || PACKAGE_ADD_ONS.some(addOn => addOn.id === item.id))
    && typeof item.label === "string" && item.label.length <= 120
    && Number.isSafeInteger(item.amountCents) && item.amountCents >= 0);
}

export function withoutIncludedThumbnails(items: string[]) {
  return items.flatMap(item => {
    if (!/\bthumbnails?\b/i.test(item)) return [item];
    // Preserve another benefit when a saved feature combines it with a thumbnail.
    const after = item.match(/\bthumbnails?\s+(?:and|\+|&)\s+(.+)$/i)?.[1];
    const before = item.match(/^(.+?)\s+(?:and|\+|&)\s+(?:(?:one|1|a|an|\d+)\s+)?(?:custom\s+)?thumbnails?\b/i)?.[1];
    const remaining = (after || before || "").trim();
    return remaining ? [remaining[0].toUpperCase() + remaining.slice(1)] : [];
  });
}
