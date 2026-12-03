import { PACKAGE_PROMO_VIDEO } from "./package-promo";
import { getCanonicalSiteOrigin } from "./seo";
import { formatPackagePrice, formatVideoRange, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "./subscriptions";

export function getPackageSeoTitle(pack: EditingPackage) {
  if (pack.slug === SHORT_FORM_PACKAGE_SLUG) {
    return `Short-Form Video Editing Package from ${formatPackagePrice(pack.basePrice)} | EdiCut`;
  }
  return pack.packageType === "monthly"
    ? `${pack.name} Monthly Video Editing Plan (${pack.editingHoursPerMonth}h/mo) | EdiCut`
    : `${pack.name} Editing Package from ${formatPackagePrice(pack.basePrice)} | EdiCut`;
}

export function getPackageFocusKeyword(pack: EditingPackage) {
  if (pack.slug === SHORT_FORM_PACKAGE_SLUG) return "short-form video editing package";
  const normalizedName = pack.name.toLocaleLowerCase();
  if (pack.packageType === "monthly") return `${normalizedName} monthly video editing plan`;
  return normalizedName.endsWith("video")
    ? `${normalizedName} editing package`
    : `${normalizedName} video editing package`;
}

export function getPackageSeoDescription(pack: EditingPackage) {
  if (pack.packageType === "monthly") {
    return `${pack.name} monthly video editing plan: ${pack.editingHoursPerMonth} editing hours (${formatVideoRange(pack.estimatedVideosPerMonth)} videos) from ${formatPackagePrice(pack.basePrice)}/month, with dedicated editors and thumbnails.`;
  }
  if (pack.slug === SHORT_FORM_PACKAGE_SLUG) {
    return `Order a single short-form video edit for Reels, TikTok, or Shorts from ${formatPackagePrice(pack.basePrice)}. Up to 60 seconds, captions, free thumbnail, and ${pack.revisionRounds} revisions.`;
  }
  return `Book the ${pack.name} editing package (${pack.finishedLength.toLowerCase()} cut from ${pack.rawFootageLimit.toLowerCase()} footage) from ${formatPackagePrice(pack.basePrice)}, with ${pack.revisionRounds} revisions and a thumbnail.`;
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
