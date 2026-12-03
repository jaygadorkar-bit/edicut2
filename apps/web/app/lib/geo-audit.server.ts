import { GEO_AI_CRAWLERS, type GeoAiCrawlerId } from "./geo";
import { PUBLIC_PAGE_PATHS } from "./public-pages";
import { DEFAULT_PUBLIC_SITE_ORIGIN } from "./seo";
import { parseRobotsGroups } from "./robots-txt.server";
import type { SeoAuditFetch } from "./seo-audit.server";

const SITE_ORIGIN = new URL(DEFAULT_PUBLIC_SITE_ORIGIN);
const OWNED_HOSTNAMES = new Set(["edicut.com", "www.edicut.com"]);
const MAX_GEO_AUDIT_PAGES = 40;
const MAX_HTML_BYTES = 512_000;
const MAX_TEXT_BYTES = 256_000;
const CRAWLER_PROBE_PATH = "/services/youtube-video-editing";
const SEARCH_CRAWLERS = GEO_AI_CRAWLERS.filter((crawler) => crawler.category === "search");

export type GeoAuditFinding = {
  id: string;
  severity: "error" | "warning" | "notice";
  title: string;
  detail: string;
  pagePath?: string;
  recommendation: string;
};

export type GeoBotAccessStatus = {
  id: GeoAiCrawlerId;
  vendor: string;
  category: "search" | "assistant" | "training";
  allowed: boolean;
  ruleSource: "explicit" | "wildcard" | "unreachable";
};

type GeoCrawlerProbe = {
  id: GeoAiCrawlerId;
  status: number | null;
  outcome: "html" | "challenge" | "non-html" | "http-error" | "unreachable";
};

export type GeoAuditedPage = {
  path: string;
  status: number | null;
  schemaTypes: string[];
  questionHeadings: number;
  wordCount: number;
  hasConcreteFacts: boolean;
  indexable: boolean;
  geoScore: number;
};

export type GeoTechnicalAuditResult = {
  origin: string;
  auditedAt: string;
  overallScore: number;
  pillars: {
    aiDiscovery: number;
    botAccess: number;
    structuredData: number;
    citability: number;
  };
  llmsTxt: {
    status: number | null;
    bytes: number;
    headingCount: number;
    linkCount: number;
  };
  llmsFullTxt: {
    status: number | null;
    bytes: number;
    headingCount: number;
    linkCount: number;
  };
  crawlerAccess: GeoBotAccessStatus[];
  crawlerProbe: { path: string; results: GeoCrawlerProbe[] };
  pages: GeoAuditedPage[];
  findings: GeoAuditFinding[];
};

export type RunGeoAuditOptions = {
  fetchImpl?: SeoAuditFetch;
  maxPages?: number;
  concurrency?: number;
  timeoutMs?: number;
};

