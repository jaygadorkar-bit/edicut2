import type { LoaderFunctionArgs } from "react-router";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { getPricingPackages, publicPricingPackages } from "../lib/pricing.server";
import { resolveWebEnv } from "../lib/context.server";
import { escapeXml, getCanonicalSiteOrigin, isProductionSiteUrl, normalizePublicPath } from "../lib/seo";
import { PUBLIC_PAGE_PATHS } from "../lib/public-pages";
import { BLOG_POSTS } from "../lib/blog";
import { getPortfolioVideoSeo } from "../lib/portfolio-video-seo";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { getSiteSettingsSnapshot } from "../lib/site-settings.server";
import { getSeoAdminSettings, type SeoAdminSettings } from "../lib/seo-admin.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context ?? {});
  const [{ searchCrawlingEnabled, maintenanceModeEnabled }, seoSettings] = await Promise.all([
    getSiteSettingsSnapshot(db, context),
    getSeoAdminSettings(db, context),
  ]);
  const appUrl = resolveWebEnv(context).APP_URL;

  if (!searchCrawlingEnabled || maintenanceModeEnabled || !isProductionSiteUrl(appUrl)) {
    return new Response("Sitemap unavailable while indexing is disabled.\n", {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
      },
    });
  }

  const [packages, savedPortfolioSections] = await Promise.all([
    getPricingPackages(db, context).then(publicPricingPackages),
    getPortfolioSections(db, context),
  ]);
  const portfolioVideos = publicPortfolioSections(savedPortfolioSections).flatMap((section) =>
    section.videos.flatMap((video) => {
      const seo = getPortfolioVideoSeo(video, section);
      return seo ? [{ video, section, seo }] : [];
    }),
  );
  const videosByPath = new Map(portfolioVideos.map((item) => [item.seo.path, item]));
  const blogLastModByPath = new Map(BLOG_POSTS.map((post) => [`/blog/${post.slug}`, post.publishedAt]));
  const defaultLastMod = "2026-12-03";
  const origin = getCanonicalSiteOrigin(appUrl);
  const paths = [
    ...PUBLIC_PAGE_PATHS,
    ...packages.map((item) => `/pricing/${item.slug}`),
    ...portfolioVideos.map((item) => item.seo.path),
  ];
  const canonicalPaths = filterIndexableSitemapPaths(paths, seoSettings);
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">',
    ...canonicalPaths.map((path) => {
      const location = escapeXml(new URL(path, `${origin}/`).toString());
      const portfolioVideo = videosByPath.get(path);
      if (!portfolioVideo) {
        const lastmod = blogLastModByPath.get(path) ?? defaultLastMod;
        return `  <url><loc>${location}</loc><lastmod>${escapeXml(lastmod)}</lastmod></url>`;
      }

      return createPortfolioVideoSitemapEntry(location, portfolioVideo.seo);
    }),
    '</urlset>',
    '',
  ].join("\n");

  return new Response(body, {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}

export function createPortfolioVideoSitemapEntry(location: string, seo: NonNullable<ReturnType<typeof getPortfolioVideoSeo>>) {
  const lastmod = seo.uploadDate.slice(0, 10);
  return [
    "  <url>",
    `    <loc>${location}</loc>`,
    `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
    "    <video:video>",
    `      <video:thumbnail_loc>${escapeXml(seo.thumbnailUrl)}</video:thumbnail_loc>`,
    `      <video:title>${escapeXml(seo.title)}</video:title>`,
    `      <video:description>${escapeXml(seo.description)}</video:description>`,
    `      <video:content_loc>${escapeXml(seo.videoUrl)}</video:content_loc>`,
    `      <video:duration>${seo.durationSeconds}</video:duration>`,
    `      <video:publication_date>${escapeXml(seo.uploadDate)}</video:publication_date>`,
    `      <video:category>${escapeXml(seo.category)}</video:category>`,
    "      <video:tag>video editing</video:tag>",
    `      <video:tag>${escapeXml(seo.category)}</video:tag>`,
    "    </video:video>",
    "  </url>",
  ].join("\n");
}

export function filterIndexableSitemapPaths(paths: readonly string[], settings: Pick<SeoAdminSettings, "pageOverrides" | "redirects">) {
  const overridesByPath = new Map(settings.pageOverrides.map((override) => [override.path, override]));
  const activeRedirectSources = new Set(settings.redirects.filter((item) => item.enabled).map((item) => item.from));
  return [...new Set(paths)].filter((path) => {
    const normalized = normalizePublicPath(path);
    const override = overridesByPath.get(normalized);
    return override?.indexable !== false
      && (!override?.canonicalPath || normalizePublicPath(override.canonicalPath) === normalized)
      && !activeRedirectSources.has(normalized);
  });
}
