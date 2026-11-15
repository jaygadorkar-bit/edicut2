import { describe, expect, it } from "vitest";
import { ALL_EDITING_PACKAGES } from "./subscriptions";
import { createPricingCatalogStructuredData, createPricingFaqStructuredData, getPricingCatalogMeta } from "./pricing-seo";
import { PRICING_FAQS } from "./pricing-faq";

describe("pricing catalog SEO", () => {
  it("uses current single-video prices and concise, format-specific metadata", () => {
    const meta = getPricingCatalogMeta(ALL_EDITING_PACKAGES, "single");

    expect(meta.title).toContain("$20");
    expect(meta.title.length).toBeLessThanOrEqual(60);
    expect(meta.description).toMatch(/Reels, TikTok, and YouTube Shorts/);
    expect(meta.description.length).toBeLessThanOrEqual(155);
  });

  it("uses current monthly price anchors and fits the search snippet length", () => {
    const meta = getPricingCatalogMeta(ALL_EDITING_PACKAGES, "monthly");

    expect(meta.title).toContain("Monthly Video Editing");
    expect(meta.title).toContain("/mo");
    expect(meta.title.length).toBeLessThanOrEqual(60);
    expect(meta.description).toContain("reserved hours");
    expect(meta.description.length).toBeLessThanOrEqual(155);
  });

  it("limits aggregate offers to the visible package type and uses configured catalog prices", () => {
    const schema = createPricingCatalogStructuredData(ALL_EDITING_PACKAGES, "monthly", "https://edicut.com/pricing/monthly-packages");

    expect(schema).toMatchObject({
      "@type": "Service",
      serviceType: "Monthly video editing",
      offers: { "@type": "AggregateOffer", priceCurrency: "USD", offerCount: 3 },
    });
    expect(schema?.offers.lowPrice).toBe(Math.min(...ALL_EDITING_PACKAGES.filter((item) => item.packageType === "monthly").map((item) => item.basePrice)));
    expect(schema?.offers.offers.every((offer) => offer.url.includes("/pricing/") && offer.priceSpecification.priceCurrency === "USD")).toBe(true);
    expect(schema?.offers.offers.every((offer) => typeof offer.price === "number" && offer.priceCurrency === "USD")).toBe(true);
    expect(schema?.offers.offers.every((offer) => offer.priceSpecification.unitText === "month")).toBe(true);
  });

  it("does not create offers for an empty catalog", () => {
    expect(createPricingCatalogStructuredData([], "monthly", "https://edicut.com/pricing/monthly-packages")).toBeNull();
  });

  it("marks up the same six pricing FAQs shown on the page", () => {
    const schema = createPricingFaqStructuredData(PRICING_FAQS);

    expect(schema["@type"]).toBe("FAQPage");
    expect(schema.mainEntity).toHaveLength(6);
    expect(schema.mainEntity[0]).toMatchObject({ "@type": "Question", name: PRICING_FAQS[0].question });
  });
});
