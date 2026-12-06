import { describe, expect, it, vi } from "vitest";
import { buildLlmsFullTxt, buildLlmsTxt } from "./llms-txt.server";
import { evaluateSeoContentScore } from "./seo-content-score";
import { normalizeTrackableNotFoundPath, upsertNotFoundEntry } from "./seo-not-found.server";
import { generateIndexNowKey, isValidIndexNowKey, submitIndexNowUrls } from "./indexnow.server";
import { createHowToStructuredData } from "./seo";
import { ALL_EDITING_PACKAGES } from "./subscriptions";

describe("Premium SEO tools", () => {
  it("generates structured llms.txt and llms-full.txt with all services, packages, and guides", () => {
    const summary = buildLlmsTxt(ALL_EDITING_PACKAGES);
    expect(summary).toContain("# EdiCut");
    expect(summary).toContain("https://edicut.com/services/tiktok-video-editing");
    expect(summary).toContain("https://edicut.com/services/instagram-reels-editing");
    expect(summary).toContain("https://edicut.com/compare/edicut-vs-freelancer");
    expect(summary).toContain("https://edicut.com/youtube-video-editing-cost");
    expect(summary).toContain("https://edicut.com/llms-full.txt");

    const full = buildLlmsFullTxt(ALL_EDITING_PACKAGES);
    expect(full.length).toBeGreaterThan(summary.length);
    expect(full).toContain("## Detailed Service Breakdown");
    expect(full).toContain("## Pricing Package Specifications");
    expect(full).toContain("## Editorial Guides Summary");
  });

  it("scores on-page SEO accurately across keyword, length, social, and canonical checks", () => {
    const high = evaluateSeoContentScore({
      path: "/services/youtube-video-editing",
      title: "YouTube Video Editing Service for Creators | EdiCut",
      description: "Looking for a YouTube video editing service? EdiCut edits tutorials, vlogs, and podcasts with a 24-hour first cut and free custom thumbnail.",
      focusKeyword: "YouTube video editing",
      canonicalUrl: "https://edicut.com/services/youtube-video-editing",
      indexable: true,
      socialTitle: "YouTube Video Editing Service | EdiCut",
      socialDescription: "Professional YouTube video editing with 24-hour turnaround.",
      socialImageUrl: "https://edicut.com/images/edicut-homepage-share-2026.png",
    });
    expect(high.score).toBe(100);
    expect(high.grade).toBe("good");

    const low = evaluateSeoContentScore({
      path: "/some-page",
      title: "Hi",
      description: "Short",
      focusKeyword: "video editing",
      canonicalUrl: "",
      indexable: false,
    });
    expect(low.score).toBeLessThan(40);
    expect(low.grade).toBe("needs-work");
  });

  it("filters noise and aggregates real 404 paths by occurrence", () => {
    expect(normalizeTrackableNotFoundPath("/wp-login.php")).toBeNull();
    expect(normalizeTrackableNotFoundPath("/assets/app.js")).toBeNull();
    expect(normalizeTrackableNotFoundPath("/old-pricing/?utm=1#top")).toBe("/old-pricing");

    let log = upsertNotFoundEntry([], { path: "/old-pricing/", referrer: "https://youtube.com/watch?v=1", now: "2026-12-03T10:00:00Z" });
    log = upsertNotFoundEntry(log, { path: "/old-pricing?ref=x", now: "2026-12-03T11:00:00Z" });
    log = upsertNotFoundEntry(log, { path: "/legacy-video", now: "2026-12-03T12:00:00Z" });

    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ path: "/old-pricing", occurrences: 2, referrer: "https://youtube.com/watch" });
    expect(log[1]).toMatchObject({ path: "/legacy-video", occurrences: 1 });
  });

  it("validates IndexNow keys and submits only canonical edicut.com URLs", async () => {
    const key = generateIndexNowKey();
    expect(isValidIndexNowKey(key)).toBe(true);
    expect(isValidIndexNowKey("bad")).toBe(false);

    const mockFetch = vi.fn(async () => new Response(null, { status: 202 }));
    const result = await submitIndexNowUrls({
      key,
      urls: ["https://edicut.com/", "https://edicut.com/pricing", "https://evil.example/spam"],
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe(202);
    expect(result.submittedCount).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.host).toBe("edicut.com");
    expect(body.keyLocation).toBe("https://edicut.com/indexnow-key.txt");
    expect(body.urlList).toEqual(["https://edicut.com/", "https://edicut.com/pricing"]);
  });

  it("emits valid HowTo JSON-LD with numbered steps", () => {
    const howTo = createHowToStructuredData({
      name: "How to edit with EdiCut",
      description: "Three simple steps.",
      totalTime: "PT24H",
      steps: [
        { name: "Choose plan", text: "Pick a plan." },
        { name: "Share footage", text: "Send link." },
      ],
    });
    expect(howTo["@type"]).toBe("HowTo");
    expect(howTo.totalTime).toBe("PT24H");
    expect(howTo.step).toHaveLength(2);
    expect(howTo.step[1].position).toBe(2);
  });
});
