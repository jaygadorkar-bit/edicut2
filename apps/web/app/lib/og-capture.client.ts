/**
 * Client-side real-page 1200x630 OG screenshot capturer.
 *
 * Fetches the live public page HTML with `credentials: "omit"` (capturing the exact
 * public visitor view with zero admin toolbar or logged-in state), fetches and inlines
 * its compiled CSS stylesheets (supporting both production `/assets/*.css` and Vite dev
 * `?direct` CSS), embeds self-hosted fonts and above-the-fold images/video posters as
 * data URIs, renders into an SVG `<foreignObject width="1200" height="630">`, and
 * rasterizes to a crisp 1200x630 PNG File ready for Cloudinary upload.
 *
 * Works with `X-Frame-Options: DENY` and `frame-ancestors 'none'` because it never
 * mounts an `<iframe>`.
 */

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const MAX_INLINE_IMAGES = 16;

const assetDataUriCache = new Map<string, Promise<string | null>>();
const stylesheetCache = new Map<string, Promise<string>>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not encode captured asset."));
    reader.readAsDataURL(blob);
  });
}

function isFetchableAssetUrl(url: URL) {
  if (url.origin === window.location.origin) return true;
  if (url.protocol === "https:" && (url.hostname === "res.cloudinary.com" || url.hostname.endsWith(".cloudinary.com"))) {
    return true;
  }
  return false;
}

async function fetchAsDataUri(rawUrl: string, baseUrl: string): Promise<string | null> {
  if (!rawUrl || rawUrl.startsWith("data:")) return rawUrl;
  let resolved: URL;
  try {
    resolved = new URL(rawUrl, baseUrl);
  } catch {
    return null;
  }
  if (!isFetchableAssetUrl(resolved)) return null;

  const key = resolved.toString();
  let cached = assetDataUriCache.get(key);
  if (!cached) {
    cached = (async () => {
      try {
        const res = await fetch(key, { credentials: "omit", mode: "cors" });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (blob.size === 0 || blob.size > 6 * 1024 * 1024) return null;
        return await blobToDataUrl(blob);
      } catch {
        return null;
      }
    })();
    assetDataUriCache.set(key, cached);
  }
  return cached;
}

function extractViteDevCss(jsText: string): string {
  const match = jsText.match(/const\s+__vite__css\s*=\s*("(?:\\.|[^"\\])*")/);
  if (!match) return "";
  try {
    return JSON.parse(match[1]) as string;
  } catch {
    return "";
  }
}

async function fetchCssText(url: URL): Promise<string> {
  try {
    const res = await fetch(url.toString(), {
      credentials: "omit",
      headers: { Accept: "text/css,*/*;q=0.1" },
    });
    if (!res.ok) return "";
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const text = await res.text();
    if (contentType.includes("text/css")) return text;

    // In Vite dev mode, fetching a CSS URL without `?direct` returns a JS HMR wrapper.
    if (contentType.includes("javascript")) {
      const extracted = extractViteDevCss(text);
      if (extracted) return extracted;

      const directUrl = new URL(url.toString());
      directUrl.searchParams.set("direct", "");
      const directRes = await fetch(directUrl.toString(), {
        credentials: "omit",
        headers: { Accept: "text/css,*/*;q=0.1" },
      });
      if (directRes.ok && (directRes.headers.get("content-type") || "").toLowerCase().includes("text/css")) {
        return await directRes.text();
      }
    }
    return "";
  } catch {
    return "";
  }
}

