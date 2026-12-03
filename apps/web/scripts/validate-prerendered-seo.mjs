import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const clientDirectory = resolve(appDirectory, "build/client");
const expectedOrigin = "https://edicut.com";
const configuredOrigin = process.env.EDICUT_SEO_BUILD_ORIGIN;
const requiredPublicPaths = [
  "/",
  "/why-hire-us",
  "/compare/edicut-vs-freelancer",
  "/youtube-video-editing-cost",
  "/services",
  "/services/educational-video-editing",
  "/services/fitness-video-editing",
  "/services/gaming-video-editing",
  "/services/instagram-reels-editing",
  "/services/podcast-video-editing",
  "/services/product-review-video-editing",
  "/services/real-estate-video-editing",
  "/services/short-form-video-editing",
  "/services/tiktok-video-editing",
  "/services/vlog-video-editing",
  "/services/youtube-thumbnail-design",
  "/services/youtube-video-editing",
  "/pricing",
  "/portfolio",
  "/faq",
  "/contact",
  "/privacy",
  "/terms",
  "/blog",
  "/blog/how-to-choose-youtube-video-editing-service",
  "/blog/youtube-video-editing-brief-checklist",
  "/blog/repurpose-youtube-videos-into-shorts",
  "/blog/3-reasons-why-you-should-hire-edicut",
  "/blog/youtube-audience-retention-editing-checklist",
  "/blog/video-podcast-editing-checklist",
  "/pricing/monthly-packages",
];

if (configuredOrigin !== expectedOrigin || process.env.APP_URL !== expectedOrigin) {
  throw new Error(`Production SEO validation requires APP_URL=${expectedOrigin}.`);
}

async function findHtmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) return findHtmlFiles(entryPath);
    return entry.isFile() && entry.name.toLowerCase() === "index.html" ? [entryPath] : [];
  }));
  return files.flat();
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map((match) => [match[1].toLowerCase(), match[2] ?? match[3] ?? ""]));
}

function routeForFile(filePath) {
  const relativePath = relative(clientDirectory, filePath);
  const routeSegments = relativePath.split(sep).slice(0, -1);
  return routeSegments.length ? `/${routeSegments.join("/")}` : "/";
}

const htmlFiles = await findHtmlFiles(clientDirectory).catch((error) => {
  if (error?.code === "ENOENT") throw new Error("Production client build is missing; run the Cloudflare build first.");
  throw error;
});
const htmlByRoute = new Map();
const sourceByRoute = new Map();
const metadataByRoute = new Map();
const errors = [];

for (const filePath of htmlFiles) {
  const route = routeForFile(filePath);
  const html = await readFile(filePath, "utf8");
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const robots = tags.map(attributes).filter((attrs) => attrs.name?.toLowerCase() === "robots");
  const canonicals = (html.match(/<link\b[^>]*>/gi) ?? [])
    .map(attributes)
    .filter((attrs) => attrs.rel?.toLowerCase().split(/\s+/).includes("canonical"));
  const h1Count = (html.match(/<h1\b/gi) ?? []).length;
  const expectedCanonical = new URL(route, `${expectedOrigin}/`).toString();
  const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
  const description = tags.map(attributes).find((attrs) => attrs.name?.toLowerCase() === "description")?.content?.trim() ?? "";

  htmlByRoute.set(route, filePath);
  sourceByRoute.set(route, html);
  metadataByRoute.set(route, { title, description });
  if (robots.length !== 1 || robots[0].content?.toLowerCase() !== "index, follow") {
    errors.push(`${route}: expected one indexable robots meta tag`);
  }
  if (canonicals.length !== 1 || canonicals[0].href !== expectedCanonical) {
    errors.push(`${route}: expected one canonical URL (${expectedCanonical})`);
  }
  if (h1Count !== 1) errors.push(`${route}: expected one H1, found ${h1Count}`);
  if (/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i.test(html)) {
    errors.push(`${route}: contains a local development origin`);
  }
  if (!title) errors.push(`${route}: missing a title`);
  if (!description) errors.push(`${route}: missing a meta description`);
  const structuredData = [];
  for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (attributes(script[1]).type !== "application/ld+json") continue;
    try {
      const value = JSON.parse(script[2]);
      const objects = Array.isArray(value) ? value : [value];
      structuredData.push(...objects.flatMap(item => item["@graph"] ?? [item]));
    } catch {
      errors.push(`${route}: invalid JSON-LD`);
    }
  }
  if (!structuredData.some(item => ["WebPage", "CollectionPage", "ContactPage", "AboutPage"].includes(item["@type"])
    && item.url === expectedCanonical && item.name === decodeHtml(title))) {
    errors.push(`${route}: missing a page entity aligned with the canonical and title`);
  }
  for (const type of ["Organization", "WebSite"]) {
    if (!structuredData.some(item => item["@type"] === type)) errors.push(`${route}: missing ${type} identity`);
  }
  if (route === "/pricing/monthly-packages") {
    const monthlyService = structuredData.find(item => item["@type"] === "Service" && item.offers?.["@type"] === "AggregateOffer");
    if (!monthlyService || !Number.isFinite(monthlyService.offers?.lowPrice) || monthlyService.offers?.offerCount < 1) {
      errors.push(`${route}: missing configured monthly package AggregateOffer`);
    }
  }
  if (route === "/pricing") {
    const singleService = structuredData.find(item => item["@type"] === "Service" && item.offers?.["@type"] === "AggregateOffer");
    if (!singleService || !Number.isFinite(singleService.offers?.lowPrice) || singleService.offers?.offerCount < 1) {
      errors.push(`${route}: missing configured single-video AggregateOffer`);
    }
  }
  if (route.startsWith("/pricing/") && route !== "/pricing/monthly-packages") {
    const service = structuredData.find(item => item["@type"] === "Service");
    const video = structuredData.find(item => item["@type"] === "VideoObject");
    if (!service || service.offers?.url !== expectedCanonical || !Number.isFinite(service.offers?.price)) {
      errors.push(`${route}: missing configured service offer`);
    }
    if (!video || !html.includes(new URL(video.contentUrl).pathname) || !html.includes(new URL(video.thumbnailUrl).pathname)) {
      errors.push(`${route}: video schema must match the visible player`);
    }
    if (!structuredData.some(item => item["@type"] === "BreadcrumbList")) errors.push(`${route}: missing package breadcrumbs`);
  }
  if (route.startsWith("/pricing/") && /\b(video)\s+video\b/i.test(title)) {
    errors.push(`${route}: package title repeats “Video”`);
  }
}

