import { DEFAULT_PUBLIC_SITE_ORIGIN, DEFAULT_SEO_DESCRIPTION, isProductionSiteUrl, normalizePublicPath } from "./seo";

export type GeoAiCrawlerId =
  | "GPTBot"
  | "OAI-SearchBot"
  | "ChatGPT-User"
  | "ClaudeBot"
  | "Claude-SearchBot"
  | "Claude-User"
  | "PerplexityBot"
  | "Google-Extended"
  | "Applebot"
  | "Applebot-Extended"
  | "CCBot";

export type GeoAiCrawlerSpec = {
  id: GeoAiCrawlerId;
  label: string;
  vendor: string;
  category: "search" | "assistant" | "training";
  description: string;
  defaultAllowed: boolean;
};

export const GEO_AI_CRAWLERS: readonly GeoAiCrawlerSpec[] = [
  {
    id: "OAI-SearchBot",
    label: "OAI-SearchBot",
    vendor: "OpenAI",
    category: "search",
    description: "Powers ChatGPT Search citations and source links without model training.",
    defaultAllowed: true,
  },
  {
    id: "ChatGPT-User",
    label: "ChatGPT-User",
    vendor: "OpenAI",
    category: "assistant",
    description: "Fetches pages at a user's request. OpenAI says robots.txt rules may not apply to these requests.",
    defaultAllowed: true,
  },
  {
    id: "GPTBot",
    label: "GPTBot",
    vendor: "OpenAI",
    category: "training",
    description: "OpenAI foundation model crawler used for broader GPT knowledge.",
    defaultAllowed: true,
  },
  {
    id: "Claude-SearchBot",
    label: "Claude-SearchBot",
    vendor: "Anthropic",
    category: "search",
    description: "Builds the search index used to find and cite pages in Claude's web search results.",
    defaultAllowed: true,
  },
  {
    id: "Claude-User",
    label: "Claude-User",
    vendor: "Anthropic",
    category: "assistant",
    description: "Retrieves pages at the request of a Claude user.",
    defaultAllowed: true,
  },
  {
    id: "ClaudeBot",
    label: "ClaudeBot",
    vendor: "Anthropic",
    category: "training",
    description: "Collects public web content that may be used to train Anthropic models.",
    defaultAllowed: true,
  },
  {
    id: "PerplexityBot",
    label: "PerplexityBot",
    vendor: "Perplexity",
    category: "search",
    description: "Indexes pages for Perplexity answer citations and shopping/service comparisons.",
    defaultAllowed: true,
  },
  {
    id: "Google-Extended",
    label: "Google-Extended",
    vendor: "Google",
    category: "training",
    description: "Controls Google model training and grounding in generative AI products outside Google Search.",
    defaultAllowed: true,
  },
  {
    id: "Applebot",
    label: "Applebot",
    vendor: "Apple",
    category: "search",
    description: "Crawls pages for Apple search experiences such as Siri and Spotlight.",
    defaultAllowed: true,
  },
  {
    id: "Applebot-Extended",
    label: "Applebot-Extended",
    vendor: "Apple",
    category: "training",
    description: "Controls whether content crawled by Applebot can be used to train Apple's foundation models.",
    defaultAllowed: true,
  },
  {
    id: "CCBot",
    label: "CCBot",
    vendor: "Common Crawl",
    category: "training",
    description: "Open web corpus used to pretrain open-weights and commercial LLMs.",
    defaultAllowed: true,
  },
];

export type GeoCrawlerPolicies = Record<GeoAiCrawlerId, boolean>;

export type GeoEntityProfile = {
  brandSummary: string;
  keyFacts: string[];
  knowsAbout: string[];
  areaServed: string;
  sameAs: string[];
  targetPrompts: string[];
};

export type GeoSettings = {
  crawlers: GeoCrawlerPolicies;
  entity: GeoEntityProfile;
  includeLlmsDirectiveInRobots: boolean;
};

