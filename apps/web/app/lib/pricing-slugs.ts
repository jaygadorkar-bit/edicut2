const legacyPricingSlugs: Record<string, string> = {
  basic: "creator",
  medium: "creator-plus",
  pro: "creator-pro",
};

const legacyPricingRedirects: Record<string, string> = {
  basic: "/pricing/creator",
  medium: "/pricing/creator-plus",
  pro: "/pricing/creator-pro",
  "single-short": "/pricing/short-form-video-editing",
  "single-studio": "/pricing",
};

export function canonicalPricingPackageSlug(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return legacyPricingSlugs[slug] ?? slug;
}

export function getLegacyPricingRedirectPath(value: string) {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return legacyPricingRedirects[slug] ?? null;
}