async function inlineCssAssets(cssText: string, cssUrl: string, depth = 0): Promise<string> {
  let processed = cssText;

  if (depth < 3) {
    const importRegex = /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?[^;]*;/gi;
    const importMatches = [...processed.matchAll(importRegex)];
    for (const match of importMatches) {
      const target = match[1];
      let importUrl: URL;
      try {
        importUrl = new URL(target, cssUrl);
      } catch {
        continue;
      }
      if (importUrl.origin !== window.location.origin) continue;
      const importedRaw = await fetchCssText(importUrl);
      if (!importedRaw) continue;
      const importedCss = await inlineCssAssets(importedRaw, importUrl.toString(), depth + 1);
      processed = processed.replace(match[0], importedCss);
    }
  }

  // Inline url(...) references (self-hosted fonts & background images) as data URIs.
  const urlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  const matches = [...processed.matchAll(urlRegex)];
  const uniqueUrls = new Map<string, string>();

  await Promise.all(
    matches.map(async (match) => {
      const raw = match[2].trim();
      if (!raw || raw.startsWith("data:") || raw.startsWith("#")) return;
      if (uniqueUrls.has(raw)) return;
      const dataUri = await fetchAsDataUri(raw, cssUrl);
      if (dataUri) uniqueUrls.set(raw, dataUri);
    }),
  );

  if (uniqueUrls.size === 0) return processed;
  return processed.replace(urlRegex, (full, _quote, raw) => {
    const dataUri = uniqueUrls.get(String(raw).trim());
    return dataUri ? `url("${dataUri}")` : full;
  });
}

function getCachedStylesheet(url: URL): Promise<string> {
  const key = url.toString();
  let cached = stylesheetCache.get(key);
  if (!cached) {
    cached = (async () => {
      const raw = await fetchCssText(url);
      if (!raw) return "";
      return inlineCssAssets(raw, key);
    })();
    stylesheetCache.set(key, cached);
  }
  return cached;
}

async function collectStylesheets(doc: Document, pageUrl: string): Promise<string> {
  const parts: string[] = [];
  const seenHrefs = new Set<string>();
  const styleNodes = Array.from(doc.querySelectorAll('link[rel="stylesheet"], style'));

  const fetched = await Promise.all(
    styleNodes.map(async (node) => {
      if (node.tagName === "STYLE") {
        const text = node.textContent || "";
        return text ? inlineCssAssets(text, pageUrl) : "";
      }
      const href = node.getAttribute("href");
      if (!href) return "";
      let resolved: URL;
      try {
        resolved = new URL(href, pageUrl);
      } catch {
        return "";
      }
      if (resolved.origin !== window.location.origin) return "";
      if (seenHrefs.has(resolved.toString())) return "";
      seenHrefs.add(resolved.toString());
      return getCachedStylesheet(resolved);
    }),
  );

  for (const css of fetched) {
    if (css) parts.push(css);
  }

  // Ensure the shared root stylesheet is always included even if Vite dev didn't emit a <link> in raw SSR HTML.
  if (parts.join("").trim().length < 500) {
    for (const sheet of Array.from(document.styleSheets)) {
      const href = sheet.href;
      if (!href) continue;
      let resolved: URL;
      try {
        resolved = new URL(href);
      } catch {
        continue;
      }
      if (resolved.origin !== window.location.origin || seenHrefs.has(resolved.toString())) continue;
      seenHrefs.add(resolved.toString());
      const css = await getCachedStylesheet(resolved);
      if (css) parts.push(css);
    }
  }

  return parts.join("\n");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not render page preview into image."));
    img.src = src;
  });
}

