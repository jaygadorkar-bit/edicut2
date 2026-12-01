#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../../..");
const ORIGIN = "https://edicut.com";
const DEFAULT_OUTPUT = resolve(REPO_ROOT, "artifacts/seo-2026-11-14/live-audit.json");
const CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const args = parseArgs(process.argv.slice(2));
const outputPath = args.baseline ? beforePath(args.output) : args.output;
const startedAt = new Date().toISOString();
const issues = [];
const pageReports = [];

function parseArgs(argv) {
  let output = DEFAULT_OUTPUT;
  let baseline = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--baseline") {
      baseline = true;
    } else if (arg === "--output") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error("--output requires a file path.");
      output = resolve(REPO_ROOT, value);
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write("Usage: node apps/web/scripts/audit-public-seo.mjs [--baseline] [--output <repo-relative-path>]\n");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  assertPathInsideRepo(output, "Report output");
  return { output, baseline };
}

function beforePath(path) {
  return path.toLowerCase().endsWith(".json") ? path.slice(0, -5) + ".before.json" : `${path}.before.json`;
}

function assertPathInsideRepo(path, label) {
  const relativePath = relative(REPO_ROOT, path);
  if (isAbsolute(relativePath) || relativePath === "" || relativePath === ".." || relativePath.startsWith(`..${sep}`) || resolve(path) === REPO_ROOT) {
    throw new Error(`${label} must be a file path inside the repository.`);
  }
}

function issue(code, message, url) {
  issues.push({ code, ...(url ? { url } : {}), message });
}

function decodeHtml(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    const codePoint = lower.startsWith("#x") ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
  });
}

function parseAttributes(tag) {
  const attrs = {};
  const attrText = tag.replace(/^<\/?[a-z][^\s/>]*/i, "").replace(/\/?\s*>$/, "");
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  for (const match of attrText.matchAll(pattern)) {
    attrs[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attrs;
}

function allTags(html, name) {
  const pattern = new RegExp(`<${name}\\b[^>]*>`, "gi");
  return [...html.matchAll(pattern)].map(([tag]) => parseAttributes(tag));
}

function textContent(html, tag) {
  const match = html.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "i"));
  return match ? decodeHtml(match[1].replace(/<[^>]*>/g, "").trim()) : "";
}

function decodeXml(value) {
  return decodeHtml(value);
}

function parseJsonLd(html, pageUrl) {
  const scripts = [];
  const scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi) ?? [];
  for (const scriptTag of scriptTags) {
    const openingTag = scriptTag.slice(0, scriptTag.indexOf(">") + 1);
    if ((parseAttributes(openingTag).type ?? "").toLowerCase() !== "application/ld+json") continue;
    const json = scriptTag.slice(openingTag.length, scriptTag.toLowerCase().lastIndexOf("</script")).trim();
    try {
      scripts.push(JSON.parse(json));
    } catch (error) {
      issue("invalid-jsonld", `Invalid JSON-LD: ${error instanceof Error ? error.message : String(error)}`, pageUrl);
    }
  }
  return scripts;
}

function walkObjects(value, callback) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walkObjects(item, callback);
    return;
  }
  callback(value);
  for (const child of Object.values(value)) walkObjects(child, callback);
}

function schemaObjects(scripts) {
  const objects = [];
  for (const script of scripts) walkObjects(script, object => objects.push(object));
  return objects;
}

function typesOf(object) {
  const value = object["@type"];
  return new Set((Array.isArray(value) ? value : value ? [value] : []).filter(type => typeof type === "string"));
}

function hasType(objects, type) {
  return objects.some(object => typesOf(object).has(type));
}

