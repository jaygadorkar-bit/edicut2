import { PACKAGE_PROMO_VIDEO } from "./package-promo";
import { getCanonicalSiteOrigin } from "./seo";
import { formatPackagePrice, formatVideoRange, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "./subscriptions";

export function getPackageSeoTitle(pack: EditingPackage) {
  if (pack.slug === SHORT_FORM_PACKAGE_SLUG) return "Short-Form Video Editing | Reels, TikTok & Shorts | EdiCut";
  return pack.packageType === "monthly"
    ? `${pack.name} Monthly Video Editing Package | EdiCut`
    : `${pack.name} Editing Package | EdiCut`;
}

export function getPackageSeoDescription(pack: EditingPackage) {
  if (pack.packageType === "monthly") {
    return `${pack.name}: ${pack.editingHoursPerMonth} editing hours per month for ${formatVideoRange(pack.estimatedVideosPerMonth)} estimated videos, from ${formatPackagePrice(pack.basePrice)}/month. Compare scope, revisions, and included thumbnails.`;
  }
  if (pack.slug === SHORT_FORM_PACKAGE_SLUG) {
    return `Get a captioned video edit for Reels, TikTok, or YouTube Shorts from ${formatPackagePrice(pack.basePrice)}. Includes up to 60 seconds, a thumbnail, and ${pack.revisionRounds} revision rounds.`;
  }
  return `${pack.name}: ${pack.finishedLength.toLowerCase()} finished video from ${pack.rawFootageLimit.toLowerCase()} of footage, from ${formatPackagePrice(pack.basePrice)}. Includes ${pack.revisionRounds} revision rounds and a thumbnail.`;
}

export function createPromoVideoStructuredData() {
  const origin = getCanonicalSiteOrigin();
  return {
    "@type": "VideoObject",
    "@id": `${origin}/#editing-workflow-video`,
    name: PACKAGE_PROMO_VIDEO.name,
    description: PACKAGE_PROMO_VIDEO.description,
    thumbnailUrl: `${origin}${PACKAGE_PROMO_VIDEO.poster}`,
    contentUrl: `${origin}${PACKAGE_PROMO_VIDEO.src}`,
    uploadDate: PACKAGE_PROMO_VIDEO.uploadDate,
    duration: PACKAGE_PROMO_VIDEO.duration,
    inLanguage: "en",
    publisher: { "@id": `${origin}/#organization` },
  };
}

export function createPackageStructuredData(pack: EditingPackage) {
  const origin = getCanonicalSiteOrigin();
  const url = `${origin}/pricing/${pack.slug}`;
  const serviceId = `${url}#service`;
  const videoId = createPromoVideoStructuredData()["@id"];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        "@id": serviceId,
        name: pack.packageType === "monthly" ? `${pack.name} monthly video editing` : `${pack.name} editing`,
        serviceType: pack.packageType === "monthly" ? "Monthly video editing" : pack.videoFormat,
        description: getPackageSeoDescription(pack),
        url,
        provider: { "@id": `${origin}/#organization` },
        mainEntityOfPage: { "@id": url },
        offers: {
          "@type": "Offer",
          "@id": `${url}#offer`,
          url,
          priceCurrency: "USD",
          price: pack.basePrice,
          seller: { "@id": `${origin}/#organization` },
          ...(pack.packageType === "monthly" ? {
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: pack.basePrice,
              priceCurrency: "USD",
              referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitText: "month" },
            },
          } : {}),
        },
        subjectOf: { "@id": videoId },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
          { "@type": "ListItem", position: 2, name: "Video editing packages", item: `${origin}/pricing` },
          { "@type": "ListItem", position: 3, name: pack.name, item: url },
        ],
      },
      createPromoVideoStructuredData(),
    ],
  };
}
