import { describe, expect, it } from "vitest";
import { filterIndexableSitemapPaths, createPortfolioVideoSitemapEntry } from "./sitemap";
import { defaultPortfolioSections } from "../lib/portfolio-demo";
import { getPortfolioVideoSeo } from "../lib/portfolio-video-seo";

describe("SEO-managed sitemap entries", () => {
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
    expect(entry).toContain("<video:duration>69</video:duration>");
    expect(entry).toContain("Talking Head Video Editing");
  });
});
