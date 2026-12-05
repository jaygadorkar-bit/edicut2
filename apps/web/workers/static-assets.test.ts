import { describe, expect, it } from "vitest";
import { PRICING_WORKFLOW_FILM } from "../app/components/site/pricing-workflow-film-content";
import { BLOG_HERO_FILM } from "../app/lib/blog-hero";
import { isImmutableAssetPath, shouldServeStaticAsset, shouldServeStaticPublicPage, withAudioByteRange } from "./static-assets";

describe("Worker static asset routing", () => {
  it("serves the public narrated hero audio through the asset binding", () => {
    const audioPath = "/audio/why-hire-us/edicut-why-hire-us-mix.wav";

    expect(shouldServeStaticAsset("GET", audioPath)).toBe(true);
    expect(shouldServeStaticAsset("HEAD", audioPath)).toBe(true);
  });

  it("keeps non-asset and non-read requests out of the asset binding", () => {
    expect(shouldServeStaticAsset("POST", "/audio/why-hire-us/mix.wav")).toBe(false);
    expect(shouldServeStaticAsset("GET", "/dashboard/projects")).toBe(false);
  });

  it("serves the blog film, audio fallback, poster, and captions through the asset binding", () => {
    for (const path of [BLOG_HERO_FILM.videoSrc, BLOG_HERO_FILM.audioSrc, BLOG_HERO_FILM.posterSrc, BLOG_HERO_FILM.captionsSrc]) {
      expect(shouldServeStaticAsset("GET", path)).toBe(true);
      expect(shouldServeStaticAsset("HEAD", path)).toBe(true);
      expect(shouldServeStaticAsset("POST", path)).toBe(false);
    }
    expect(shouldServeStaticAsset("GET", "/media/blog/private.json")).toBe(false);
    expect(shouldServeStaticAsset("GET", "/media/other/file.mp4")).toBe(false);
  });

  it("serves public artwork, fonts, images, icons, and fingerprinted assets", () => {
    expect(shouldServeStaticAsset("GET", "/artwork/why-hire-us/creator.svg")).toBe(true);
    expect(shouldServeStaticAsset("HEAD", "/artwork/why-hire-us/manager.svg")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/fonts/dm-sans-latin-normal.woff2")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/images/portfolio/preview.webp")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/icons/brand/logo.svg")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/assets/why-hire-us-abc123.css")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/favicon.ico")).toBe(true);
    expect(shouldServeStaticAsset("HEAD", "/favicon.ico")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/favicon.svg")).toBe(true);
    expect(shouldServeStaticAsset("HEAD", "/favicon.svg")).toBe(true);
    expect(shouldServeStaticAsset("GET", "/favicon.png")).toBe(true);
  });

  it("keeps pages with Admin-managed prices on the live Worker renderer", () => {
    for (const path of ["/", "/pricing", "/pricing/creator-pro", "/pricing/short-form-video-editing", "/services", "/services/youtube-video-editing/", "/services/instagram-reels-editing", "/portfolio"]) {
      expect(shouldServeStaticPublicPage("GET", path)).toBe(false);
      expect(shouldServeStaticPublicPage("HEAD", path)).toBe(false);
    }
  });

  it("routes other public HTML pages through the Worker before serving their prerendered asset", () => {
    expect(shouldServeStaticPublicPage("GET", "/why-hire-us")).toBe(true);
    expect(shouldServeStaticPublicPage("GET", "/about")).toBe(false);
    expect(shouldServeStaticPublicPage("GET", "/dashboard")).toBe(false);
    expect(shouldServeStaticPublicPage("POST", "/")).toBe(false);
  });

  it("only serves prerendered HTML for visitors without session credentials", () => {
    expect(shouldServeStaticPublicPage("GET", "/faq", new Headers({ Cookie: "preferences=1" }))).toBe(true);
    expect(shouldServeStaticPublicPage("GET", "/faq", new Headers({ Cookie: "preferences=1; _session=customer" }))).toBe(false);
    expect(shouldServeStaticPublicPage("HEAD", "/blog", new Headers({ Cookie: "_edicut_admin=admin" }))).toBe(false);
    expect(shouldServeStaticPublicPage("GET", "/faq.data")).toBe(false);
    expect(shouldServeStaticPublicPage("GET", "/_.data")).toBe(false);
  });
});

describe("Pricing workflow audio byte ranges", () => {
  const url = `https://edicut.com${PRICING_WORKFLOW_FILM.audioSrc}`;
  const audio = () => new Response("abcdef", { headers: { "Content-Type": "audio/mp4", "Content-Length": "6", ETag: '"audio"' } });

  it("recognizes the published audio as an immutable static asset", () => {
    expect(shouldServeStaticAsset("GET", PRICING_WORKFLOW_FILM.audioSrc)).toBe(true);
    expect(isImmutableAssetPath(PRICING_WORKFLOW_FILM.audioSrc)).toBe(true);
    expect(isImmutableAssetPath("/audio/pricing-workflow/draft.m4a")).toBe(false);
  });

  it.each([
    ["bytes=0-1", "bytes 0-1/6", "ab"],
    ["bytes=2-", "bytes 2-5/6", "cdef"],
    ["bytes=-3", "bytes 3-5/6", "def"],
    ["bytes=4-100", "bytes 4-5/6", "ef"],
  ])("serves %s from an asset that returned its full body", async (range, contentRange, body) => {
    const request = new Request(url, { headers: { Range: range, "If-Range": '"audio"' } });
    const response = await withAudioByteRange(request, audio());
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Type")).toBe("audio/mp4");
    expect(response.headers.get("Accept-Ranges")).toBe("bytes");
    expect(response.headers.get("Content-Range")).toBe(contentRange);
    expect(response.headers.get("Content-Length")).toBe(String(body.length));
    expect(await response.text()).toBe(body);
  });

  it("reports the resource length for an unsatisfiable range", async () => {
    const response = await withAudioByteRange(new Request(url, { headers: { Range: "bytes=6-" } }), audio());
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */6");
    expect(await response.text()).toBe("");
  });

  it("returns the full body for a stale If-Range validator or an unsupported range", async () => {
    for (const headers of [{ Range: "bytes=0-1", "If-Range": '"stale"' }, { Range: "bytes=0-1,4-5" }]) {
      const response = await withAudioByteRange(new Request(url, { headers: new Headers(Object.entries(headers)) }), audio());
      expect(response.status).toBe(200);
      expect(response.headers.get("Accept-Ranges")).toBe("bytes");
      expect(await response.text()).toBe("abcdef");
    }
  });
});
