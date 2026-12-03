import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { filterIndexableSitemapPaths, createPortfolioVideoSitemapEntry, loader } from "./sitemap";
import { defaultPortfolioSections } from "../lib/portfolio-demo";
import { getPortfolioVideoSeo } from "../lib/portfolio-video-seo";

vi.mock("../integrations/supabase/client.server", () => ({ getSupabaseClient: () => ({}) }));
vi.mock("../lib/site-settings.server", () => ({
  getSiteSettingsSnapshot: async () => ({ searchCrawlingEnabled: true, maintenanceModeEnabled: false }),
}));
vi.mock("../lib/seo-admin.server", () => ({ getSeoAdminSettings: async () => ({ pageOverrides: [], redirects: [] }) }));
vi.mock("../lib/pricing.server", () => ({
  getPricingPackages: async () => [{ slug: "single-starter" }],
  publicPricingPackages: (packages: unknown[]) => packages,
}));
vi.mock("../lib/portfolio.server", () => ({
  getPortfolioSections: async () => [],
  publicPortfolioSections: (sections: unknown[]) => sections,
}));

describe("SEO-managed sitemap entries", () => {
  it("uses recorded article dates and omits lastmod for undated pages and packages", async () => {
    const url = new URL("https://edicut.com/sitemap.xml");
    const request = new Request(url);
    const context = Object.assign(new RouterContextProvider(), { env: { APP_URL: url.origin } });
    const response = await loader({ request, context, params: {}, url, pattern: "/sitemap.xml" });
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml).toContain("<loc>https://edicut.com/</loc></url>");
    expect(xml).toContain("<loc>https://edicut.com/pricing/single-starter</loc></url>");
    expect(xml).toContain("<loc>https://edicut.com/blog/video-podcast-editing-checklist</loc><lastmod>2026-10-23</lastmod>");
  });

  it("omits no-index pages, non-canonical aliases, and enabled redirect sources", () => {
    const paths = ["/", "/contact", "/faq", "/terms", "/contact"];
    const filtered = filterIndexableSitemapPaths(paths, {
      pageOverrides: [
        { path: "/faq", indexable: false },
        { path: "/terms", canonicalPath: "/privacy" },
      ],
      redirects: [
        { from: "/contact", to: "/services", status: 301, enabled: true },
        { from: "/terms", to: "/privacy", status: 302, enabled: false },
      ],
    });

    expect(filtered).toEqual(["/"]);
  });

  it("keeps canonical pages with paused redirects", () => {
    expect(filterIndexableSitemapPaths(["/contact", "/faq"], {
      pageOverrides: [{ path: "/faq", indexable: true }],
      redirects: [{ from: "/contact", to: "/services", status: 302, enabled: false }],
    })).toEqual(["/contact", "/faq"]);
  });

  it("adds escaped video details to video sitemap entries", () => {
    const section = defaultPortfolioSections[0];
    const video = section.videos[0];
    const seo = getPortfolioVideoSeo(video, section);
    expect(seo).not.toBeNull();
    const entry = createPortfolioVideoSitemapEntry("https://edicut.com/portfolio/video/_GHgzUHB25Y", seo!);

    expect(entry).toContain("<video:content_loc>https://res.cloudinary.com/");
    expect(entry).toContain("<video:publication_date>2026-07-28T12:21:14-07:00</video:publication_date>");
    expect(entry).not.toContain("<lastmod>");
    expect(entry).toContain("<video:duration>69</video:duration>");
    expect(entry).toContain("Talking Head Video Editing");
  });
});
