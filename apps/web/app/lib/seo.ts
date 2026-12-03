import type { MetaDescriptor } from "react-router";
import { DEFAULT_CONTACT_EMAIL } from "./contact-email";
import { PUBLIC_PAGE_PATHS } from "./public-pages";
import { getLegacyPricingRedirectPath } from "./pricing-slugs";
import { isPortfolioVideoSeoPath } from "./portfolio-video-seo";
import { PAYMENT_TEST_PACKAGE_SLUG } from "./subscriptions";

export const DEFAULT_SEO_TITLE = "YouTube & Short-Form Video Editing Service | EdiCut";
export const DEFAULT_SEO_DESCRIPTION =
  "Hire a YouTube editor, Instagram Reels & short video editing service. Done-for-you video editing with a free thumbnail and 14-day refund guarantee.";
export const DEFAULT_PUBLIC_SITE_ORIGIN = "https://edicut.com";
export const SOCIAL_PREVIEW_IMAGE_PATH = "/images/edicut-homepage-share-2026.png";

export type SeoRouteArgs = {
  location: { pathname: string };
  matches: ReadonlyArray<{ id: string; loaderData?: unknown }>;
  error?: unknown;
};

type SeoPageContext = {
  appUrl?: string;
  pathname?: string;
  crawlingEnabled?: boolean;
  maintenanceModeEnabled?: boolean;
  titleTemplate?: string;
  defaultDescription?: string;
  pageOverride?: SeoMetaPageOverride | null;
};

export type SeoMetaPageOverride = {
  title?: string;
  description?: string;
  canonicalPath?: string;
  socialImageUrl?: string;
  socialTitle?: string;
  socialDescription?: string;
  indexable?: boolean;
};

const INDEXABLE_PUBLIC_PATHS = new Set(PUBLIC_PAGE_PATHS);

export function normalizePublicPath(pathname: string) {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized || "/";
}

export function getCanonicalSiteOrigin(_appUrl?: string) {
  return DEFAULT_PUBLIC_SITE_ORIGIN;
}

export function isProductionSiteUrl(appUrl?: string) {
  if (!appUrl) return false;

  try {
    const url = new URL(appUrl);
    const hostname = url.hostname.toLowerCase();
    return url.protocol === "https:" && (hostname === "edicut.com" || hostname === "www.edicut.com");
  } catch {
    return false;
  }
}

export function isLocalSiteUrl(appUrl?: string) {
  if (!appUrl) return false;

  try {
    return isLocalHostname(new URL(appUrl).hostname);
  } catch {
    return true;
  }
}

export function getCanonicalUrl(appUrl: string | undefined, pathname: string) {
  return new URL(normalizePublicPath(pathname), `${getCanonicalSiteOrigin(appUrl)}/`).toString();
}

export function isIndexablePublicPath(pathname: string) {
  const normalized = normalizePublicPath(pathname);
  if (normalized.startsWith("/pricing/") && getLegacyPricingRedirectPath(normalized.slice("/pricing/".length))) return false;
  if (normalized === `/pricing/${PAYMENT_TEST_PACKAGE_SLUG}`) return false;
  return INDEXABLE_PUBLIC_PATHS.has(normalized)
    || isPortfolioVideoSeoPath(normalized)
    || /^\/pricing\/[a-z0-9-]{1,100}$/.test(normalized);
}

export function shouldIndexPage({
  pathname,
  crawlingEnabled,
  maintenanceModeEnabled,
  appUrl,
}: {
  pathname: string;
  crawlingEnabled: boolean;
  maintenanceModeEnabled: boolean;
  appUrl?: string;
}) {
  return crawlingEnabled && !maintenanceModeEnabled && isProductionSiteUrl(appUrl) && isIndexablePublicPath(pathname);
}

