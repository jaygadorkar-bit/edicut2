import { describe, expect, it } from "vitest";
import { ALL_EDITING_PACKAGES, formatPackagePrice, getCatalogPackage, getFinishedLengthLimitSeconds, getHiddenCheckoutPackage, getPackageIndex, getCheckoutUrl, getProjectFulfillmentPackage, parsePackagePrice, PAYMENT_TEST_PACKAGE, PAYMENT_TEST_PACKAGE_SLUG, REQUIRED_PACKAGE_STAFFING, SHORT_FORM_PACKAGE_SLUG, SINGLE_VIDEO_PACKAGES, SUBSCRIPTION_PACKAGES } from "./subscriptions";

describe("editing package catalog", () => {
  it("contains three one-time video edits and three monthly packages", () => {
    expect(ALL_EDITING_PACKAGES).toHaveLength(6);
    expect(SINGLE_VIDEO_PACKAGES).toHaveLength(3);
    expect(SUBSCRIPTION_PACKAGES).toHaveLength(3);
    expect(SUBSCRIPTION_PACKAGES.map((item) => item.name)).toEqual(["Essential", "Pro", "Max"]);
    expect(new Set(ALL_EDITING_PACKAGES.map((item) => item.slug)).size).toBe(6);
    expect(SUBSCRIPTION_PACKAGES.map((item) => [item.editingHoursPerMonth, item.editingHoursPerWorkday, item.workingDaysPerMonth])).toEqual([[96, 4, 24], [192, 8, 24], [384, 16, 24]]);
    expect(SUBSCRIPTION_PACKAGES.map((item) => item.estimatedVideosPerMonth)).toEqual([{ minimum: 4, maximum: 6 }, { minimum: 8, maximum: 12 }, { minimum: 16, maximum: 24 }]);
    expect(ALL_EDITING_PACKAGES.every((item) => item.revisionRounds >= 2)).toBe(true);
    expect(ALL_EDITING_PACKAGES.map((item) => item.basePrice)).toEqual([1719.2, 720, 1440, 20, 80, 200]);
    expect(SUBSCRIPTION_PACKAGES.map((item) => [item.basePrice, item.regularPrice, item.saleDiscountPercent])).toEqual([
      [1719.2, 2149, 20], [720, 900, 20], [1440, 1800, 20],
    ]);
    expect(SINGLE_VIDEO_PACKAGES.map((item) => item.slug)).toEqual([SHORT_FORM_PACKAGE_SLUG, "single-creator", "single-feature"]);
    expect(SINGLE_VIDEO_PACKAGES[0]).toMatchObject({ name: "Short-form Video", finishedLength: "Up to 60 seconds", maxFinishedSeconds: 60, rawFootageLimit: "Up to 15 minutes", revisionRounds: 2, basePrice: 20, regularPrice: 25, saleDiscountPercent: 20 });
    expect(getFinishedLengthLimitSeconds(SINGLE_VIDEO_PACKAGES[0]!)).toBe(60);
    expect(getFinishedLengthLimitSeconds(SINGLE_VIDEO_PACKAGES[1]!)).toBe(8 * 60);
    expect(getProjectFulfillmentPackage("single-studio")).toMatchObject({ name: "Studio Video", basePrice: 179, maxFinishedSeconds: 900 });
    expect(SINGLE_VIDEO_PACKAGES[1]).toMatchObject({ basePrice: 80, regularPrice: 100, saleDiscountPercent: 20 });
    expect(SINGLE_VIDEO_PACKAGES[2]).toMatchObject({ name: "Feature Video", finishedLength: "Up to 30 minutes", rawFootageLimit: "Up to 240 minutes", revisionRounds: 3, basePrice: 200, regularPrice: 250, saleDiscountPercent: 20 });
  });

  it("includes the plan-specific editor count and project manager in every offer", () => {
    for (const pack of ALL_EDITING_PACKAGES) {
      expect(pack.features).toEqual(expect.arrayContaining([...REQUIRED_PACKAGE_STAFFING]));
      expect(pack.deliverables).toEqual(expect.arrayContaining([...REQUIRED_PACKAGE_STAFFING]));
      expect(pack.revisionRounds).toBeGreaterThanOrEqual(2);
    }
    for (const pack of SUBSCRIPTION_PACKAGES.slice(0, 2)) {
      expect(pack.features).toContain("One dedicated video editor");
      expect(pack.features).not.toContain("Two dedicated video editors");
    }
    for (const pack of [SUBSCRIPTION_PACKAGES[2]!, ...SINGLE_VIDEO_PACKAGES]) {
      expect(pack.features).toContain("Two dedicated video editors");
    }
    expect(SUBSCRIPTION_PACKAGES.slice(0, 2).every((pack) => !pack.features.some((feature) => /revision rounds?/i.test(feature)))).toBe(true);
  });

  it("parses whole-dollar package prices without accepting malformed grouping", () => {
    expect(parsePackagePrice("$1,549")).toBe(1549);
    expect(parsePackagePrice("109")).toBe(109);
    expect(parsePackagePrice("1,,549")).toBeNull();
    expect(parsePackagePrice("$12.50")).toBeNull();
  });

  it("calculates sale prices to exact cents", () => {
    expect(SINGLE_VIDEO_PACKAGES.map((item) => item.regularPrice && item.basePrice)).toEqual([20, 80, 200]);
    expect(SUBSCRIPTION_PACKAGES.map((item) => item.basePrice)).toEqual([1719.2, 720, 1440]);
    expect(formatPackagePrice(20)).toBe("$20");
    expect(formatPackagePrice(200)).toBe("$200");
    expect(formatPackagePrice(2519.2)).toBe("$2,519.20");
  });
});

