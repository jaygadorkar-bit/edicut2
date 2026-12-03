import { describe, expect, it } from "vitest";
import {
  createBreadcrumbStructuredData,
  createFaqStructuredData,
  createPageMeta,
  createRouteMeta,
  createSiteStructuredData,
  escapeXml,
  getCanonicalSiteOrigin,
  getCanonicalUrl,
  isIndexablePublicPath,
  shouldIndexPage,
  serializeJsonLd,
  DEFAULT_SEO_TITLE,
  DEFAULT_SEO_DESCRIPTION,
} from "./seo";
import { PUBLIC_PAGE_PATHS } from "./public-pages";

describe("SEO helpers", () => {
  it("uses concise homepage-oriented SEO defaults", () => {
    const meta = createPageMeta(DEFAULT_SEO_TITLE, "Video editing services for creators.", {
      appUrl: "https://edicut.com",
      pathname: "/",
    });

    expect(DEFAULT_SEO_TITLE).toBe("YouTube & Short-Form Video Editing Service | EdiCut");
    expect(DEFAULT_SEO_TITLE.length).toBeLessThanOrEqual(60);
    expect(DEFAULT_SEO_DESCRIPTION.length).toBeLessThanOrEqual(155);
    expect(meta).toContainEqual({ title: DEFAULT_SEO_TITLE });
    expect(meta).toContainEqual({ property: "og:title", content: DEFAULT_SEO_TITLE });
  });

  it("uses the production origin when the configured URL is local", () => {
    expect(getCanonicalSiteOrigin("http://localhost:3002")).toBe("https://edicut.com");
    expect(getCanonicalUrl("http://127.0.0.1:3002", "/pricing/creator/")).toBe(
      "https://edicut.com/pricing/creator",
    );
  });

  it("normalizes the www production hostname to the canonical host", () => {
    expect(getCanonicalSiteOrigin("https://www.edicut.com/")).toBe("https://edicut.com");
  });

  it("allows only public marketing and policy routes to be indexed", () => {
    expect(isIndexablePublicPath("/")).toBe(true);
    expect(isIndexablePublicPath("/why-hire-us")).toBe(true);
    expect(isIndexablePublicPath("/services/youtube-video-editing")).toBe(true);
    expect(isIndexablePublicPath("/services/fitness-video-editing")).toBe(true);
    expect(isIndexablePublicPath("/services/educational-video-editing")).toBe(true);
    expect(isIndexablePublicPath("/services/product-review-video-editing")).toBe(true);
    expect(isIndexablePublicPath("/services/vlog-video-editing")).toBe(true);
    expect(isIndexablePublicPath("/portfolio/video/_GHgzUHB25Y")).toBe(true);
    expect(isIndexablePublicPath("/portfolio/video/constructor")).toBe(false);
    expect(isIndexablePublicPath("/portfolio/video/not-a-real-video")).toBe(false);
    expect(isIndexablePublicPath("/services/not-a-service")).toBe(false);
    expect(isIndexablePublicPath("/pricing/creator")).toBe(true);
    expect(isIndexablePublicPath("/pricing/monthly-packages")).toBe(true);
    expect(isIndexablePublicPath("/pricing/single-studio")).toBe(false);
    expect(isIndexablePublicPath("/pricing/payment-test")).toBe(false);
    expect(isIndexablePublicPath("/pricing/basic")).toBe(false);
    expect(isIndexablePublicPath("/dashboard")).toBe(false);
    expect(isIndexablePublicPath("/checkout/creator")).toBe(false);
    expect(isIndexablePublicPath("/pricing/creator/extra")).toBe(false);
  });

  it("keeps all sitemap and prerender marketing pages indexable in production", () => {
    for (const pathname of PUBLIC_PAGE_PATHS) {
      expect(shouldIndexPage({ pathname, appUrl: "https://edicut.com", crawlingEnabled: true, maintenanceModeEnabled: false })).toBe(true);
    }
  });

  it("does not advertise a failed route for indexing", () => {
    const meta = createRouteMeta({
      location: { pathname: "/pricing/missing" },
      matches: [{ id: "root", loaderData: { appUrl: "https://edicut.com", searchCrawlingEnabled: true } }],
      error: new Response("Not found", { status: 404 }),
    }, "Package not found | EdiCut", "This editing package is unavailable.");
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow, noarchive" });
  });

  it("disables indexing for local, maintenance, or explicitly disabled environments", () => {
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: true, maintenanceModeEnabled: false, appUrl: "http://localhost:3002" })).toBe(false);
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: true, maintenanceModeEnabled: false, appUrl: "https://preview.edicut.com" })).toBe(false);
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: false, maintenanceModeEnabled: false, appUrl: "https://edicut.com" })).toBe(false);
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: true, maintenanceModeEnabled: true, appUrl: "https://edicut.com" })).toBe(false);
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: true, maintenanceModeEnabled: false, appUrl: "https://edicut.com" })).toBe(true);
    expect(shouldIndexPage({ pathname: "/", crawlingEnabled: true, maintenanceModeEnabled: false, appUrl: "https://www.edicut.com" })).toBe(true);
    expect(getCanonicalSiteOrigin("https://preview.edicut.com")).toBe("https://edicut.com");
  });

  it("escapes sitemap XML and emits page-specific search and social metadata", () => {
    expect(escapeXml('https://edicut.com/?a=1&b="two"')).toBe(
      "https://edicut.com/?a=1&amp;b=&quot;two&quot;",
    );

    const meta = createPageMeta("Contact EdiCut", "Talk to our team.", {
      appUrl: "https://edicut.com",
      pathname: "/contact",
    });
    expect(meta).toContainEqual({ title: "Contact EdiCut" });
    expect(meta).toContainEqual({ name: "description", content: "Talk to our team." });
    expect(meta).toContainEqual({ property: "og:title", content: "Contact EdiCut" });
    expect(meta).toContainEqual({ name: "twitter:description", content: "Talk to our team." });
    expect(meta).toContainEqual({ tagName: "link", rel: "canonical", href: "https://edicut.com/contact" });
    expect(meta).toContainEqual({ name: "robots", content: "index, follow" });
  });

  it("applies SEO admin overrides while preserving site-wide no-index policy", () => {
    const meta = createPageMeta("Contact EdiCut", "Talk to our team.", {
      appUrl: "https://edicut.com",
      pathname: "/contact",
      crawlingEnabled: true,
      titleTemplate: "%s | EdiCut Studio",
      pageOverride: {
        title: "Talk to the editing team",
        description: "Plan your next video edit with EdiCut.",
        canonicalPath: "/services",
        socialTitle: "Send EdiCut your video brief",
        socialDescription: "Share your footage, goals, and timeline.",
        socialImageUrl: "/images/contact-share.png",
        indexable: false,
      },
    });

    expect(meta).toContainEqual({ title: "Talk to the editing team" });
    expect(meta).toContainEqual({ name: "description", content: "Plan your next video edit with EdiCut." });
    expect(meta).toContainEqual({ tagName: "link", rel: "canonical", href: "https://edicut.com/services" });
    expect(meta).toContainEqual({ property: "og:title", content: "Send EdiCut your video brief" });
    expect(meta).toContainEqual({ property: "og:description", content: "Share your footage, goals, and timeline." });
    expect(meta).toContainEqual({ property: "og:image", content: "https://edicut.com/images/contact-share.png" });
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow, noarchive" });
  });

  it("applies a global title template to unbranded route titles", () => {
    const meta = createPageMeta("Podcast Video Editing Services", "Plan your episode edit.", {
      appUrl: "https://edicut.com",
      pathname: "/services/podcast-video-editing",
      titleTemplate: "%s | EdiCut Studio",
    });
    expect(meta).toContainEqual({ title: "Podcast Video Editing Services | EdiCut Studio" });
  });

  it("adds canonical and noindex metadata to local-rendered route metadata", () => {
    const meta = createRouteMeta({
      location: { pathname: "/contact" },
      matches: [{
        id: "root",
        loaderData: {
          appUrl: "http://localhost:3002",
          searchCrawlingEnabled: true,
          maintenanceModeEnabled: false,
        },
      }],
    }, "Contact EdiCut", "Talk to our team.");

    expect(meta).toContainEqual({ tagName: "link", rel: "canonical", href: "https://edicut.com/contact" });
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow, noarchive" });
  });

  it("creates safe organization and website structured data for the canonical site", () => {
    const schema = createSiteStructuredData("http://localhost:3002");
    const graph = schema["@graph"];

    expect(schema["@context"]).toBe("https://schema.org");
    expect(graph[0]).toMatchObject({ "@type": "Organization", name: "EdiCut", alternateName: "edicut.com", url: "https://edicut.com/", logo: "https://edicut.com/icons/edicut-logo.svg" });
    expect(graph[1]).toMatchObject({ "@type": "WebSite", name: "EdiCut", alternateName: "edicut.com", url: "https://edicut.com/" });
    expect(serializeJsonLd({ name: "</script>" })).toContain("\\u003c/script>");
  });

  it("keeps public page entities aligned with resolved search metadata and canonical URLs", () => {
    const meta = createPageMeta("Contact", "Share your brief.", {
      pathname: "/contact", appUrl: "https://edicut.com",
      pageOverride: { title: "Contact our editors", description: "Discuss your next video." },
    });
    expect(meta).toContainEqual({ name: "googlebot", content: "max-image-preview:large, max-video-preview:-1" });
    expect(meta).toContainEqual({ "script:ld+json": expect.objectContaining({
      "@type": "ContactPage", "@id": "https://edicut.com/contact",
      name: "Contact our editors", description: "Discuss your next video.",
    }) });
  });

  it("does not publish page entities or preview permissions for private, error, or staging pages", () => {
    for (const context of [
      { pathname: "/dashboard", appUrl: "https://edicut.com" },
      { pathname: "/contact", appUrl: "http://localhost:3002" },
      { pathname: "/contact", appUrl: "https://edicut.com", crawlingEnabled: false },
      { pathname: "/contact", appUrl: "https://edicut.com", pageOverride: { indexable: false } },
    ]) {
      const meta = createPageMeta("Page", "Description", context);
      expect(meta.some(item => "script:ld+json" in item)).toBe(false);
      expect(meta.some(item => "name" in item && item.name === "googlebot")).toBe(false);
    }
    const alias = createPageMeta("Contact", "Description", {
      pathname: "/contact", appUrl: "https://edicut.com", pageOverride: { canonicalPath: "/services" },
    });
    expect(alias.some(item => "script:ld+json" in item)).toBe(false);
  });

  it("builds FAQPage and BreadcrumbList JSON-LD structures", () => {
    const faqSchema = createFaqStructuredData([{ question: "How fast?", answer: "48 hours." }]);
    expect(faqSchema["@type"]).toBe("FAQPage");
    expect(faqSchema.mainEntity).toHaveLength(1);

    const breadcrumbSchema = createBreadcrumbStructuredData([
      { name: "Home", path: "/" },
      { name: "FAQ", path: "/faq" },
    ]);
    expect(breadcrumbSchema["@type"]).toBe("BreadcrumbList");
    expect(breadcrumbSchema.itemListElement.map((item) => item.item)).toEqual([
      "https://edicut.com/",
      "https://edicut.com/faq",
    ]);
  });
});