export function createPageMeta(title: string, description: string, context: SeoPageContext = {}): MetaDescriptor[] {
  const appUrl = context.appUrl;
  const pageOverride = context.pageOverride;
  const pageTitle = pageOverride?.title?.trim() || applySeoTitleTemplate(title, context.titleTemplate);
  const pageDescription = pageOverride?.description?.trim() || description || context.defaultDescription || DEFAULT_SEO_DESCRIPTION;
  const canonicalPath = pageOverride?.canonicalPath || context.pathname || "/";
  const canonicalUrl = getCanonicalUrl(appUrl, canonicalPath);
  const canIndexBySitePolicy = shouldIndexPage({
    pathname: context.pathname ?? "/",
    crawlingEnabled: context.crawlingEnabled ?? true,
    maintenanceModeEnabled: context.maintenanceModeEnabled ?? false,
    appUrl,
  })
    && pageOverride?.indexable !== false;
  const robots = canIndexBySitePolicy ? "index, follow" : "noindex, nofollow, noarchive";
  const socialTitle = pageOverride?.socialTitle?.trim() || pageTitle;
  const socialDescription = pageOverride?.socialDescription?.trim() || pageDescription;
  const socialImageUrl = getSafeSocialImageUrl(pageOverride?.socialImageUrl, appUrl);

  const metadata: MetaDescriptor[] = [
    { title: pageTitle },
    { name: "description", content: pageDescription },
    { name: "robots", content: robots },
    { tagName: "link", rel: "canonical", href: canonicalUrl },
    { property: "og:site_name", content: "EdiCut" },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonicalUrl },
    { property: "og:title", content: socialTitle },
    { property: "og:description", content: socialDescription },
    { property: "og:image", content: socialImageUrl },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: pageOverride?.socialImageUrl ? "EdiCut social preview image." : `${socialTitle} — EdiCut` },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: socialImageUrl },
    { name: "twitter:title", content: socialTitle },
    { name: "twitter:description", content: socialDescription },
  ];

  if (canIndexBySitePolicy) {
    metadata.push({ name: "googlebot", content: "max-image-preview:large, max-video-preview:-1" });
    // Use the same resolved metadata as the canonical and search snippet. Do
    // not describe a duplicate URL or a private/error page as a public entity.
    if (normalizePublicPath(canonicalPath) === normalizePublicPath(context.pathname ?? "/")) {
      metadata.push({ "script:ld+json": createWebPageStructuredData(canonicalUrl, pageTitle, pageDescription) });
    }
  }
  return metadata;
}

export function createWebPageStructuredData(url: string, name: string, description: string) {
  const pathname = new URL(url).pathname;
  const pageType = pathname === "/contact" ? "ContactPage"
    : pathname === "/why-hire-us" ? "AboutPage"
      : ["/services", "/pricing", "/pricing/monthly-packages", "/portfolio", "/blog"].includes(pathname) ? "CollectionPage" : "WebPage";
  return {
    "@context": "https://schema.org",
    "@type": pageType,
    "@id": url,
    url,
    name,
    description,
    inLanguage: "en",
    isPartOf: { "@id": `${DEFAULT_PUBLIC_SITE_ORIGIN}/#website` },
    publisher: { "@id": `${DEFAULT_PUBLIC_SITE_ORIGIN}/#organization` },
  };
}

export function applySeoTitleTemplate(title: string, template?: string) {
  const fallbackTemplate = "%s | EdiCut";
  const selectedTemplate = template?.trim() || fallbackTemplate;
  if (!selectedTemplate.includes("%s")) return title;

  // The default template must not duplicate the EdiCut brand already present in
  // most route titles. Custom templates replace an existing leading/trailing
  // brand marker before formatting so changing the template remains useful.
  if (selectedTemplate === fallbackTemplate && /\bedicut\b/i.test(title)) return title;
  const baseTitle = selectedTemplate === fallbackTemplate
    ? title
    : title
      .replace(/^\s*EdiCut\s*[|:]\s*/i, "")
      .replace(/\s*[|:]\s*EdiCut\s*$/i, "")
      .trim();
  return selectedTemplate.replace("%s", baseTitle || title).trim();
}

export function getSafeSocialImageUrl(value: string | undefined, appUrl?: string) {
  const fallback = `${getCanonicalSiteOrigin(appUrl)}${SOCIAL_PREVIEW_IMAGE_PATH}`;
  if (!value) return fallback;
  try {
    const url = new URL(value, `${getCanonicalSiteOrigin(appUrl)}/`);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) {
      return fallback;
    }
    return url.toString();
  } catch {
    return fallback;
  }
}