export async function runGeoTechnicalAudit(
  options: RunGeoAuditOptions = {},
): Promise<GeoTechnicalAuditResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxPages = clampInt(options.maxPages, Math.min(PUBLIC_PAGE_PATHS.length, 24), 1, MAX_GEO_AUDIT_PAGES);
  const concurrency = clampInt(options.concurrency, 6, 1, 8);
  const timeoutMs = clampInt(options.timeoutMs, 4_000, 500, 10_000);
  const auditedAt = new Date().toISOString();

  const [robotsRes, llmsRes, llmsFullRes, crawlerProbeResults] = await Promise.all([
    fetchEdicutResource("/robots.txt", fetchImpl, timeoutMs, MAX_TEXT_BYTES, "text/plain"),
    fetchEdicutResource("/llms.txt", fetchImpl, timeoutMs, MAX_TEXT_BYTES, "text/markdown,text/plain"),
    fetchEdicutResource("/llms-full.txt", fetchImpl, timeoutMs, MAX_TEXT_BYTES, "text/markdown,text/plain"),
    mapWithConcurrency(SEARCH_CRAWLERS, concurrency, ({ id }) => probeSearchCrawler(id, fetchImpl, timeoutMs)),
  ]);

  const llmsStats = inspectLlmsMarkdown(llmsRes.text);
  const llmsFullStats = inspectLlmsMarkdown(llmsFullRes.text);
  const crawlerAccess = evaluateRobotsForAiCrawlers(robotsRes.status, robotsRes.text);

  const targetPaths = PUBLIC_PAGE_PATHS.slice(0, maxPages);
  const pages = await mapWithConcurrency(targetPaths, concurrency, (path) =>
    auditGeoPage(path, fetchImpl, timeoutMs),
  );

  const findings: GeoAuditFinding[] = [];

  // 1. AI Discovery Pillar (0-100)
  let aiDiscovery = 0;
  if (llmsRes.status === 200) {
    aiDiscovery += 35;
    if (llmsStats.headingCount >= 3 && llmsStats.linkCount >= 5) aiDiscovery += 20;
    else {
      findings.push({
        id: "geo-llms-thin",
        severity: "warning",
        title: "llms.txt structure is thin",
        detail: `/llms.txt returned ${llmsStats.headingCount} headings and ${llmsStats.linkCount} links.`,
        pagePath: "/llms.txt",
        recommendation: "Include clear Markdown sections and canonical links for core pages, services, pricing, and guides.",
      });
    }
  } else {
    findings.push({
      id: "geo-llms-missing",
      severity: "error",
      title: "llms.txt is unreachable",
      detail: `/llms.txt returned ${llmsRes.status === null ? "no response" : `HTTP ${llmsRes.status}`}.`,
      pagePath: "/llms.txt",
      recommendation: "Ensure /llms.txt returns HTTP 200 with structured Markdown for AI assistants.",
    });
  }

  if (llmsFullRes.status === 200) {
    aiDiscovery += 30;
    if (llmsFullStats.bytes >= 2_000) aiDiscovery += 15;
    else {
      findings.push({
        id: "geo-llms-full-thin",
        severity: "notice",
        title: "llms-full.txt has limited detail",
        detail: `/llms-full.txt is ${llmsFullStats.bytes} bytes.`,
        pagePath: "/llms-full.txt",
        recommendation: "Expand /llms-full.txt with detailed deliverables, package specifications, and FAQs.",
      });
    }
  } else {
    findings.push({
      id: "geo-llms-full-missing",
      severity: "warning",
      title: "llms-full.txt is unreachable",
      detail: `/llms-full.txt returned ${llmsFullRes.status === null ? "no response" : `HTTP ${llmsFullRes.status}`}.`,
      pagePath: "/llms-full.txt",
      recommendation: "Serve /llms-full.txt so deep-research agents can inspect full service and pricing specs.",
    });
  }

  // 2. AI Bot Access Pillar (0-100)
  const blockedSearch = crawlerAccess.filter((bot) => bot.category === "search" && !bot.allowed);
  const botAccess = robotsRes.status === 200
    ? Math.round((1 - blockedSearch.length / SEARCH_CRAWLERS.length) * 100)
    : 0;

  if (robotsRes.status !== 200) {
    findings.push({
      id: "geo-robots-unreachable",
      severity: "error",
      title: "robots.txt unavailable for AI crawler audit",
      detail: `/robots.txt returned ${robotsRes.status === null ? "no response" : `HTTP ${robotsRes.status}`}.`,
      pagePath: "/robots.txt",
      recommendation: "Restore /robots.txt so AI search crawlers can verify crawl permissions.",
    });
  } else if (blockedSearch.length > 0) {
    const blockedIds = blockedSearch.map((bot) => bot.id).join(", ");
    findings.push({
      id: "geo-search-bots-blocked",
      severity: "warning",
      title: "AI search bots blocked by robots.txt at the homepage",
      detail: `Blocked search bots: ${blockedIds}.`,
      pagePath: "/robots.txt",
      recommendation: `Review the rules for ${blockedIds} if EdiCut should appear in those search experiences.`,
    });
  }

  for (const probe of crawlerProbeResults) {
    if (probe.outcome === "html") continue;
    const detail = probe.outcome === "challenge"
      ? "a Cloudflare challenge"
      : probe.outcome === "non-html" ? "a non-HTML response" : "an unsuccessful response";
    findings.push({
      id: `geo-crawler-probe-${probe.id}`,
      severity: "warning",
      title: "Search crawler HTTP check failed",
      detail: `A request using ${probe.id} received ${detail} (${probe.status === null ? "no HTTP status" : `HTTP ${probe.status}`}).`,
      pagePath: CRAWLER_PROBE_PATH,
      recommendation: "Check the service page response and review verified crawler traffic in Cloudflare.",
    });
  }

  // 3. Structured Data & 4. Citability Pillars
  const livePages = pages.filter((page) => page.status === 200);
  const pagesWithSchema = livePages.filter((page) => page.schemaTypes.length >= 2).length;
  const structuredData = livePages.length > 0
    ? Math.round((pagesWithSchema / livePages.length) * 100)
    : 0;
  const citability = livePages.length > 0
    ? Math.round(livePages.reduce((sum, page) => sum + page.geoScore, 0) / livePages.length)
    : 0;

  for (const page of pages) {
    if (page.status !== 200) {
      findings.push({
        id: `geo-http-${page.path}`,
        severity: "error",
        title: "Public page unavailable for AI retrieval",
        detail: `${page.path} returned ${page.status === null ? "no response" : `HTTP ${page.status}`}.`,
        pagePath: page.path,
        recommendation: "Ensure every public page returns HTTP 200 with canonical HTML content.",
      });
      continue;
    }
    if (page.schemaTypes.length === 0) {
      findings.push({
        id: `geo-no-jsonld-${page.path}`,
        severity: "warning",
        title: "Missing JSON-LD entity graph",
        detail: `${page.path} had no readable application/ld+json blocks.`,
        pagePath: page.path,
        recommendation: "Emit Schema.org JSON-LD (Organization, WebPage, Service, FAQPage, or BlogPosting) for entity clarity.",
      });
    }
    if (!page.indexable) {
      findings.push({
        id: `geo-noindex-${page.path}`,
        severity: "warning",
        title: "Page excluded by noindex directive",
        detail: `${page.path} has a robots noindex directive, preventing AI search grounding.`,
        pagePath: page.path,
        recommendation: "Remove noindex on public pages that should appear in AI answers.",
      });
    }
    if (page.wordCount < 180) {
      findings.push({
        id: `geo-thin-copy-${page.path}`,
        severity: "notice",
        title: "Low answer-ready word depth",
        detail: `${page.path} rendered ${page.wordCount} visible words.`,
        pagePath: page.path,
        recommendation: "Add structured answers, concrete deliverables, or FAQs to improve LLM citation confidence.",
      });
    }
  }

  const overallScore = Math.round(
    aiDiscovery * 0.25 +
    botAccess * 0.25 +
    structuredData * 0.25 +
    citability * 0.25,
  );

  return {
    origin: SITE_ORIGIN.origin,
    auditedAt,
    overallScore,
    pillars: { aiDiscovery, botAccess, structuredData, citability },
    llmsTxt: { status: llmsRes.status, ...llmsStats },
    llmsFullTxt: { status: llmsFullRes.status, ...llmsFullStats },
    crawlerAccess,
    crawlerProbe: { path: CRAWLER_PROBE_PATH, results: crawlerProbeResults },
    pages,
    findings: findings.slice(0, 100),
  };
}