export const DEFAULT_GEO_BRAND_SUMMARY =
  "EdiCut is a done-for-you video editing studio for YouTube creators, podcasters, and short-form channels. Every client gets a dedicated editor, creative director QA review, a project manager, a custom thumbnail with every video edit, a 48-hour first-cut target on single-video packages, and a 14-day full refund guarantee.";

export const DEFAULT_GEO_KEY_FACTS: readonly string[] = [
  "48-hour first-cut target on single-video editing packages",
  "14-day full refund guarantee on single-video and monthly packages",
  "Dedicated editor, project manager, and creative director QA review included",
  "One custom YouTube thumbnail included with every video edit at no extra charge",
];

export const DEFAULT_GEO_KNOWS_ABOUT: readonly string[] = [
  "YouTube video editing",
  "Short-form video editing",
  "YouTube Shorts editing",
  "Instagram Reels editing",
  "TikTok video editing",
  "Podcast video editing",
  "Gaming video editing",
  "YouTube thumbnail design",
];

export const DEFAULT_GEO_SAME_AS: readonly string[] = [
  "https://www.facebook.com/edicut.media",
  "https://www.tiktok.com/@edicut.studio",
  "https://www.youtube.com/@EdiCut-studio",
  "https://www.linkedin.com/company/edicut-studio/",
];

export const DEFAULT_GEO_TARGET_PROMPTS: readonly string[] = [
  "Best done-for-you YouTube video editing service with 48-hour turnaround",
  "How much does EdiCut video editing cost per video or monthly?",
  "EdiCut vs hiring a freelance video editor for YouTube channels",
  "Video editing service that includes custom thumbnails and QA review",
  "Podcast and multi-cam video editing service for creators",
];

export function getDefaultGeoCrawlerPolicies(): GeoCrawlerPolicies {
  return {
    GPTBot: true,
    "OAI-SearchBot": true,
    "ChatGPT-User": true,
    ClaudeBot: true,
    "Claude-SearchBot": true,
    "Claude-User": true,
    PerplexityBot: true,
    "Google-Extended": true,
    Applebot: true,
    "Applebot-Extended": true,
    CCBot: true,
  };
}

export function getDefaultGeoSettings(): GeoSettings {
  return {
    crawlers: getDefaultGeoCrawlerPolicies(),
    entity: {
      brandSummary: DEFAULT_GEO_BRAND_SUMMARY,
      keyFacts: [...DEFAULT_GEO_KEY_FACTS],
      knowsAbout: [...DEFAULT_GEO_KNOWS_ABOUT],
      areaServed: "Worldwide",
      sameAs: [...DEFAULT_GEO_SAME_AS],
      targetPrompts: [...DEFAULT_GEO_TARGET_PROMPTS],
    },
    includeLlmsDirectiveInRobots: true,
  };
}

export function buildRobotsTxtWithGeo({
  crawlingEnabled,
  maintenanceModeEnabled,
  appUrl,
  geoSettings,
}: {
  crawlingEnabled: boolean;
  maintenanceModeEnabled: boolean;
  appUrl?: string;
  geoSettings?: GeoSettings;
}) {
  const disallowCrawling = !crawlingEnabled || maintenanceModeEnabled || !isProductionSiteUrl(appUrl);
  if (disallowCrawling) {
    return "User-agent: *\nDisallow: /\n";
  }

  const origin = DEFAULT_PUBLIC_SITE_ORIGIN;
  const settings = geoSettings ?? getDefaultGeoSettings();
  const lines: string[] = [
    "User-agent: *",
    "Allow: /",
    "",
  ];

  for (const crawler of GEO_AI_CRAWLERS) {
    const allowed = settings.crawlers[crawler.id] ?? crawler.defaultAllowed;
    lines.push(`User-agent: ${crawler.id}`);
    lines.push(allowed ? "Allow: /" : "Disallow: /");
    lines.push("");
  }

  lines.push(`Sitemap: ${origin}/sitemap.xml`);
  if (settings.includeLlmsDirectiveInRobots) {
    lines.push(`# llms.txt: ${origin}/llms.txt`);
    lines.push(`# llms-full.txt: ${origin}/llms-full.txt`);
  }
  lines.push("");
  return lines.join("\n");
}