function decodeHtml(value) {
  return value.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

for (const field of ["title", "description"]) {
  const seen = new Map();
  for (const [route, metadata] of metadataByRoute) {
    const value = metadata[field];
    if (seen.has(value)) errors.push(`${route}: duplicate ${field} shared with ${seen.get(value)}`);
    seen.set(value, route);
  }
}

const linkedRoutes = new Set();
for (const [route, html] of sourceByRoute) {
  for (const tag of html.match(/<a\b[^>]*>/gi) ?? []) {
    const href = attributes(tag).href;
    if (!href || /^(?:mailto:|tel:|javascript:|#)/i.test(href)) continue;
    const target = new URL(decodeHtml(href), `${expectedOrigin}${route}`).pathname.replace(/\/+$/, "") || "/";
    const destination = new URL(decodeHtml(href), `${expectedOrigin}${route}`);
    if (destination.origin !== expectedOrigin) continue;
    if (target !== route && htmlByRoute.has(target)) linkedRoutes.add(target);
    if (/^\/(?:services|pricing|blog)\//.test(target) && !htmlByRoute.has(target)) {
      errors.push(`${route}: broken public content link to ${target}`);
    }
  }
}
for (const route of htmlByRoute.keys()) {
  if (route !== "/" && !linkedRoutes.has(route)) errors.push(`${route}: no crawlable incoming link from another public page`);
}

for (const route of requiredPublicPaths) {
  if (!htmlByRoute.has(route)) errors.push(`${route}: required public page was not prerendered`);
}

const monthlyPackageDescriptions = [...metadataByRoute.entries()]
  .filter(([route, metadata]) => route.startsWith("/pricing/") && /monthly video editing package/i.test(metadata.title))
  .map(([, metadata]) => metadata.description);
if (monthlyPackageDescriptions.length > 1 && new Set(monthlyPackageDescriptions).size !== monthlyPackageDescriptions.length) {
  errors.push("/pricing/*: monthly package descriptions must reflect distinct capacity and staffing");
}

for (const route of ["/pricing", "/pricing/monthly-packages"]) {
  const metadata = metadataByRoute.get(route);
  if (!metadata?.title || metadata.title.length > 60) errors.push(`${route}: pricing title should be present and no longer than 60 characters`);
  if (!metadata?.description || metadata.description.length > 155) errors.push(`${route}: pricing description should be present and no longer than 155 characters`);
  const html = sourceByRoute.get(route) ?? "";
  const structuredFaq = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .map((script) => {
      if (attributes(script[1]).type !== "application/ld+json") return null;
      try { return JSON.parse(script[2]); } catch { return null; }
    })
    .find((item) => item?.["@type"] === "FAQPage");
  if (structuredFaq?.mainEntity?.length !== 6) errors.push(`${route}: expected FAQ schema for the six visible pricing FAQs`);
}

const home = htmlByRoute.has("/") ? await readFile(htmlByRoute.get("/"), "utf8") : "";
if (!home.includes('"@type":"Organization"') || !home.includes('"@type":"WebSite"')) {
  errors.push("/: expected indexable Organization and WebSite structured data");
}

if (errors.length) {
  process.stderr.write(`Prerendered SEO validation failed for ${errors.length} check(s):\n${errors.map((error) => `- ${error}`).join("\n")}\n`);
  process.exit(1);
}

process.stdout.write(`Prerendered SEO validation passed for ${htmlFiles.length} public pages.\n`);
