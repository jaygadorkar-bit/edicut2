import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  values: {} as Record<string, string | undefined>,
  getSiteSettings: vi.fn(async (_db: unknown, keys: string[]) =>
    Object.fromEntries(keys.map((key) => [key, mocks.values[key]])),
  ),
  saveSiteSetting: vi.fn(async (_db: unknown, key: string, value: string) => {
    mocks.values[key] = value;
  }),
}));

vi.mock("./site-settings.server", () => ({
  getSiteSettings: mocks.getSiteSettings,
  saveSiteSetting: mocks.saveSiteSetting,
}));

import {
  buildRobotsTxtWithGeo,
  evaluateGeoPageCitability,
  getDefaultGeoSettings,
  matchTargetPromptsToPages,
} from "./geo";
import { getGeoSettings, saveGeoSettings } from "./geo-settings.server";
import { extractJsonLdTypes, runGeoTechnicalAudit } from "./geo-audit.server";
import { buildLlmsTxt } from "./llms-txt.server";
import { createSiteStructuredData } from "./seo";
import { SeoSettingsValidationError } from "./seo-admin.server";
import { ALL_EDITING_PACKAGES } from "./subscriptions";

beforeEach(() => {
  mocks.values = {};
  vi.clearAllMocks();
});

describe("GEO (Generative Engine Optimization)", () => {
  it("fails closed in robots.txt on staging or disabled indexing, and emits AI bot policies in production", () => {
    const defaults = getDefaultGeoSettings();
    defaults.crawlers.CCBot = false;
    defaults.crawlers.GPTBot = false;
    defaults.crawlers.ClaudeBot = false;
    defaults.crawlers["Applebot-Extended"] = false;

    expect(
      buildRobotsTxtWithGeo({
        crawlingEnabled: true,
        maintenanceModeEnabled: false,
        appUrl: "http://localhost:3002",
        geoSettings: defaults,
      }),
    ).toBe("User-agent: *\nDisallow: /\n");

    expect(
      buildRobotsTxtWithGeo({
        crawlingEnabled: false,
        maintenanceModeEnabled: false,
        appUrl: "https://edicut.com",
        geoSettings: defaults,
      }),
    ).toBe("User-agent: *\nDisallow: /\n");

    const prodRobots = buildRobotsTxtWithGeo({
      crawlingEnabled: true,
      maintenanceModeEnabled: false,
      appUrl: "https://edicut.com",
      geoSettings: defaults,
    });
    expect(prodRobots).toContain("User-agent: OAI-SearchBot\nAllow: /");
    expect(prodRobots).toContain("User-agent: PerplexityBot\nAllow: /");
    expect(prodRobots).toContain("User-agent: Claude-SearchBot\nAllow: /");
    expect(prodRobots).toContain("User-agent: Claude-User\nAllow: /");
    expect(prodRobots).toContain("User-agent: ClaudeBot\nDisallow: /");
    expect(prodRobots).toContain("User-agent: Applebot\nAllow: /");
    expect(prodRobots).toContain("User-agent: Applebot-Extended\nDisallow: /");
    expect(prodRobots).toContain("User-agent: GPTBot\nDisallow: /");
    expect(prodRobots).toContain("User-agent: CCBot\nDisallow: /");
    expect(prodRobots).toContain("Sitemap: https://edicut.com/sitemap.xml");
    expect(prodRobots).toContain("# llms.txt: https://edicut.com/llms.txt");
  });

  it("keeps previously saved choices when adding search and assistant controls", async () => {
    mocks.values.geo_settings_v1 = JSON.stringify({
      crawlers: { ClaudeBot: false, PerplexityBot: false, "Applebot-Extended": false },
      includeLlmsDirectiveInRobots: false,
    });

    const loaded = await getGeoSettings(null);
    expect(loaded.crawlers).toMatchObject({
      ClaudeBot: false,
      "Claude-SearchBot": true,
      "Claude-User": true,
      PerplexityBot: false,
      Applebot: true,
      "Applebot-Extended": false,
    });
    expect(loaded.includeLlmsDirectiveInRobots).toBe(false);
  });

  it("evaluates page GEO citability and maps target prompts to pages", () => {
    const strong = evaluateGeoPageCitability({
      path: "/services/youtube-video-editing",
      title: "YouTube Video Editing Service for Creators | EdiCut",
      description:
        "EdiCut provides done-for-you YouTube video editing with a 24-hour first-cut target, custom thumbnail included, and 14-day refund guarantee.",
      canonicalUrl: "https://edicut.com/services/youtube-video-editing",
      indexable: true,
      focusKeyword: "YouTube video editing",
    });
    expect(strong.score).toBeGreaterThanOrEqual(90);
    expect(strong.grade).toBe("strong");
    expect(strong.expectedSchemas).toContain("Service");
    expect(strong.expectedSchemas).toContain("FAQPage");
    expect(strong.coveredInLlmsTxt).toBe(true);

    const weak = evaluateGeoPageCitability({
      path: "/custom-page",
      title: "Video",
      description: "Short.",
      canonicalUrl: "",
      indexable: false,
    });
    expect(weak.grade).toBe("weak");
    expect(weak.recommendations.length).toBeGreaterThan(0);

    const coverage = matchTargetPromptsToPages(
      [
        "Done-for-you YouTube video editing service with 24-hour turnaround",
        "Underwater basket weaving certification course",
      ],
      [
        {
          path: "/services/youtube-video-editing",
          label: "YouTube video editing",
          title: "YouTube Video Editing Service | EdiCut",
          description: "Done-for-you YouTube video editing service with 24-hour first cut.",
          focusKeyword: "YouTube video editing",
          indexable: true,
        },
      ],
    );
    expect(coverage[0]?.coverage).toBe("strong");
    expect(coverage[0]?.matchedPages[0]?.path).toBe("/services/youtube-video-editing");
    expect(coverage[1]?.coverage).toBe("gap");
  });

  it("validates, persists, and injects GEO brand entity settings into JSON-LD and llms.txt", async () => {
    const settings = getDefaultGeoSettings();
    settings.entity.brandSummary = "EdiCut is a managed YouTube and short-form video editing studio.";
    settings.entity.keyFacts = ["24-hour first cut", "14-day refund guarantee"];
    settings.entity.knowsAbout = ["YouTube video editing", "Shorts editing"];
    settings.entity.areaServed = "North America and Europe";
    settings.entity.sameAs = ["https://www.youtube.com/@EdiCut-studio"];

    await saveGeoSettings(null, settings);
    const loaded = await getGeoSettings(null);
    expect(loaded).toEqual(settings);

    const schema = createSiteStructuredData("https://edicut.com", loaded.entity);
    const org = schema["@graph"][0] as Record<string, unknown>;
    expect(org.description).toBe(settings.entity.brandSummary);
    expect(org.knowsAbout).toEqual(["YouTube video editing", "Shorts editing"]);
    expect(org.areaServed).toBe("North America and Europe");
    expect(org.sameAs).toEqual(["https://www.youtube.com/@EdiCut-studio"]);

    const llms = buildLlmsTxt(ALL_EDITING_PACKAGES, "https://edicut.com", loaded.entity);
    expect(llms).toContain("EdiCut is a managed YouTube and short-form video editing studio.");
    expect(llms).toContain("## Key Facts");
    expect(llms).toContain("- 24-hour first cut");

    const invalid = getDefaultGeoSettings();
    invalid.entity.sameAs = ["http://insecure.example/profile"];
    await expect(saveGeoSettings(null, invalid)).rejects.toThrow(SeoSettingsValidationError);
  });

  it("extracts JSON-LD types and runs the live GEO technical audit across robots, llms.txt, and pages", async () => {
    const htmlWithJsonLd = `<!doctype html><html><head>
      <script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [{ "@type": "Organization" }, { "@type": "FAQPage" }],
      })}</script>
    </head><body>
      <h1>YouTube Video Editing</h1>
      <h2>How fast is EdiCut turnaround?</h2>
      <p>${"EdiCut delivers a 24-hour first-cut target with a 14-day refund guarantee. ".repeat(30)}</p>
    </body></html>`;

    expect(extractJsonLdTypes(htmlWithJsonLd)).toEqual(["Organization", "FAQPage"]);

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
      if (url.pathname === "/robots.txt") {
        return new Response("User-agent: *\nAllow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n", { status: 200 });
      }
      if (url.pathname === "/llms.txt") {
        return new Response("# EdiCut\n## Core Pages\n- [Home](https://edicut.com/)\n## Services\n- [YT](https://edicut.com/services/youtube-video-editing)\n## Pricing\n- [P](https://edicut.com/pricing)\n- [F](https://edicut.com/faq)\n- [C](https://edicut.com/contact)\n", { status: 200 });
      }
      if (url.pathname === "/llms-full.txt") {
        return new Response(`# EdiCut\n${"Detailed specs ".repeat(200)}`, { status: 200 });
      }
      if (url.pathname === "/services/youtube-video-editing") {
        const agent = new Headers(init?.headers).get("User-Agent");
        if (agent === "Claude-SearchBot") {
          return new Response("Challenge", { status: 403, headers: { "cf-mitigated": "challenge", "Content-Type": "text/html" } });
        }
        if (agent === "PerplexityBot") return new Response("Unavailable", { status: 200 });
        if (agent === "Applebot") return new Response(null, { status: 302, headers: { Location: "https://elsewhere.example/" } });
      }
      return new Response(htmlWithJsonLd, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    });

    const audit = await runGeoTechnicalAudit({
      maxPages: 3,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(audit.pages).toHaveLength(3);
    expect(audit.overallScore).toBeGreaterThan(70);
    expect(audit.crawlerAccess.find((bot) => bot.id === "ClaudeBot")?.allowed).toBe(false);
    expect(audit.crawlerAccess.find((bot) => bot.id === "Claude-SearchBot")?.allowed).toBe(true);
    expect(audit.pillars.botAccess).toBe(100);
    expect(audit.findings.some((finding) => finding.id === "geo-search-bots-blocked")).toBe(false);
    expect(audit.crawlerProbe.results).toEqual([
      { id: "OAI-SearchBot", status: 200, outcome: "html" },
      { id: "Claude-SearchBot", status: 403, outcome: "challenge" },
      { id: "PerplexityBot", status: 200, outcome: "non-html" },
      { id: "Applebot", status: 302, outcome: "http-error" },
    ]);
    expect(mockFetch).toHaveBeenCalledWith(new URL("https://edicut.com/services/youtube-video-editing"), expect.objectContaining({ redirect: "manual" }));
    expect(audit.findings).toContainEqual(expect.objectContaining({ id: "geo-crawler-probe-Claude-SearchBot" }));

    const noindexAudit = await runGeoTechnicalAudit({
      maxPages: 1,
      fetchImpl: (async (input: RequestInfo | URL) => {
        const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        if (u.pathname === "/robots.txt") {
          return new Response("User-agent: *\nAllow: /\nUser-agent: Claude-SearchBot\n# Search rules\n\nAllow: /\nDisallow: /$\n", { status: 200 });
        }
        if (u.pathname === "/llms.txt" || u.pathname === "/llms-full.txt") return new Response("# EdiCut\n", { status: 200 });
        return new Response('<html><head><meta content="noindex" name="robots"></head><body><h1>Hi</h1></body></html>', { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(noindexAudit.pillars.botAccess).toBe(75);
    expect(noindexAudit.findings).toContainEqual(expect.objectContaining({
      id: "geo-search-bots-blocked",
      detail: "Blocked search bots: Claude-SearchBot.",
    }));
    expect(noindexAudit.pages[0]?.indexable).toBe(false);
    expect(noindexAudit.findings.some((finding) => finding.id === "geo-noindex-/")).toBe(true);
  });
});
