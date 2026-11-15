import { formatPackagePrice, type EditingPackage } from "./subscriptions";

export type PricingCatalogKind = "single" | "monthly";

export function createPricingFaqStructuredData(faqs: readonly { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

export function getPricingCatalogMeta(packages: readonly EditingPackage[], kind: PricingCatalogKind) {
  const scopedPackages = packages.filter((item) => item.packageType === kind);
  const lowestPrice = Math.min(...scopedPackages.map((item) => item.basePrice));
  const priceLabel = Number.isFinite(lowestPrice) ? formatPackagePrice(lowestPrice) : "";

  if (!scopedPackages.length) {
    return kind === "monthly"
      ? { title: "Monthly Video Editing Packages | EdiCut", description: "Compare EdiCut monthly video editing capacity, scope, and current plan availability for YouTube, podcasts, and short-form video." }
      : { title: "Video Editing Pricing & Packages | EdiCut", description: "Compare current video editing prices, scope, revisions, and turnaround for YouTube, Reels, TikTok, and Shorts." };
  }

  if (kind === "monthly") {
    return {
      title: `Monthly Video Editing from ${priceLabel}/mo | EdiCut`,
      description: `Monthly YouTube and short-form video editing from ${priceLabel}/mo. Compare reserved hours, video capacity, editors, free thumbnails, and a 14-day refund.`,
    };
  }

  return {
    title: `Video Editing Pricing from ${priceLabel}/Video | EdiCut`,
    description: `Reels, TikTok, and YouTube Shorts editing from ${priceLabel}/video, with a free thumbnail, 48-hour first cut, and 14-day refund guarantee.`,
  };
}

export function createPricingCatalogStructuredData(
  packages: readonly EditingPackage[],
  kind: PricingCatalogKind,
  canonicalUrl: string,
) {
  const scopedPackages = packages.filter((item) => item.packageType === kind);
  if (!scopedPackages.length) return null;

  const prices = scopedPackages.map((item) => item.basePrice);
  const serviceName = kind === "monthly" ? "Monthly video editing packages" : "Video editing packages";
  const offers = scopedPackages.map((item) => ({
    "@type": "Offer",
    name: item.name,
    price: item.basePrice,
    priceCurrency: "USD",
    ...(kind === "monthly"
      ? { priceSpecification: { "@type": "UnitPriceSpecification", price: item.basePrice, priceCurrency: "USD", unitText: "month" } }
      : {}),
    url: new URL(`/pricing/${item.slug}`, canonicalUrl).toString(),
    availability: "https://schema.org/InStock",
  }));

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: serviceName,
    serviceType: kind === "monthly" ? "Monthly video editing" : "Single video editing",
    provider: { "@id": "https://edicut.com/#organization" },
    offers: {
      "@type": "AggregateOffer",
      url: canonicalUrl,
      priceCurrency: "USD",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: offers.length,
      offers,
    },
  };
}
