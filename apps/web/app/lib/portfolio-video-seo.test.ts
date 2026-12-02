import { describe, expect, it } from "vitest";
import { defaultPortfolioSections } from "./portfolio-demo";
import { getPortfolioVideoSeo, isPortfolioVideoSeoPath, PORTFOLIO_VIDEO_SEO_IDS } from "./portfolio-video-seo";
import { createPortfolioVideoStructuredData, meta as createPortfolioVideoMeta } from "../routes/portfolio-video";

describe("portfolio video search metadata", () => {
  it("has verified publish dates and runtimes for every featured video", () => {
    const videos = defaultPortfolioSections.flatMap((section) => section.videos.map((video) => ({ section, video })));
    expect(videos).toHaveLength(39);
    expect(PORTFOLIO_VIDEO_SEO_IDS).toHaveLength(videos.length);

    for (const { section, video } of videos) {
      const seo = getPortfolioVideoSeo(video, section);
      expect(seo).not.toBeNull();
      expect(seo?.uploadDate).toMatch(/^2026-07-\d{2}T\d{2}:\d{2}:\d{2}-07:00$/);
      expect(seo?.durationSeconds).toBeGreaterThan(0);
      expect(seo?.description).toContain("edited by EdiCut Team");
      expect(seo?.path).toBe(`/portfolio/video/${video.youtubeId}`);
      expect(isPortfolioVideoSeoPath(seo!.path)).toBe(true);

      const structuredData = createPortfolioVideoStructuredData(video, section, seo!);
      const videoObject = structuredData["@graph"][0];
      expect(videoObject).toMatchObject({
        "@type": "VideoObject",
        name: video.title,
        uploadDate: seo?.uploadDate,
        duration: seo?.duration,
        contentUrl: video.videoUrl,
        contributor: { "@type": "Organization", name: "EdiCut Team" },
        sameAs: `https://www.youtube.com/watch?v=${video.youtubeId}`,
      });

      const metadata = createPortfolioVideoMeta({
        loaderData: { video, section, seo: seo! },
        location: { pathname: seo!.path },
        matches: [{ id: "root", loaderData: { appUrl: "https://edicut.com", searchCrawlingEnabled: true } }],
      } as Parameters<typeof createPortfolioVideoMeta>[0]);
      expect(metadata).toContainEqual({ property: "og:type", content: "video.other" });
      expect(metadata).toContainEqual({ property: "og:video", content: video.videoUrl });
      const jsonLd = metadata
        .filter((item) => "script:ld+json" in item)
        .map((item) => item["script:ld+json"] as { "@type"?: string; "@graph"?: Array<{ "@type"?: string }> });
      expect(jsonLd.some((item) => item["@type"] === "VideoObject" || item["@graph"]?.some((entity) => entity["@type"] === "VideoObject"))).toBe(true);
    }
  });

  it("does not index unknown IDs or a sample moved to a different section", () => {
    const section = defaultPortfolioSections[0];
    const video = section.videos[0];
    expect(isPortfolioVideoSeoPath("/portfolio/video/constructor")).toBe(false);
    expect(getPortfolioVideoSeo(video, { slug: "podcast" })).toBeNull();
    expect(getPortfolioVideoSeo({ ...video, videoUrl: "https://example.com/video.mp4" }, section)).toBeNull();
  });
});