describe("getPackageIndex", () => {
  it("uses the current active package ordering", () => {
    const packages = [{ slug: "creator-pro" }, { slug: "creator" }, { slug: "creator-plus" }];

    expect(getPackageIndex("creator-pro", packages)).toBe(0);
    expect(getPackageIndex("creator", packages)).toBe(1);
  });

  it("returns -1 for an unknown package instead of selecting the first package", () => {
    expect(getPackageIndex("not-a-package", [{ slug: "creator" }])).toBe(-1);
  });
});

describe("getCheckoutUrl affiliate attribution", () => {
  it("preserves a normalized affiliate code and selected coverage", () => {
    expect(getCheckoutUrl(SUBSCRIPTION_PACKAGES[0], {
      runtime: true,
      affiliateCode: "  jay-ga  ",
    })).toBe("/checkout/creator?runtime=1&ref=JAY-GA");
  });

  it("ignores invalid affiliate codes", () => {
    expect(getCheckoutUrl(SUBSCRIPTION_PACKAGES[0], { affiliateCode: "bad code" })).toBe("/checkout/creator");
  });
});

describe("hidden payment gateway test package", () => {
  it("provides a $1 checkout-only package excluded from the public catalog and project fulfillment", () => {
    expect(PAYMENT_TEST_PACKAGE).toMatchObject({
      packageType: "single",
      slug: PAYMENT_TEST_PACKAGE_SLUG,
      basePrice: 1,
    });
    expect(ALL_EDITING_PACKAGES.some((item) => item.slug === PAYMENT_TEST_PACKAGE_SLUG)).toBe(false);
    expect(getCatalogPackage(PAYMENT_TEST_PACKAGE_SLUG)).toBeUndefined();
    expect(getProjectFulfillmentPackage(PAYMENT_TEST_PACKAGE_SLUG)).toBeUndefined();
    expect(getHiddenCheckoutPackage(PAYMENT_TEST_PACKAGE_SLUG)).toEqual(PAYMENT_TEST_PACKAGE);
    expect(getHiddenCheckoutPackage("creator")).toBeUndefined();
  });
});