export function evaluateRobotsForAiCrawlers(status: number | null, robotsText: string): GeoBotAccessStatus[] {
  if (status !== 200) {
    return GEO_AI_CRAWLERS.map((crawler) => ({
      id: crawler.id,
      vendor: crawler.vendor,
      category: crawler.category,
      allowed: false,
      ruleSource: "unreachable",
    }));
  }

  const blocks = parseRobotsGroups(robotsText);
  const wildcardBlock = blocks.get("*");

  return GEO_AI_CRAWLERS.map((crawler) => {
    const specific = blocks.get(crawler.id.toLowerCase());
    if (specific) {
      return {
        id: crawler.id,
        vendor: crawler.vendor,
        category: crawler.category,
        allowed: isRootAllowed(specific),
        ruleSource: "explicit",
      };
    }
    return {
      id: crawler.id,
      vendor: crawler.vendor,
      category: crawler.category,
      allowed: wildcardBlock ? isRootAllowed(wildcardBlock) : true,
      ruleSource: "wildcard",
    };
  });
}

function isRootAllowed(rules: { allow: string[]; disallow: string[] }) {
  // Only patterns that can match the homepage path `/` contribute to this check.
  const longestMatch = (patterns: string[]) => patterns.reduce((length, pattern) =>
    /^\/\**\$?$/.test(pattern) ? Math.max(length, pattern.length) : length, 0);
  return longestMatch(rules.allow) >= longestMatch(rules.disallow);
}

function inspectLlmsMarkdown(text: string) {
  const headingCount = (text.match(/^#{1,4}\s+.+/gm) ?? []).length;
  const linkCount = (text.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) ?? []).length;
  return {
    bytes: new TextEncoder().encode(text).byteLength,
    headingCount,
    linkCount,
  };
}

async function auditGeoPage(path: string, fetchImpl: SeoAuditFetch, timeoutMs: number): Promise<GeoAuditedPage> {
  const res = await fetchEdicutResource(path, fetchImpl, timeoutMs, MAX_HTML_BYTES, "text/html");
  if (res.status !== 200) {
    return {
      path,
      status: res.status,
      schemaTypes: [],
      questionHeadings: 0,
      wordCount: 0,
      hasConcreteFacts: false,
      indexable: false,
      geoScore: 0,
    };
  }

  const schemaTypes = extractJsonLdTypes(res.text);
  const questionHeadings = [...res.text.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]\s*>/gi)]
    .map((m) => stripTags(m[1]))
    .filter((text) => text.includes("?")).length;
  const bodyMatch = res.text.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  const visibleText = stripTags((bodyMatch ? bodyMatch[1] : res.text).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
  const wordCount = visibleText ? visibleText.split(/\s+/).filter(Boolean).length : 0;
  const hasConcreteFacts = /(\b\d+\s*(?:-|\s)?(?:hour|hr|day|min|minute|month|%|video|revision)|\$\d+|\b14-day\b|\b48-hour\b)/i.test(visibleText);
  const robotsMeta = extractMetaContent(res.text, "robots");
  const indexable = !/(?:^|[,\s])(?:noindex|none)(?:$|[,\s])/i.test(robotsMeta);

  let geoScore = 0;
  if (indexable) geoScore += 20;
  if (schemaTypes.length >= 2) geoScore += 25;
  else if (schemaTypes.length === 1) geoScore += 12;
  if (questionHeadings >= 1) geoScore += 20;
  if (wordCount >= 300) geoScore += 20;
  else if (wordCount >= 150) geoScore += 10;
  if (hasConcreteFacts) geoScore += 15;

  return {
    path,
    status: res.status,
    schemaTypes,
    questionHeadings,
    wordCount,
    hasConcreteFacts,
    indexable,
    geoScore,
  };
}