export async function capturePageOgPng(pagePath: string): Promise<File> {
  const safePath = pagePath.startsWith("/") && !pagePath.startsWith("//") ? pagePath : "/";
  const pageUrl = new URL(safePath, window.location.origin).toString();

  // Fetch the public SSR HTML with credentials omitted so no admin toolbar or private state appears.
  const response = await fetch(pageUrl, {
    credentials: "omit",
    cache: "no-store",
    headers: { Accept: "text/html" },
  });
  if (!response.ok) {
    throw new Error(`Could not load ${safePath} (HTTP ${response.status}).`);
  }

  const html = await response.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const inlinedCss = await collectStylesheets(doc, pageUrl);

  // Strip scripts, external stylesheet links, dialogs, admin toolbars, chat launchers, and transition covers.
  const removeSelector = [
    "script",
    "noscript",
    'link[rel="stylesheet"]',
    'link[rel="modulepreload"]',
    'link[rel="preload"]',
    "dialog",
    ".neo-admin-toolbar",
    '[aria-label="EdiCut admin toolbar"]',
    "#edicut-cookie-consent",
    ".edicut-cookie-consent",
    ".page-transition",
    ".chat-launcher",
    ".site-chat-launcher",
    '[data-chat-widget="true"]',
    "footer",
  ].join(", ");
  for (const el of Array.from(doc.querySelectorAll(removeSelector))) {
    el.remove();
  }

  // Replace <video> elements with an <img> of their poster so hero promo videos render cleanly.
  const videos = Array.from(doc.querySelectorAll("video")).slice(0, 4);
  await Promise.all(
    videos.map(async (video) => {
      const poster = video.getAttribute("poster");
      const img = doc.createElement("img");
      img.className = video.className;
      img.setAttribute("style", `${video.getAttribute("style") || ""};width:100%;height:100%;object-fit:cover;display:block;`);
      img.alt = "";
      if (poster) {
        const dataUri = await fetchAsDataUri(poster, pageUrl);
        if (dataUri) img.src = dataUri;
      }
      video.replaceWith(img);
    }),
  );

  // Inline above-the-fold <img> sources as data URIs; strip distant below-the-fold images for speed.
  const images = Array.from(doc.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img, index) => {
      const rawSrc = img.getAttribute("src") || "";
      img.removeAttribute("srcset");
      img.removeAttribute("loading");
      img.removeAttribute("decoding");
      if (!rawSrc || rawSrc.startsWith("data:")) return;
      if (index >= MAX_INLINE_IMAGES) {
        img.removeAttribute("src");
        return;
      }
      const dataUri = await fetchAsDataUri(rawSrc, pageUrl);
      if (dataUri) {
        img.setAttribute("src", dataUri);
      } else {
        img.removeAttribute("src");
      }
    }),
  );

  // Inject inlined stylesheets + capture layout overrides into <head>.
  const styleEl = doc.createElement("style");
  styleEl.textContent = `${inlinedCss}
    :root {
      --neo-admin-toolbar-height: 0px !important;
    }
    html, body {
      width: ${OG_WIDTH}px !important;
      height: ${OG_HEIGHT}px !important;
      min-height: ${OG_HEIGHT}px !important;
      max-height: ${OG_HEIGHT}px !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: hidden !important;
      background: #edf2f7 !important;
    }
    .neo-admin-toolbar,
    #edicut-cookie-consent,
    .edicut-cookie-consent,
    .page-transition,
    .neo-chat-launcher,
    .site-chat-launcher,
    [aria-label="Open support chat"],
    [aria-label="EdiCut admin toolbar"] {
      display: none !important;
    }
    header.neo-site-header,
    .neo-site-header {
      position: relative !important;
      top: 0 !important;
    }
    [data-stagger-item],
    [data-hero-stagger],
    section,
    main {
      opacity: 1 !important;
      visibility: visible !important;
    }
    * {
      animation: none !important;
      transition: none !important;
    }
  `;
  doc.head.appendChild(styleEl);

  // Ensure XHTML namespace for SVG <foreignObject>.
  doc.documentElement.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const serializedXhtml = new XMLSerializer().serializeToString(doc.documentElement);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}"><foreignObject x="0" y="0" width="${OG_WIDTH}" height="${OG_HEIGHT}">${serializedXhtml}</foreignObject></svg>`;

  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  const renderedImg = await loadImage(svgDataUrl);

  const canvas = document.createElement("canvas");
  canvas.width = OG_WIDTH;
  canvas.height = OG_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable in this browser.");

  ctx.fillStyle = "#edf2f7";
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT);
  ctx.drawImage(renderedImg, 0, 0, OG_WIDTH, OG_HEIGHT);

  const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!pngBlob || pngBlob.size < 1024) {
    throw new Error("Captured OG image was empty. Please try again.");
  }

  const slug = safePath === "/" ? "home" : safePath.replace(/^\/+|\/+$/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
  return new File([pngBlob], `edicut-og-${slug}.png`, { type: "image/png" });
}
