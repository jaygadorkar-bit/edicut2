// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SeoManagerPanel,
  type SeoManagerPanelProps,
} from "./SeoManagerPanel";

const page: SeoManagerPanelProps["pages"][number] = {
  id: "home",
  path: "/",
  label: "Home page",
  defaults: {
    title: "EdiCut video editing services",
    description: "Professional video editing for creators and businesses.",
    canonicalUrl: "https://edicut.com/",
    indexable: true,
    socialTitle: "EdiCut video editing services",
    socialDescription: "Professional video editing for creators and businesses.",
    socialImageUrl: "https://edicut.com/images/home-share.jpg",
  },
  overrides: {
    title: "Video editing services | EdiCut",
    focusKeyword: "video editing services",
  },
};

const baseProps: SeoManagerPanelProps = {
  pages: [page],
  findings: [],
  redirects: [],
  notFoundPaths: [],
  searchConsole: { status: "not-connected" },
  internalLinkSuggestions: [],
  globalSettings: {
    titleTemplate: "%s | EdiCut",
    defaultDescription: "Video editing for creators and businesses.",
    allowIndexing: true,
  },
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function render(props: SeoManagerPanelProps = baseProps) {
  const router = createMemoryRouter([{ path: "/admin/seo", element: createElement(SeoManagerPanel, props) }], { initialEntries: ["/admin/seo"] });
  await act(async () => root.render(createElement(RouterProvider, { router })));
}

async function openSection(id: "overview" | "pages" | "health" | "redirects" | "indexing" | "geo" | "search-console" | "internal-links") {
  const tab = host.querySelector<HTMLButtonElement>(`#seo-tab-${id}`);
  if (!tab) throw new Error(`Missing ${id} tab`);
  await act(async () => tab.click());
}

describe("SeoManagerPanel", () => {
  it("renders the overview, honest empty health state, and explicit audit form intent", async () => {
    await render();
    expect(host.textContent).toContain("SEO");
    expect(host.textContent).toContain("Pages managed");
    expect(host.textContent).toContain("No scan recorded");
    expect(host.textContent).toContain("Run a health check to scan the site.");
    expect(host.querySelector('form input[name="intent"][value="run-audit"]')).not.toBeNull();
    expect(host.querySelector('[role="tablist"]')).not.toBeNull();
  });

  it("shows health coverage and filters findings by severity and affected path", async () => {
    await render({
      ...baseProps,
      lastAuditAt: "2026-12-04T08:00:00Z",
      healthCoverage: { requestedPageCount: 4, auditedPageCount: 3, truncatedHtmlPages: 0, extraLinkChecks: 2, uncheckedLinkTargets: 1, totalFindings: 2 },
      findings: [
        { id: "broken", severity: "error", title: "Broken internal link", detail: "Linked from /services.", pagePath: "/blog/missing" },
        { id: "duplicate", severity: "warning", title: "Duplicate title", detail: "Shared by / and /pricing.", pagePath: "/pricing" },
      ],
    });
    await openSection("health");
    expect(host.textContent).toContain("Scanned 3 of 4 public pages. Additional link targets checked: 2. Link targets outside the scan limit: 1.");
    const severity = host.querySelector<HTMLSelectElement>("select");
    const search = host.querySelector<HTMLInputElement>('input[type="search"]');
    if (!severity || !search) throw new Error("Missing health filters");
    await act(async () => {
      severity.value = "error";
      severity.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).toContain("Showing 1 of 2 findings.");
    expect(host.textContent).toContain("Broken internal link");
    expect(host.textContent).not.toContain("Duplicate title");

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "/pricing");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("No findings match these filters.");
  });

  it("pre-populates active page metadata and previews search and social cards", async () => {
    await render();
    await openSection("pages");

    expect(host.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe("Video editing services | EdiCut");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[name="description"]')?.value).toBe(
      "Professional video editing for creators and businesses.",
    );
    expect(host.textContent).toContain("Custom override");
    expect(host.textContent).toContain("Video editing services | EdiCut");
    expect(host.textContent).toContain("Professional video editing for creators and businesses.");
    const socialPreview = host.querySelector("#seo-social-preview-title")?.closest("section");
    expect(socialPreview?.textContent).toContain("Video editing services | EdiCut");
    expect(host.querySelector('form input[name="intent"][value="save-page-metadata"]')).not.toBeNull();
    expect(host.querySelector('form input[name="intent"][value="delete-page-metadata"]')).not.toBeNull();
    expect(host.textContent).toContain("Reset to page defaults");
  });

  it("links to the EdiCut Search Console property without inventing connection data", async () => {
    await render();
    await openSection("search-console");

    expect(host.textContent).toContain("Search Console is not connected");
    expect(host.textContent).toContain("Metrics will appear here after the route receives connected data.");
    expect(host.querySelector('a[href="https://search.google.com/search-console?resource_id=sc-domain%3Aedicut.com"]')?.textContent).toContain("Open EdiCut property");
    expect(host.querySelector('form input[name="intent"][value*="search-console"]')).toBeNull();
  });

  it("shows connected Search Console metrics only when supplied by the route", async () => {
    await render({
      ...baseProps,
      searchConsole: {
        status: "connected",
        propertyUrl: "sc-domain:edicut.com",
        lastSyncedAt: "2026-11-08T12:00:00.000Z",
        clicks: { current: 42, previous: 35 },
        impressions: { current: 900, previous: 850 },
        averagePosition: { current: 8.2, previous: 9.1 },
        queries: [{ label: "video editing services", clicks: 42, impressions: 900, position: 8.2 }],
        pages: [{ label: "https://edicut.com/", clicks: 42, impressions: 900, position: 8.2 }],
      },
    });
    await openSection("search-console");

    expect(host.textContent).toContain("Google Search Console connected");
    expect(host.textContent).toContain("Top search queries");
    expect(host.textContent).toContain("42");
    expect(host.textContent).toContain("900");
    expect(host.querySelector('form input[name="intent"][value*="search-console"]')).toBeNull();
  });

  it("explains that request-level 404 tracking is not configured and supports redirect source prefill", async () => {
    await render({ ...baseProps, notFoundPaths: [{ path: "/missing-page", occurrences: 3 }] });
    await openSection("redirects");

    expect(host.textContent).toContain("Not-found requests");
    expect(host.textContent).toContain("3 requests");
    expect(host.textContent).not.toContain("Hits");
    const useSource = host.querySelector<HTMLButtonElement>('button[aria-label="Use /missing-page as redirect source"]');
    if (!useSource) throw new Error("Missing redirect source prefill action");
    await act(async () => useSource.click());
    expect(host.querySelector<HTMLInputElement>('input[name="sourcePath"]')?.value).toBe("/missing-page");

    await render({ ...baseProps, notFoundPaths: [] });
    await openSection("redirects");
    expect(host.textContent).toContain("Request-level 404 tracking is not configured");
  });

  it("renders internal link suggestions as read-only source and target links", async () => {
    await render({
      ...baseProps,
      internalLinkSuggestions: [{
        id: "suggestion-1",
        sourcePath: "/services",
        targetPath: "/pricing",
        anchorText: "video editing packages",
        reason: "These existing pages cover related service and pricing topics.",
      }],
    });
    await openSection("internal-links");

    expect(host.textContent).toContain("Review suggestions and edit page content manually.");
    expect(host.querySelector('a[href="/services"]')?.textContent).toContain("Source");
    expect(host.querySelector('a[href="/pricing"]')?.textContent).toContain("Target");
    expect(host.textContent).toContain("Review only");
    expect(host.querySelector('form input[name="intent"][value="apply-internal-link"]')).toBeNull();
  });

  it("renders the GEO section with AI crawler controls, brand entity profile, citability inspector, and live audit trigger", async () => {
    await render();
    await openSection("geo");

    expect(host.textContent).toContain("Generative Engine Optimization (GEO) Live Audit");
    expect(host.textContent).toContain("AI Crawler Access Matrix");
    expect(host.textContent).toContain("Brand Entity & Answer Capsule Profile");
    expect(host.textContent).toContain("Page GEO Citability Inspector");
    expect(host.textContent).toContain("Target Prompt Coverage Mapper");
    expect(host.querySelector('form input[name="intent"][value="run-geo-audit"]')).not.toBeNull();
    expect(host.querySelector('form input[name="intent"][value="save-geo-crawlers"]')).not.toBeNull();
    expect(host.querySelector('form input[name="intent"][value="save-geo-entity"]')).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:OAI-SearchBot"]')?.checked).toBe(true);

    const searchOnlyBtn = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Search & citations only"),
    );
    if (!searchOnlyBtn) throw new Error("Missing Search & citations only preset button");
    await act(async () => searchOnlyBtn.click());
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:GPTBot"]')?.checked).toBe(false);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:OAI-SearchBot"]')?.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:ClaudeBot"]')?.checked).toBe(false);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:Claude-SearchBot"]')?.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:Claude-User"]')?.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:Applebot-Extended"]')?.checked).toBe(false);
    expect(host.querySelector<HTMLInputElement>('input[name="crawler:Applebot"]')?.checked).toBe(true);
  });

  it("shows the HTTP result and scope of simulated search crawler requests", async () => {
    await render({
      ...baseProps,
      geoAudit: {
        origin: "https://edicut.com",
        auditedAt: "2026-12-04T08:00:00Z",
        overallScore: 80,
        pillars: { aiDiscovery: 80, botAccess: 100, structuredData: 80, citability: 60 },
        llmsTxt: { status: 200, bytes: 100, headingCount: 1, linkCount: 1 },
        llmsFullTxt: { status: 200, bytes: 200, headingCount: 1, linkCount: 1 },
        crawlerAccess: [],
        crawlerProbe: {
          path: "/services/youtube-video-editing",
          results: [
            { id: "OAI-SearchBot", status: 200, outcome: "html" },
            { id: "Claude-SearchBot", status: 403, outcome: "challenge" },
          ],
        },
        pages: [],
        findings: [],
      },
    });
    await openSection("geo");

    expect(host.textContent).toContain("Search crawler HTTP checks");
    expect(host.textContent).toContain("Simulated requests to /services/youtube-video-editing");
    expect(host.textContent).toContain("HTTP 200 · HTML response");
    expect(host.textContent).toContain("HTTP 403 · Cloudflare challenge");
  });

  it("supports arrow-key navigation between tabs", async () => {
    await render();
    const overviewTab = host.querySelector<HTMLButtonElement>("#seo-tab-overview");
    if (!overviewTab) throw new Error("Missing overview tab");
    await act(async () => overviewTab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(host.querySelector("#seo-tab-pages")?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("#seo-tab-pages")).toBe(document.activeElement);
  });
});