export function createRouteMeta(args: SeoRouteArgs, title: string, description: string) {
  const rootData = args.matches.find((match) => match.id === "root")?.loaderData as {
    appUrl?: string;
    searchCrawlingEnabled?: boolean;
    maintenanceModeEnabled?: boolean;
    seoTitleTemplate?: string;
    seoDefaultDescription?: string;
    seoPageOverride?: SeoMetaPageOverride | null;
  } | undefined;

  return createPageMeta(title, description, {
    appUrl: rootData?.appUrl,
    pathname: args.location.pathname,
    crawlingEnabled: rootData?.searchCrawlingEnabled !== false && args.error == null,
    maintenanceModeEnabled: rootData?.maintenanceModeEnabled === true,
    titleTemplate: rootData?.seoTitleTemplate,
    defaultDescription: rootData?.seoDefaultDescription,
    pageOverride: rootData?.seoPageOverride,
  });
}

export type GeoStructuredEntityInput = {
  brandSummary?: string;
  knowsAbout?: readonly string[];
  areaServed?: string;
  sameAs?: readonly string[];
};

const DEFAULT_ORGANIZATION_SAME_AS = [
  "https://www.facebook.com/edicut.media",
  "https://www.tiktok.com/@edicut.studio",
  "https://www.youtube.com/@EdiCut-studio",
  "https://www.linkedin.com/company/edicut-studio/",
] as const;

export function createSiteStructuredData(appUrl?: string, geoEntity?: GeoStructuredEntityInput | null) {
  const origin = getCanonicalSiteOrigin(appUrl);
  const sameAs = geoEntity?.sameAs && geoEntity.sameAs.length > 0
    ? [...geoEntity.sameAs]
    : [...DEFAULT_ORGANIZATION_SAME_AS];
  const knowsAbout = geoEntity?.knowsAbout && geoEntity.knowsAbout.length > 0
    ? [...geoEntity.knowsAbout]
    : undefined;
  const areaServed = geoEntity?.areaServed?.trim() || undefined;
  const description = geoEntity?.brandSummary?.trim() || DEFAULT_SEO_DESCRIPTION;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "EdiCut",
        alternateName: "edicut.com",
        url: `${origin}/`,
        logo: `${origin}/icons/edicut-logo.svg`,
        description,
        email: DEFAULT_CONTACT_EMAIL,
        sameAs,
        ...(knowsAbout ? { knowsAbout } : {}),
        ...(areaServed ? { areaServed } : {}),
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: DEFAULT_CONTACT_EMAIL,
          url: `${origin}/contact`,
          availableLanguage: "English",
        },
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "EdiCut",
        alternateName: "edicut.com",
        url: `${origin}/`,
        publisher: { "@id": `${origin}/#organization` },
        inLanguage: "en",
      },
    ],
  };
}

export function createFaqStructuredData(faqs: readonly { question: string; answer: string }[]) {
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

export function createBreadcrumbStructuredData(
  items: readonly { name: string; path: string }[],
  appUrl?: string,
) {
  const origin = getCanonicalSiteOrigin(appUrl);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: getCanonicalUrl(origin, item.path),
    })),
  };
}

export function createHowToStructuredData({
  name,
  description,
  steps,
  totalTime,
}: {
  name: string;
  description: string;
  steps: readonly { name: string; text: string }[];
  totalTime?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name,
    description,
    ...(totalTime ? { totalTime } : {}),
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  };
}

export function isCanonicalIndexableMeta(metadata: MetaDescriptor[], canonicalPath: string, appUrl?: string) {
  const expectedCanonical = getCanonicalUrl(appUrl, canonicalPath);
  return metadata.some((item) => "name" in item && item.name === "robots" && item.content === "index, follow")
    && metadata.some((item) => "tagName" in item && item.tagName === "link" && item.rel === "canonical" && item.href === expectedCanonical);
}

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function isLocalHostname(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1" || host === "[::1]" || host.endsWith(".localhost");
}