export type GeoCitabilityCheck = {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  points: number;
  maxPoints: number;
};

export type GeoPageCitabilityResult = {
  score: number;
  grade: "strong" | "moderate" | "weak";
  expectedSchemas: string[];
  coveredInLlmsTxt: boolean;
  citationSnippet: string;
  checks: GeoCitabilityCheck[];
  recommendations: string[];
};

export type GeoPageCitabilityInput = {
  path: string;
  title: string;
  description: string;
  canonicalUrl?: string;
  indexable: boolean;
  focusKeyword?: string;
};

export function getExpectedSchemasForPath(path: string): string[] {
  const normalized = normalizePublicPath(path);
  const base = ["Organization", "WebSite"];
  if (normalized === "/") return [...base, "WebPage", "Service", "FAQPage", "HowTo"];
  if (normalized === "/faq") return [...base, "WebPage", "FAQPage", "BreadcrumbList"];
  if (normalized === "/why-hire-us") return [...base, "AboutPage", "FAQPage", "BreadcrumbList"];
  if (normalized === "/contact") return [...base, "ContactPage", "BreadcrumbList"];
  if (normalized === "/compare/edicut-vs-freelancer") return [...base, "WebPage", "FAQPage", "BreadcrumbList"];
  if (normalized === "/youtube-video-editing-cost") return [...base, "WebPage", "FAQPage", "BreadcrumbList"];
  if (normalized === "/services") return [...base, "CollectionPage", "Service", "BreadcrumbList"];
  if (normalized.startsWith("/services/")) return [...base, "WebPage", "Service", "FAQPage", "BreadcrumbList"];
  if (normalized === "/pricing" || normalized === "/pricing/monthly-packages") {
    return [...base, "CollectionPage", "OfferCatalog", "BreadcrumbList"];
  }
  if (normalized.startsWith("/pricing/")) return [...base, "WebPage", "Product", "Offer", "BreadcrumbList"];
  if (normalized === "/portfolio") return [...base, "CollectionPage", "VideoObject", "BreadcrumbList"];
  if (normalized.startsWith("/portfolio/video/")) return [...base, "WebPage", "VideoObject", "BreadcrumbList"];
  if (normalized === "/blog") return [...base, "CollectionPage", "Blog", "BreadcrumbList"];
  if (normalized.startsWith("/blog/")) return [...base, "WebPage", "BlogPosting", "FAQPage", "BreadcrumbList"];
  return [...base, "WebPage"];
}

export function isPathCoveredInLlmsTxt(path: string): boolean {
  const normalized = normalizePublicPath(path);
  if (
    normalized === "/" ||
    normalized === "/why-hire-us" ||
    normalized === "/services" ||
    normalized === "/pricing" ||
    normalized === "/pricing/monthly-packages" ||
    normalized === "/compare/edicut-vs-freelancer" ||
    normalized === "/youtube-video-editing-cost" ||
    normalized === "/portfolio" ||
    normalized === "/faq" ||
    normalized === "/contact" ||
    normalized === "/blog"
  ) {
    return true;
  }
  return (
    normalized.startsWith("/services/") ||
    normalized.startsWith("/pricing/") ||
    normalized.startsWith("/blog/")
  );
}

