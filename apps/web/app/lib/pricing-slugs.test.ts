import { describe, expect, it } from "vitest";
import { getLegacyPricingRedirectPath, canonicalPricingPackageSlug } from "./pricing-slugs";

describe("legacy pricing URL redirects", () => {
  it.each([
    ["basic", "/pricing/creator"],
    ["medium", "/pricing/creator-plus"],
    ["pro", "/pricing/creator-pro"],
    ["single-short", "/pricing/short-form-video-editing"],
    ["single-studio", "/pricing"],
  ])("maps retired package slug %s to its active destination", (slug, destination) => {
    expect(getLegacyPricingRedirectPath(slug)).toBe(destination);
  });

  it("normalizes URL slug casing and leaves current package slugs alone", () => {
    expect(getLegacyPricingRedirectPath("Single-Studio")).toBe("/pricing");
    expect(getLegacyPricingRedirectPath("creator")).toBeNull();
    expect(canonicalPricingPackageSlug("pro")).toBe("creator-pro");
  });
});
