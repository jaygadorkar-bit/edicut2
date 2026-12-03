import { describe, expect, it, vi } from "vitest";
import { PUBLIC_PAGE_PATHS } from "./public-pages";
import { findInternalLinkSuggestions, runSeoTechnicalAudit } from "./seo-audit.server";

const VIDEO_PATH = "/portfolio/video/_GHgzUHB25Y";
const sitemap = `<?xml version="1.0"?><urlset>${[...PUBLIC_PAGE_PATHS, VIDEO_PATH]
  .map((path) => `<url><loc>https://edicut.com${path}</loc></url>`)
  .join("")}</urlset>`;

function makeFetch(pageResponse: (url: URL) => Response, robots = "User-agent: *\nAllow: /\n") {
  const requests: URL[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof URL ? input.toString() : String(input));
    requests.push(url);
    if (url.pathname === "/robots.txt") {
      return new Response(`${robots}Sitemap: https://edicut.com/sitemap.xml\n`, { status: 200 });
    }
    if (url.pathname === "/sitemap.xml") {
      return new Response(sitemap, { status: 200, headers: { "Content-Type": "application/xml" } });
    }
    return pageResponse(url);
  });
  return { fetchImpl, requests };
}

describe("SEO technical audit", () => {
  it("checks public HTML, crawler files, and reports metadata without returning markup", async () => {
    const html = `<!doctype html>
      <html><head>
        <title>EdiCut video editing services</title>
        <meta name="description" content="Video editing services for creators who need a reliable editing partner and polished videos every month.">
        <link rel="canonical" href="https://edicut.com/">
      </head><body><h1>Video editing services</h1>
        <a href="/services/youtube-video-editing">YouTube editing service</a>
        <img src="/hero.webp" alt="Video editor working on a timeline">
      </body></html>`;
    const { fetchImpl, requests } = makeFetch(() => new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }));

    const result = await runSeoTechnicalAudit({ fetchImpl, maxPages: 1 });

    expect(result.origin).toBe("https://edicut.com");
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]).toMatchObject({
      path: "/",
      status: 200,
      title: "EdiCut video editing services",
      canonical: "https://edicut.com/",
      h1Count: 1,
      imageCount: 1,
      imagesMissingAlt: 0,
      internalLinks: ["/services/youtube-video-editing"],
    });
    expect(result.pages[0]).not.toHaveProperty("html");
    expect(result.pages[0].issues).toEqual([]);
    expect(result.robots).toMatchObject({ status: 200, hasSitemapReference: true, disallowsAll: false });
    expect(result.sitemap).toMatchObject({ status: 200, urlCount: PUBLIC_PAGE_PATHS.length + 1, missingPublicPaths: [] });
    expect(result.limits).toMatchObject({ requestedPageCount: PUBLIC_PAGE_PATHS.length + 1, auditedPageCount: 1, truncatedHtmlPages: 0 });
    expect(requests.every((url) => url.hostname === "edicut.com" && url.protocol === "https:")).toBe(true);
  });

  it("accepts and audits known video detail URLs from the sitemap", async () => {
    const html = `<!doctype html><html><head><title>Talking Head sample</title></head><body><h1>Talking Head sample</h1></body></html>`;
    const { fetchImpl, requests } = makeFetch(() => new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }));
    const result = await runSeoTechnicalAudit({ fetchImpl, maxPages: PUBLIC_PAGE_PATHS.length + 1 });

    expect(result.pages.some((page) => page.path === VIDEO_PATH && page.status === 200)).toBe(true);
    expect(requests.some((url) => url.pathname === VIDEO_PATH)).toBe(true);
  });

  it("does not follow a redirect outside the owned EdiCut origin", async () => {
    const { fetchImpl, requests } = makeFetch((url) => url.pathname === "/"
      ? new Response(null, { status: 302, headers: { location: "https://attacker.example/collect" } })
      : new Response("Not found", { status: 404 }));

    const result = await runSeoTechnicalAudit({ fetchImpl, maxPages: 1 });

    expect(result.pages[0].issues.map(({ code }) => code)).toContain("unsafe_redirect");
    expect(requests.some((url) => url.hostname === "attacker.example")).toBe(false);
  });

  it("checks unlisted public links, resolves them relative to their source, and reports duplicates and unlinked sitemap pages", async () => {
    const { fetchImpl, requests } = makeFetch((url) => {
      const path = url.pathname;
      if (path === "/blog/removed-guide") return new Response(null, { status: 410 });
      if (path === "/blog/old-guide") return new Response(null, { status: 301, headers: { Location: "/blog" } });
      const sharedMetadata = path === "/" || path === "/blog" || path === "/contact";
      const links = path === "/" ? `
        <a href="/blog/old-guide">Old guide</a>
        ` : path === "/blog/video-podcast-editing-checklist" ? `
        <a href="removed-guide?utm_source=campaign">Removed guide</a>
        <a href="/site/node-logmin/seo">Private area</a>
        <a href="https://external.example/blog/removed-guide">External link</a>
        <script type="application/json">"<a href='/blog/not-a-real-anchor'>"</script>
        ` : "";
      return new Response(`<!doctype html><html><head>
        <title>${sharedMetadata ? "EdiCut editing resources" : `EdiCut ${path}`}</title>
        <meta name="description" content="${sharedMetadata ? "A shared description" : `Description of ${path}`}">
        <link rel="canonical" href="https://edicut.com${path}">
        </head><body><h1>EdiCut</h1>${links}</body></html>`, {
        status: 200,
        headers: path === "/contact" ? { "X-Robots-Tag": "Googlebot: noindex" } : undefined,
      });
    });

    const result = await runSeoTechnicalAudit({ fetchImpl });
    expect(result.limits).toMatchObject({ extraLinkChecks: 2, uncheckedLinkTargets: 0 });
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "internal_link_broken", path: "/blog/removed-guide", message: expect.stringContaining("Linked from /blog/video-podcast-editing-checklist.") }),
      expect.objectContaining({ code: "internal_link_redirect", path: "/blog/old-guide", message: expect.stringContaining("to https://edicut.com/blog") }),
      expect.objectContaining({ code: "duplicate_title", message: "2 pages share the same title. /, /blog." }),
      expect.objectContaining({ code: "duplicate_meta_description", message: "2 pages share the same meta description. /, /blog." }),
      expect.objectContaining({ code: "sitemap_page_without_internal_links", path: "/faq" }),
    ]));
    expect(result.issues).not.toContainEqual(expect.objectContaining({ code: "sitemap_page_without_internal_links", path: "/blog" }));
    expect(requests).toContainEqual(new URL("https://edicut.com/blog/removed-guide"));
    expect(requests.some((url) => url.pathname.includes("node-logmin") || url.pathname.includes("not-a-real-anchor") || url.hostname === "external.example")).toBe(false);
  });

  it("reports meta and HTTP indexing directives and respects crawler-specific rules", async () => {
    const { fetchImpl } = makeFetch((url) => new Response(`<!doctype html><head>
      <title>Page on the EdiCut website</title><link rel="canonical" href="${url.href}">
      ${url.pathname === "/" ? '<meta name="robots" content="follow"><meta name="googlebot" content="none">' : ""}
      </head><h1>EdiCut</h1><img src="/decoration.svg" alt="">`, {
      headers: { "X-Robots-Tag": url.pathname === "/" ? "max-snippet: 120, noindex" : "otherbot: nofollow, noindex" },
    }), "User-agent: *\nAllow: /\nUser-agent: ClaudeBot\nDisallow: /\n");

    const result = await runSeoTechnicalAudit({ fetchImpl, maxPages: 2 });
    expect(result.robots.disallowsAll).toBe(false);
    expect(result.issues.filter(({ code }) => code === "page_noindex")).toEqual([
      expect.objectContaining({ path: "/", severity: "error", message: expect.stringContaining("Googlebot meta tag and X-Robots-Tag header") }),
    ]);
    expect(result.pages[0].imagesMissingAlt).toBe(0);
    expect(result.issues.some(({ code }) => code === "sitemap_page_without_internal_links")).toBe(false);

    const blocked = makeFetch(() => new Response(null, { status: 404 }), "User-agent: *\nDisallow: /*\nUser-agent: ClaudeBot\nAllow: /\n");
    const blockedResult = await runSeoTechnicalAudit({ fetchImpl: blocked.fetchImpl, maxPages: 1 });
    expect(blockedResult.robots.disallowsAll).toBe(true);
    expect(blockedResult.issues).toContainEqual(expect.objectContaining({ code: "robots_blocks_all" }));
  });

  it("creates repeatable contextual suggestions and prioritizes orphaned target pages", () => {
    const pages = [
      { path: "/blog/video-podcast-editing-checklist", title: "Video podcast editing checklist", status: 200, internalLinks: [] },
      { path: "/services/podcast-editing", title: "Podcast editing service", status: 200, internalLinks: [] },
      { path: "/services/youtube-video-editing", title: "YouTube editing service", status: 200, internalLinks: [] },
    ];

    const suggestions = findInternalLinkSuggestions(pages, 2);

    expect(suggestions[0]).toMatchObject({
      sourcePath: "/blog/video-podcast-editing-checklist",
      targetPath: "/services/podcast-editing",
      relatedTerms: expect.arrayContaining(["podcast"]),
    });
    expect(suggestions[0].reason).toContain("no incoming links");
    expect(suggestions).toEqual(findInternalLinkSuggestions(pages, 2));
  });
});