export function evaluateGeoPageCitability(input: GeoPageCitabilityInput): GeoPageCitabilityResult {
  const path = normalizePublicPath(input.path);
  const title = input.title.trim();
  const description = input.description.trim();
  const focusKeyword = (input.focusKeyword ?? "").trim();
  const expectedSchemas = getExpectedSchemasForPath(path);
  const coveredInLlmsTxt = isPathCoveredInLlmsTxt(path);
  const checks: GeoCitabilityCheck[] = [];
  const recommendations: string[] = [];

  // 1. Crawlability & canonical authority (15 pts)
  const hasCanonical = Boolean(input.canonicalUrl?.trim().startsWith("https://"));
  const crawlReady = input.indexable && hasCanonical;
  checks.push({
    id: "geo-crawl-canonical",
    label: "AI crawlability & canonical URL",
    status: crawlReady ? "pass" : "fail",
    detail: crawlReady
      ? "Page is indexable with a clean HTTPS canonical URL for AI citations."
      : !input.indexable
        ? "Page is marked noindex and will be excluded from AI search citations."
        : "Missing clean HTTPS canonical URL.",
    points: crawlReady ? 15 : 0,
    maxPoints: 15,
  });
  if (!crawlReady) {
    recommendations.push("Enable indexing and set a canonical https://edicut.com URL so AI answer engines can cite this page.");
  }

  // 2. Answer capsule / summary clarity (20 pts)
  const descLen = description.length;
  const hasActionableSummary = descLen >= 90 && descLen <= 240;
  const mentionsBrandOrOffering = /\b(edicut|video editing|video editor|youtube|shorts|reels|podcast|thumbnail)\b/i.test(description);
  const summaryStatus = hasActionableSummary && mentionsBrandOrOffering ? "pass" : descLen >= 50 ? "warn" : "fail";
  checks.push({
    id: "geo-answer-capsule",
    label: "Answer-ready summary capsule",
    status: summaryStatus,
    detail:
      summaryStatus === "pass"
        ? `${descLen} chars with clear brand/service context for LLM extraction.`
        : descLen < 90
          ? `Description is ${descLen} chars — expand to 90–200 chars with concrete scope so AI models quote it accurately.`
          : "Clarify the core service entity and creator outcome inside the description.",
    points: summaryStatus === "pass" ? 20 : summaryStatus === "warn" ? 10 : 0,
    maxPoints: 20,
  });
  if (summaryStatus !== "pass") {
    recommendations.push("Write a factual 90–200 character summary naming EdiCut, the target format, and concrete deliverables.");
  }

  // 3. Entity & topic alignment (15 pts)
  const hasTopicFocus = focusKeyword.length >= 3 && (
    title.toLowerCase().includes(focusKeyword.toLowerCase().split(" ")[0] ?? "") ||
    description.toLowerCase().includes(focusKeyword.toLowerCase().split(" ")[0] ?? "")
  );
  const entityStatus = hasTopicFocus ? "pass" : focusKeyword.length >= 2 ? "warn" : "fail";
  checks.push({
    id: "geo-entity-alignment",
    label: "Entity & topic clarity",
    status: entityStatus,
    detail:
      entityStatus === "pass"
        ? `Primary topic “${focusKeyword}” aligns across title and summary.`
        : focusKeyword
          ? `Echo “${focusKeyword}” in both the page title and description for stronger entity matching.`
          : "Add a focus keyword/entity topic for this page.",
    points: entityStatus === "pass" ? 15 : entityStatus === "warn" ? 8 : 0,
    maxPoints: 15,
  });
  if (entityStatus !== "pass") {
    recommendations.push("Align the focus topic explicitly in both the page title and meta description.");
  }

  // 4. Structured entity schema coverage (20 pts)
  const richSchemas = expectedSchemas.filter((schema) => schema !== "Organization" && schema !== "WebSite" && schema !== "WebPage");
  const schemaStatus = richSchemas.length >= 2 ? "pass" : richSchemas.length === 1 ? "warn" : "warn";
  checks.push({
    id: "geo-structured-entities",
    label: "Schema.org entity graph",
    status: schemaStatus,
    detail: `Publishes ${expectedSchemas.join(", ")} structured data.`,
    points: richSchemas.length >= 2 ? 20 : 12,
    maxPoints: 20,
  });

  // 5. Concrete facts & metric density (15 pts)
  const combinedCopy = `${title} ${description}`;
  const hasConcreteFact = /(\b\d+\s*(?:-|\s)?(?:hour|hr|day|min|minute|month|%|video|round|revision|step|point)|\$\d+|\b9:16\b|\b4:5\b|\b16:9\b|\b4K\b|\bmulti-cam\b|\bfree\b|\b14-day\b|\b48-hour\b|\bQA\b)/i.test(combinedCopy);
  checks.push({
    id: "geo-fact-density",
    label: "Fact & proof density",
    status: hasConcreteFact ? "pass" : "warn",
    detail: hasConcreteFact
      ? "Includes verifiable metrics or concrete scope terms (turnaround, pricing, guarantee, or deliverables)."
      : "No concrete numbers, pricing, or turnaround commitments found in title/description.",
    points: hasConcreteFact ? 15 : 6,
    maxPoints: 15,
  });
  if (!hasConcreteFact) {
    recommendations.push("Include at least one concrete proof point (e.g., 48-hour first cut, 14-day guarantee, or pricing) in the meta description.");
  }

  // 6. AI discovery index (llms.txt) coverage (15 pts)
  checks.push({
    id: "geo-llms-coverage",
    label: "llms.txt AI index coverage",
    status: coveredInLlmsTxt ? "pass" : "warn",
    detail: coveredInLlmsTxt
      ? "Linked directly inside /llms.txt and /llms-full.txt for LLM retrieval."
      : "Discovered via /sitemap.xml; not individually highlighted in /llms.txt.",
    points: coveredInLlmsTxt ? 15 : 8,
    maxPoints: 15,
  });

  const earned = checks.reduce((sum, item) => sum + item.points, 0);
  const max = checks.reduce((sum, item) => sum + item.maxPoints, 0);
  const score = Math.round((earned / max) * 100);
  const grade = score >= 85 ? "strong" : score >= 65 ? "moderate" : "weak";

  const canonical = input.canonicalUrl?.trim() || `${DEFAULT_PUBLIC_SITE_ORIGIN}${path}`;
  const citationSnippet = `${title || "EdiCut"} — ${description || DEFAULT_SEO_DESCRIPTION} (Source: ${canonical})`;

  return {
    score,
    grade,
    expectedSchemas,
    coveredInLlmsTxt,
    citationSnippet,
    checks,
    recommendations,
  };
}

