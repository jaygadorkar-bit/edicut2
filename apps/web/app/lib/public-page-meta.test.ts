import { describe, expect, it } from "vitest";
import { BLOG_POSTS } from "./blog";
import { getPackageFocusKeyword, getPackageSeoDescription, getPackageSeoTitle } from "./package-seo";
import { getPricingCatalogMeta } from "./pricing-seo";
import { PUBLIC_PAGE_META } from "./public-page-meta";
import { PUBLIC_PAGE_PATHS } from "./public-pages";
import { evaluateSeoContentScore } from "./seo-content-score";
import { SERVICE_PAGES } from "./services";
import { ALL_EDITING_PACKAGES, PAYMENT_TEST_PACKAGE_SLUG } from "./subscriptions";

describe("non-video public page search-intent metadata", () => {
  it("keeps titles, descriptions, and focus keywords unique across all non-video pages", () => {
    const publicPackages = ALL_EDITING_PACKAGES.filter((pkg) => pkg.slug !== PAYMENT_TEST_PACKAGE_SLUG);
    const singleCatalog = getPricingCatalogMeta(publicPackages, "single");
    const monthlyCatalog = getPricingCatalogMeta(publicPackages, "monthly");

    const entries: Array<{ path: string; title: string; description: string; focusKeyword: string }> = [
      ...Object.entries(PUBLIC_PAGE_META).map(([path, meta]) => ({
        path,
        title: meta.title,
        description: meta.description,
        focusKeyword: meta.focusKeyword,
      })),
      ...SERVICE_PAGES.map((service) => ({
        path: `/services/${service.slug}`,
        title: service.metaTitle,
        description: service.description,
        focusKeyword: service.focusKeyword ?? service.title.toLowerCase(),
      })),
      ...BLOG_POSTS.map((post) => ({
        path: `/blog/${post.slug}`,
        title: post.seoTitle,
        description: post.description,
        focusKeyword: post.primaryKeyword,
      })),
      {
        path: "/pricing",
        title: singleCatalog.title,
        description: singleCatalog.description,
        focusKeyword: "video editing pricing",
      },
      {
        path: "/pricing/monthly-packages",
        title: monthlyCatalog.title,
        description: monthlyCatalog.description,
        focusKeyword: "monthly video editing retainer",
      },
      ...publicPackages.map((pkg) => ({
        path: `/pricing/${pkg.slug}`,
        title: getPackageSeoTitle(pkg),
        description: getPackageSeoDescription(pkg),
        focusKeyword: getPackageFocusKeyword(pkg),
      })),
    ];

    const coveredPaths = new Set(entries.map((entry) => entry.path));
    for (const path of PUBLIC_PAGE_PATHS) {
      expect(coveredPaths.has(path)).toBe(true);
    }

    const titles = entries.map((entry) => entry.title.toLowerCase());
    const descriptions = entries.map((entry) => entry.description.toLowerCase());
    const keywords = entries.map((entry) => entry.focusKeyword.toLowerCase());

    expect(new Set(titles).size).toBe(entries.length);
    expect(new Set(descriptions).size).toBe(entries.length);
    expect(new Set(keywords).size).toBe(entries.length);

    for (const entry of entries) {
      expect(entry.title.length, `${entry.path} title too long: ${entry.title}`).toBeLessThanOrEqual(65);
      expect(entry.description.length, `${entry.path} desc too short: ${entry.description}`).toBeGreaterThanOrEqual(110);
      expect(entry.description.length, `${entry.path} desc too long: ${entry.description}`).toBeLessThanOrEqual(160);

      const score = evaluateSeoContentScore({
        path: entry.path,
        title: entry.title,
        description: entry.description,
        focusKeyword: entry.focusKeyword,
        canonicalUrl: `https://edicut.com${entry.path === "/" ? "/" : entry.path}`,
        indexable: true,
        socialTitle: entry.title,
        socialDescription: entry.description,
        socialImageUrl: "https://edicut.com/images/edicut-homepage-share-2026.png",
      });
      expect(score.score, `${entry.path} score ${score.score}`).toBeGreaterThanOrEqual(80);
    }
  });
});