export function extractJsonLdTypes(html: string): string[] {
  const types = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const raw = match[1].trim();
    if (!raw) continue;
    try {
      collectSchemaTypes(JSON.parse(raw), types);
    } catch {
      // Ignore invalid JSON-LD snippet
    }
  }
  return [...types];
}

function collectSchemaTypes(node: unknown, types: Set<string>) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, types);
    return;
  }
  const record = node as Record<string, unknown>;
  const rawType = record["@type"];
  if (typeof rawType === "string" && rawType.trim()) types.add(rawType.trim());
  else if (Array.isArray(rawType)) {
    for (const entry of rawType) {
      if (typeof entry === "string" && entry.trim()) types.add(entry.trim());
    }
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === "object") collectSchemaTypes(value, types);
  }
}

function extractMetaContent(html: string, name: string): string {
  const target = name.toLowerCase();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const nameMatch = tag.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const metaName = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? "").trim().toLowerCase();
    if (metaName !== target) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    return (contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? "").trim();
  }
  return "";
}

function stripTags(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

async function fetchEdicutResource(
  path: string,
  fetchImpl: SeoAuditFetch,
  timeoutMs: number,
  maxBytes: number,
  accept: string,
  userAgent?: GeoAiCrawlerId,
): Promise<{ status: number | null; text: string; headers?: Headers }> {
  const url = new URL(path, SITE_ORIGIN);
  if (url.protocol !== "https:" || !OWNED_HOSTNAMES.has(url.hostname.toLowerCase())) {
    return { status: null, text: "" };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { Accept: accept, ...(userAgent ? { "User-Agent": userAgent } : {}) },
    });
    if (response.url) {
      try {
        const resolved = new URL(response.url);
        if (resolved.protocol !== "https:" || !OWNED_HOSTNAMES.has(resolved.hostname.toLowerCase())) {
          await response.body?.cancel().catch(() => undefined);
          return { status: null, text: "" };
        }
      } catch {
        await response.body?.cancel().catch(() => undefined);
        return { status: null, text: "" };
      }
    }
    const contentLength = Number(response.headers.get("content-length"));
    if (maxBytes === 0 || (Number.isFinite(contentLength) && contentLength > maxBytes)) {
      await response.body?.cancel().catch(() => undefined);
      return { status: response.status, text: "", headers: response.headers };
    }
    const text = await readBoundedText(response, maxBytes);
    return { status: response.status, text };
  } catch {
    return { status: null, text: "" };
  } finally {
    clearTimeout(timeout);
  }
}

async function probeSearchCrawler(id: GeoAiCrawlerId, fetchImpl: SeoAuditFetch, timeoutMs: number): Promise<GeoCrawlerProbe> {
  const { status, headers } = await fetchEdicutResource(CRAWLER_PROBE_PATH, fetchImpl, timeoutMs, 0, "text/html", id);
  const contentType = headers?.get("content-type")?.split(";")[0].trim().toLowerCase();
  let outcome: GeoCrawlerProbe["outcome"];
  if (status === null) outcome = "unreachable";
  else if (headers?.get("cf-mitigated") === "challenge") outcome = "challenge";
  else if (status !== 200) outcome = "http-error";
  else outcome = contentType === "text/html" ? "html" : "non-html";
  return { id, status, outcome };
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - bytesRead;
      if (value.byteLength > remaining) {
        text += decoder.decode(value.subarray(0, Math.max(0, remaining)), { stream: true });
        await reader.cancel();
        break;
      }
      bytesRead += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (bytesRead >= maxBytes) {
        await reader.cancel();
        break;
      }
    }
    text += decoder.decode();
  } catch {
    await reader.cancel().catch(() => undefined);
  }
  return text;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value as number)));
}

async function mapWithConcurrency<T, R>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}