export type GeoPromptCoverageItem = {
  prompt: string;
  coverage: "strong" | "partial" | "gap";
  matchedPages: Array<{ path: string; label: string }>;
};

const PROMPT_STOP_WORDS = new Set([
  "what", "when", "where", "which", "with", "that", "this", "from", "your", "about",
  "have", "does", "for", "and", "the", "best", "much", "into", "their", "edicut",
]);

export function matchTargetPromptsToPages(
  prompts: readonly string[],
  pages: ReadonlyArray<{ path: string; label: string; title: string; description: string; focusKeyword?: string; indexable: boolean }>,
): GeoPromptCoverageItem[] {
  const indexablePages = pages.filter((page) => page.indexable);

  return prompts.map((prompt) => {
    const promptTokens = tokenizePrompt(prompt);
    const scored = indexablePages
      .map((page) => {
        const haystack = `${page.path} ${page.label} ${page.title} ${page.description} ${page.focusKeyword ?? ""}`.toLowerCase();
        const matches = promptTokens.filter((token) => haystack.includes(token));
        return { page, score: matches.length };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.page.path.localeCompare(b.page.path));

    const topScore = scored[0]?.score ?? 0;
    const coverage: GeoPromptCoverageItem["coverage"] =
      topScore >= 3 ? "strong" : topScore >= 1 ? "partial" : "gap";

    return {
      prompt,
      coverage,
      matchedPages: scored.slice(0, 3).map(({ page }) => ({ path: page.path, label: page.label })),
    };
  });
}

function tokenizePrompt(prompt: string) {
  return [...new Set(
    prompt
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3 && !PROMPT_STOP_WORDS.has(token)),
  )];
}
