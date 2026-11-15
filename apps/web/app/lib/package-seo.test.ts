import { describe, expect, it } from "vitest";
import { createPackageStructuredData, getPackageSeoDescription, getPackageSeoTitle } from "./package-seo";
import { ALL_EDITING_PACKAGES, SINGLE_VIDEO_PACKAGES, SUBSCRIPTION_PACKAGES } from "./subscriptions";
import { PACKAGE_PROMO_VIDEO } from "./package-promo";
import { serializeJsonLd } from "./seo";

describe("public package SEO", () => {
  it("uses configured checkout prices and monthly units instead of stale catalog prices", () => {
    const pack = { ...SUBSCRIPTION_PACKAGES[0], name: "Custom capacity", basePrice: 1234.56, editingHoursPerMonth: 120 };
    const service = createPackageStructuredData(pack)["@graph"][0];
    expect(service).toMatchObject({
      "@type": "Service",
      offers: { price: 1234.56, priceCurrency: "USD", priceSpecification: {
        price: 1234.56, referenceQuantity: { value: 1, unitText: "month" },
      } },
    });
    expect(getPackageSeoDescription(pack)).toContain("120 editing hours");
    expect(getPackageSeoDescription(pack)).toContain("$1,234.56/month");
    expect(createPackageStructuredData(SINGLE_VIDEO_PACKAGES[0])["@graph"][0].offers).not.toHaveProperty("priceSpecification");
  });

  it("gives every package distinct search copy, breadcrumbs, and the player's actual shared video", () => {
    expect(new Set(ALL_EDITING_PACKAGES.map(getPackageSeoTitle)).size).toBe(ALL_EDITING_PACKAGES.length);
    expect(new Set(ALL_EDITING_PACKAGES.map(getPackageSeoDescription)).size).toBe(ALL_EDITING_PACKAGES.length);
    for (const pack of ALL_EDITING_PACKAGES) {
      const graph = createPackageStructuredData(pack)["@graph"];
      const breadcrumbs = graph[1];
      expect(breadcrumbs).toMatchObject({ itemListElement: [
        { position: 1, item: "https://edicut.com/" },
        { position: 2, item: "https://edicut.com/pricing" },
        { position: 3, item: `https://edicut.com/pricing/${pack.slug}` },
      ] });
      expect(graph[2]).toMatchObject({ "@type": "VideoObject",
        contentUrl: `https://edicut.com${PACKAGE_PROMO_VIDEO.src}`,
        thumbnailUrl: `https://edicut.com${PACKAGE_PROMO_VIDEO.poster}`, duration: "PT45S",
      });
    }
  });

  it("safely serializes administrator-configured package names", () => {
    const serialized = serializeJsonLd(createPackageStructuredData({ ...SINGLE_VIDEO_PACKAGES[0], name: "</script><script>alert(1)</script>" }));
    expect(serialized).not.toContain("</script>");
    expect(JSON.parse(serialized)["@graph"][0].name).toContain("</script>");
  });
});