function pageSchemaRequirements(pathname, baseline) {
  if (baseline) return [];
  const requirements = ["Organization", "WebSite"];
  if (pathname === "/") return [...requirements, "WebPage"];
  if (pathname === "/why-hire-us") return [...requirements, "AboutPage"];
  if (pathname === "/services") return [...requirements, "CollectionPage"];
  if (pathname.startsWith("/services/")) return [...requirements, "WebPage", "Service", "BreadcrumbList"];
  if (pathname === "/pricing" || pathname === "/pricing/monthly-packages") return [...requirements, "CollectionPage"];
  if (pathname.startsWith("/pricing/")) return [...requirements, "WebPage", "Service", "Offer", "BreadcrumbList", "VideoObject"];
  if (pathname === "/portfolio" || pathname === "/blog") return [...requirements, "CollectionPage"];
  if (pathname.startsWith("/portfolio/video/")) return [...requirements, "WebPage", "VideoObject", "BreadcrumbList"];
  if (pathname === "/contact") return [...requirements, "ContactPage"];
  if (pathname.startsWith("/blog/")) return [...requirements, "BlogPosting"];
  return [...requirements, "WebPage"];
}

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, {
    ...options,
    // AbortSignal.timeout remains live while callers consume the response body,
    // unlike a timer cleared as soon as fetch resolves its headers.
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { "User-Agent": "EdiCutPublicSEOAudit/1.0", ...(options.headers ?? {}) },
  });
}

async function readBoundedText(response) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) throw new Error(`Response exceeds ${MAX_RESPONSE_BYTES} bytes.`);
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error(`Response exceeds ${MAX_RESPONSE_BYTES} bytes.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

async function mapLimit(values, concurrency, callback) {
  const results = new Array(values.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor++;
      try {
        results[index] = await callback(values[index], index);
      } catch (error) {
        results[index] = { error: error instanceof Error ? error.message : String(error) };
      }
    }
  }));
  return results;
}

function normalizedUrl(value, base) {
  try {
    const url = new URL(value, base);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function isIndexable(html, response, pageUrl) {
  const robots = allTags(html, "meta").filter(attrs => (attrs.name ?? "").toLowerCase() === "robots");
  if (robots.length !== 1) issue("robots-meta-count", `Expected exactly one robots meta tag, found ${robots.length}.`, pageUrl);
  const directive = (robots[0]?.content ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!directive.includes("index") || !directive.includes("follow") || directive.includes("noindex") || directive.includes("nofollow")) {
    issue("robots-meta", `Expected index, follow robots meta; found ${robots[0]?.content ?? "none"}.`, pageUrl);
  }
  const header = response.headers.get("x-robots-tag")?.toLowerCase() ?? "";
  if (/\bnoindex\b/.test(header) || /\bnofollow\b/.test(header)) issue("robots-header", `Indexable page has X-Robots-Tag: ${header}.`, pageUrl);
}

function collectInternalLinks(html, pageUrl, sitemapSet, incoming) {
  const sourcePath = new URL(pageUrl).pathname;
  const links = new Set();
  for (const attrs of allTags(html, "a")) {
    const href = attrs.href?.trim();
    if (!href || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(href)) continue;
    const target = normalizedUrl(href, pageUrl);
    if (!target || new URL(target).origin !== ORIGIN) continue;
    const targetUrl = new URL(target);
    const path = targetUrl.pathname === "/" ? "/" : targetUrl.pathname.replace(/\/+$/, "");
    if (/^\/(?:blog|services|pricing)\//i.test(path) && !sitemapSet.has(path)) {
      issue("internal-target-missing", `Internal link points to ${path}, which is not in the sitemap.`, pageUrl);
    }
    if (sitemapSet.has(path)) links.add(path);
  }
  for (const targetPath of links) {
    if (targetPath !== sourcePath) incoming.set(targetPath, (incoming.get(targetPath) ?? 0) + 1);
  }
  return [...links];
}

function validateStructuredData({ path, url, html, scripts, objects, baseline }) {
  const required = pageSchemaRequirements(path, baseline);
  for (const type of required) {
    if (!hasType(objects, type)) issue("schema-missing", `Missing required ${type} JSON-LD.`, url);
  }

  if (path.startsWith("/pricing/")) {
    const offers = objects.filter(object => typesOf(object).has("Offer"));
    const validOffer = offers.some(offer => typeof offer.price === "number" || (typeof offer.price === "string" && /^\d+(?:\.\d+)?$/.test(offer.price)));
    if (offers.length && !validOffer) issue("offer-price", "Offer does not have a numeric price.", url);

    const video = objects.find(object => typesOf(object).has("VideoObject"));
    const videoElements = [...html.matchAll(/<video\b[^>]*>[\s\S]*?<\/video\s*>/gi)].map(([tag]) => tag);
    const actualSources = new Set();
    const actualPosters = new Set();
    for (const tag of videoElements) {
      const open = tag.slice(0, tag.indexOf(">") + 1);
      const videoAttrs = parseAttributes(open);
      if (videoAttrs.src) actualSources.add(normalizedUrl(videoAttrs.src, url));
      if (videoAttrs.poster) actualPosters.add(normalizedUrl(videoAttrs.poster, url));
      for (const sourceTag of tag.match(/<source\b[^>]*>/gi) ?? []) {
        const src = parseAttributes(sourceTag).src;
        if (src) actualSources.add(normalizedUrl(src, url));
      }
    }
    if (video) {
      if (!video.contentUrl || !actualSources.has(normalizedUrl(video.contentUrl, url))) {
        issue("video-content-url", "VideoObject contentUrl does not match a rendered video player source.", url);
      }
      if (!video.thumbnailUrl || !actualPosters.has(normalizedUrl(video.thumbnailUrl, url))) {
        issue("video-thumbnail", "VideoObject thumbnailUrl does not match a rendered video player poster.", url);
      }
    }
  }
}

function collectLocalAssetUrls(html, scripts, pageUrl) {
  const assets = new Set();
  const add = value => {
    if (typeof value !== "string") return;
    const absolute = normalizedUrl(value, pageUrl);
    if (absolute && new URL(absolute).origin === ORIGIN) assets.add(absolute);
  };
  for (const attrs of allTags(html, "meta")) {
    if (["og:image", "twitter:image"].includes((attrs.property ?? attrs.name ?? "").toLowerCase())) add(attrs.content);
  }
  for (const attrs of allTags(html, "link")) {
    if (["icon", "apple-touch-icon"].includes((attrs.rel ?? "").toLowerCase())) add(attrs.href);
  }
  for (const script of scripts) walkObjects(script, object => {
    add(object.logo);
    add(object.thumbnailUrl);
    add(object.contentUrl);
  });
  return [...assets];
}

async function fetchSitemap() {
  const url = `${ORIGIN}/sitemap.xml`;
  const response = await fetchWithTimeout(url, { redirect: "manual" });
  const body = await readBoundedText(response);
  if (response.status !== 200) throw new Error(`Sitemap returned HTTP ${response.status}.`);
  if (!/^application\/(?:xml|xhtml\+xml)|^text\/xml/i.test(response.headers.get("content-type") ?? "")) {
    issue("sitemap-content-type", `Sitemap has unexpected content type: ${response.headers.get("content-type") ?? "missing"}.`, url);
  }
  const urls = [...body.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map(match => decodeXml(match[1].trim()));
  if (!urls.length) throw new Error("Sitemap contains no <loc> entries.");
  const paths = [];
  const seen = new Set();
  for (const value of urls) {
    let urlValue;
    try {
      urlValue = new URL(value);
    } catch {
      issue("sitemap-url", `Invalid sitemap URL: ${value}`, url);
      continue;
    }
    if (urlValue.origin !== ORIGIN || urlValue.protocol !== "https:" || urlValue.search || urlValue.hash) {
      issue("sitemap-url", `Sitemap URL is not a clean canonical HTTPS URL: ${value}`, url);
      continue;
    }
    const path = urlValue.pathname === "/" ? "/" : urlValue.pathname.replace(/\/+$/, "");
    if (urlValue.pathname !== (path === "/" ? "/" : path)) issue("sitemap-trailing-slash", `Sitemap URL has a trailing slash: ${value}`, url);
    if (seen.has(path)) issue("sitemap-duplicate", `Duplicate sitemap path: ${path}`, url);
    seen.add(path);
    paths.push(path);
  }
  return { url, paths: [...new Set(paths)], response };
}

async function auditPage(path, sitemapSet, incoming, baseline) {
  const url = new URL(path, `${ORIGIN}/`).toString();
  const response = await fetchWithTimeout(url, { redirect: "manual" });
  const contentType = response.headers.get("content-type") ?? "";
  const html = await readBoundedText(response);
  const report = { path, url, status: response.status, canonical: null, title: "", description: "", h1Count: 0, schemaTypes: [], outgoingInternalLinks: [], assets: [] };

  if (response.status !== 200) issue("page-status", `Expected HTTP 200, received ${response.status}${response.headers.get("location") ? ` (Location: ${response.headers.get("location")})` : ""}.`, url);
  if (!/^text\/html(?:;|$)/i.test(contentType)) issue("page-content-type", `Expected HTML, found ${contentType || "missing content type"}.`, url);

  const canonicals = allTags(html, "link").filter(attrs => (attrs.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"));
  report.canonical = canonicals[0]?.href ?? null;
  if (canonicals.length !== 1 || report.canonical !== url) issue("canonical", `Expected one self-canonical URL ${url}; found ${report.canonical ?? "none"} (${canonicals.length} tags).`, url);
  isIndexable(html, response, url);

  report.title = textContent(html, "title");
  report.description = allTags(html, "meta").find(attrs => (attrs.name ?? "").toLowerCase() === "description")?.content?.trim() ?? "";
  report.h1Count = allTags(html, "h1").length;
  if (!report.title) issue("title-missing", "Missing title tag.", url);
  if (!report.description) issue("description-missing", "Missing meta description.", url);
  if (report.h1Count !== 1) issue("h1-count", `Expected exactly one H1, found ${report.h1Count}.`, url);

  const scripts = parseJsonLd(html, url);
  const objects = schemaObjects(scripts);
  report.schemaTypes = [...new Set(objects.flatMap(object => [...typesOf(object)]))].sort();
  validateStructuredData({ path, url, html, scripts, objects, baseline });
  report.outgoingInternalLinks = collectInternalLinks(html, url, sitemapSet, incoming);
  report.assets = collectLocalAssetUrls(html, scripts, url);
  return { report, assetUrls: report.assets };
}

async function auditRedirect(path, expectedPath) {
  const url = `${ORIGIN}${path}?utm_source=seo-audit`;
  const response = await fetchWithTimeout(url, { redirect: "manual" });
  const locationHeader = response.headers.get("location");
  let location = null;
  try { location = locationHeader ? new URL(locationHeader, url) : null; } catch {}
  const result = { url, status: response.status, location: location?.toString() ?? locationHeader };
  if (response.status !== 308 || !location || location.origin !== ORIGIN || location.pathname !== expectedPath || location.searchParams.get("utm_source") !== "seo-audit") {
    issue("slash-redirect", `Expected 308 to ${expectedPath} preserving utm_source=seo-audit; got ${response.status} ${locationHeader ?? "without Location"}.`, url);
  }
  return result;
}

async function auditUnknown404() {
  const url = `${ORIGIN}/seo-audit-missing-${Date.now()}`;
  const response = await fetchWithTimeout(url, { redirect: "manual" });
  const cacheControl = response.headers.get("cache-control")?.toLowerCase() ?? "";
  const robots = response.headers.get("x-robots-tag")?.toLowerCase() ?? "";
  const result = { url, status: response.status, robots, cacheControl };
  if (response.status !== 404) issue("unknown-status", `Expected unknown URL to return 404, got ${response.status}.`, url);
  if (!robots.includes("noindex")) issue("unknown-robots", `Unknown 404 lacks X-Robots-Tag noindex (found ${robots || "none"}).`, url);
  if (!cacheControl.includes("no-store")) issue("unknown-cache", `Unknown 404 lacks Cache-Control no-store (found ${cacheControl || "none"}).`, url);
  return result;
}

async function auditSignin() {
  const url = `${ORIGIN}/signin`;
  const response = await fetchWithTimeout(url, { redirect: "follow" });
  const contentType = response.headers.get("content-type") ?? "";
  const result = { url, finalUrl: response.url, status: response.status, robots: response.headers.get("x-robots-tag") ?? "" };
  if (response.status >= 500) issue("signin-status", `Sign-in route returned HTTP ${response.status}.`, url);
  if (/^text\/html(?:;|$)/i.test(contentType)) {
    const html = await readBoundedText(response);
    const robots = allTags(html, "meta").filter(attrs => (attrs.name ?? "").toLowerCase() === "robots");
    const headerRobots = response.headers.get("x-robots-tag")?.toLowerCase() ?? "";
    result.metaRobots = robots[0]?.content ?? "";
    if (!robots.some(attrs => /\bnoindex\b/i.test(attrs.content ?? "")) && !/\bnoindex\b/.test(headerRobots)) {
      issue("signin-indexable", "Sign-in HTML is missing a noindex directive.", response.url);
    }
  } else if (!/\bnoindex\b/i.test(response.headers.get("x-robots-tag") ?? "")) {
    issue("signin-indexable", "Sign-in response is not HTML and lacks an X-Robots-Tag noindex directive.", response.url);
  }
  return result;
}

async function auditAssets(assetUrls) {
  const localAssets = [...new Set(assetUrls)].slice(0, 80);
  const results = await mapLimit(localAssets, CONCURRENCY, async url => {
    const response = await fetchWithTimeout(url, { method: "HEAD", redirect: "manual" });
    if (response.status !== 200) issue("asset-status", `Local SEO image/media asset returned HTTP ${response.status}.`, url);
    return { url, status: response.status, contentType: response.headers.get("content-type") ?? "" };
  });
  for (let index = 0; index < results.length; index += 1) {
    if (results[index]?.error) issue("asset-fetch", results[index].error, localAssets[index]);
  }
  return results;
}

async function run() {
  const { url: sitemapUrl, paths } = await fetchSitemap();
  const sitemapSet = new Set(paths);
  const incoming = new Map(paths.map(path => [path, 0]));
  const results = await mapLimit(paths, CONCURRENCY, path => auditPage(path, sitemapSet, incoming, args.baseline));
  const assetUrls = [];
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result?.error) {
      issue("page-fetch", result.error, new URL(paths[index], `${ORIGIN}/`).toString());
      continue;
    }
    pageReports.push(result.report);
    assetUrls.push(...result.assetUrls);
    const priorTitle = pageReports.slice(0, -1).find(page => page.title.toLowerCase() === result.report.title.toLowerCase());
    if (priorTitle) issue("duplicate-title", `Title duplicates ${priorTitle.path}.`, result.report.url);
    const priorDescription = pageReports.slice(0, -1).find(page => page.description.toLowerCase() === result.report.description.toLowerCase());
    if (priorDescription) issue("duplicate-description", `Description duplicates ${priorDescription.path}.`, result.report.url);
  }

  for (const [path, count] of incoming) {
    if (count === 0 && path !== "/") issue("orphan-page", "Sitemap page has no internal incoming links from another sitemap page.", new URL(path, `${ORIGIN}/`).toString());
  }

  const redirectResults = await Promise.all([
    auditRedirect("/services/", "/services"),
    auditRedirect("/pricing/creator-plus/", "/pricing/creator-plus"),
  ]);
  const [notFound, signin, assets] = await Promise.all([auditUnknown404(), auditSignin(), auditAssets(assetUrls)]);

  const report = {
    generatedAt: startedAt,
    origin: ORIGIN,
    mode: args.baseline ? "baseline" : "full",
    sitemap: { url: sitemapUrl, pageCount: paths.length, paths },
    summary: {
      checkedPages: pageReports.length,
      checkedAssets: assets.length,
      issueCount: issues.length,
      passed: issues.length === 0,
    },
    pages: pageReports,
    assets,
    redirects: redirectResults,
    unknown404: notFound,
    signin,
    issues,
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  const relativeOutput = relative(REPO_ROOT, outputPath).split(sep).join("/");
  process.stdout.write(`SEO audit ${report.summary.passed ? "passed" : "found issues"}: ${report.summary.checkedPages}/${paths.length} pages, ${report.summary.checkedAssets} assets, ${issues.length} issues.\n`);
  process.stdout.write(`Report: ${relativeOutput}\n`);
  if (issues.length) {
    for (const entry of issues.slice(0, 12)) process.stdout.write(`- [${entry.code}] ${entry.url ? `${entry.url}: ` : ""}${entry.message}\n`);
    if (issues.length > 12) process.stdout.write(`- ... ${issues.length - 12} more; see the JSON report.\n`);
    process.exitCode = 1;
  }
}

run().catch(error => {
  process.stderr.write(`SEO audit failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
