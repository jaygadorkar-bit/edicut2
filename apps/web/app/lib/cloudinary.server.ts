import type { PricingPackage } from "./pricing.server";
import type { PortfolioSection } from "./portfolio.server";
import { MARKETING_ASSET_CATEGORIES, type MarketingAssetCategory } from "./marketing-assets";
export { MARKETING_ASSET_CATEGORIES, type MarketingAssetCategory } from "./marketing-assets";
import { fetchWithTimeout, UPLOAD_FETCH_TIMEOUT_MS } from "@edicut/shared/server-fetch";

type CloudinaryEnv = {
  cf?: { env?: Record<string, string | undefined> };
  cloudflare?: { env?: Record<string, string | undefined> };
};

type CloudinaryAccount = "image" | "video";

const MAX_CLOUDINARY_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_CLOUDINARY_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_MARKETING_VIDEO_BYTES = 40 * 1024 * 1024;
const MAX_CLOUDINARY_DELETE_IDS = 100;

async function readLocalEnvFile() {
  if (!globalThis.process?.cwd) {
    return {};
  }

  try {
    const [{ readFile }, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    let root = globalThis.process.cwd();
    const values: Record<string, string> = {};
    const roots = [root];

    for (let index = 0; index < 3; index += 1) {
      const parent = path.dirname(root);
      if (parent === root) break;
      roots.push(parent);
      root = parent;
    }

    for (const currentRoot of roots) {
      for (const fileName of [".env.local", ".env"]) {
        try {
          const contents = await readFile(path.join(currentRoot, fileName), "utf8");

          for (const line of contents.split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
            if (!match || values[match[1]]) continue;
            values[match[1]] = match[2].replace(/^["']|["']$/g, "");
          }
        } catch {
          // Missing local env files are fine; deployed environments should use runtime env.
        }
      }
    }

    return values;
  } catch {
    return {};
  }
}

export type CloudinaryImageResource = {
  public_id: string;
  secure_url: string;
  bytes: number;
  width?: number;
  height?: number;
  format?: string;
  created_at?: string;
  original_filename?: string;
  context?: {
    custom?: Record<string, string>;
    [key: string]: unknown;
  };
};

export type CloudinaryVideoResource = {
  public_id: string;
  secure_url: string;
  bytes: number;
  width?: number;
  height?: number;
  duration?: number;
  format?: string;
  created_at?: string;
  original_filename?: string;
  context?: {
    custom?: Record<string, string>;
    [key: string]: unknown;
  };
};

export type CloudinaryUsage = {
  plan?: string;
  credits?: {
    usage?: number;
    limit?: number;
    used_percent?: number;
  };
  storage?: {
    usage?: number;
    limit?: number;
    used_percent?: number;
  };
  bandwidth?: {
    usage?: number;
    limit?: number;
    used_percent?: number;
  };
  transformations?: {
    usage?: number;
    limit?: number;
    used_percent?: number;
  };
};

async function readEnv(context: CloudinaryEnv | undefined, account: CloudinaryAccount) {
  const nodeEnv = globalThis.process?.env as Record<string, string | undefined> | undefined;
  const prefix = account === "video" ? "CLOUDINARY_VIDEO_" : "CLOUDINARY_";
  const runtimeValue = (name: "CLOUD_NAME" | "API_KEY" | "API_SECRET") => {
    const key = `${prefix}${name}`;
    return context?.cloudflare?.env?.[key] ?? context?.cf?.env?.[key] ?? nodeEnv?.[key];
  };
  const localEnv = ["CLOUD_NAME", "API_KEY", "API_SECRET"].every(name => runtimeValue(name as "CLOUD_NAME" | "API_KEY" | "API_SECRET"))
    ? {} : await readLocalEnvFile();
  const get = (name: "CLOUD_NAME" | "API_KEY" | "API_SECRET") => runtimeValue(name) ?? localEnv[`${prefix}${name}`];

  return {
    cloudName: get("CLOUD_NAME"),
    apiKey: get("API_KEY"),
    apiSecret: get("API_SECRET"),
  };
}

export async function requireCloudinaryEnv(context: CloudinaryEnv | undefined, account: CloudinaryAccount = "image") {
  const env = await readEnv(context, account);

  if (!env.cloudName || !env.apiKey || !env.apiSecret) {
    const prefix = account === "video" ? "CLOUDINARY_VIDEO_" : "CLOUDINARY_";
    throw new Error(`${prefix}CLOUD_NAME, ${prefix}API_KEY, and ${prefix}API_SECRET are not configured.`);
  }

  return env;
}

function authHeader(apiKey: string, apiSecret: string) {
  return `Basic ${btoa(`${apiKey}:${apiSecret}`)}`;
}

async function cloudinaryAdminRequest<T>(
  path: string,
  context?: CloudinaryEnv,
  init: RequestInit = {},
  account: CloudinaryAccount = "image",
) {
  const env = await requireCloudinaryEnv(context, account);
  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: authHeader(env.apiKey, env.apiSecret),
      ...(init.headers || {}),
    },
  });
  const result = await response.json() as T & { error?: { message?: string } };

  if (!response.ok) {
    throw new Error(result.error?.message || "Cloudinary Admin API request failed.");
  }

  return result;
}

async function sha1Hex(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function signUpload(params: Record<string, string | number>, apiSecret: string) {
  const signatureBase = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return sha1Hex(`${signatureBase}${apiSecret}`);
}

export async function uploadOgImageToCloudinary(file: File, pagePath: string, context?: CloudinaryEnv) {
  const env = await requireCloudinaryEnv(context, "image");

  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("OG preview images must be PNG, JPEG, or WebP.");
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error("OG preview image must be between 1 byte and 5 MB.");
  }

  const normalizedSlug = pagePath === "/"
    ? "home"
    : pagePath
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "--")
      .slice(0, 100) || "page";

  const timestamp = Math.round(Date.now() / 1000);
  const uploadParams = {
    folder: "edicut/seo/og",
    invalidate: "true",
    overwrite: "true",
    public_id: normalizedSlug,
    timestamp,
  };
  const signature = await signUpload(uploadParams, env.apiSecret);
  const formData = new FormData();

  formData.set("file", file);
  formData.set("api_key", env.apiKey);
  formData.set("folder", uploadParams.folder);
  formData.set("invalidate", uploadParams.invalidate);
  formData.set("overwrite", uploadParams.overwrite);
  formData.set("public_id", uploadParams.public_id);
  formData.set("timestamp", String(timestamp));
  formData.set("signature", signature);

  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  }, UPLOAD_FETCH_TIMEOUT_MS);

  const result = await response.json() as Partial<CloudinaryImageResource> & { error?: { message?: string } };

  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "Cloudinary OG image upload failed.");
  }

  return {
    public_id: result.public_id,
    secure_url: result.secure_url,
    bytes: result.bytes || file.size,
    width: result.width,
    height: result.height,
    format: result.format || "png",
    created_at: result.created_at,
  } satisfies CloudinaryImageResource;
}

export async function uploadPackageImageToCloudinary(file: File, context?: CloudinaryEnv) {
  const env = await requireCloudinaryEnv(context, "image");

  const allowedPackageImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  if (!allowedPackageImageTypes.has(file.type)) {
    throw new Error("Only JPEG, PNG, WebP, or AVIF image files can be uploaded.");
  }
  if (file.size > MAX_CLOUDINARY_IMAGE_BYTES) {
    throw new Error("Each image upload is limited to 10 MB.");
  }

  const timestamp = Math.round(Date.now() / 1000);
  const uploadParams = {
    folder: "edicut/packages",
    timestamp,
  };
  const signature = await signUpload(uploadParams, env.apiSecret);
  const formData = new FormData();

  formData.set("file", file);
  formData.set("api_key", env.apiKey);
  formData.set("folder", uploadParams.folder);
  formData.set("timestamp", String(timestamp));
  formData.set("signature", signature);

  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  }, UPLOAD_FETCH_TIMEOUT_MS);

  const result = await response.json() as Partial<CloudinaryImageResource> & { error?: { message?: string } };

  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "Cloudinary upload failed.");
  }

  return {
    public_id: result.public_id,
    secure_url: result.secure_url,
    bytes: result.bytes || file.size,
    width: result.width,
    height: result.height,
    format: result.format || file.type.split("/")[1],
    created_at: result.created_at,
  } satisfies CloudinaryImageResource;
}

export async function uploadMarketingImageToCloudinary(file: File, category: MarketingAssetCategory, context?: CloudinaryEnv) {
  if (!MARKETING_ASSET_CATEGORIES.includes(category)) {
    throw new Error("Choose a valid marketing asset type.");
  }
  if (!["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"].includes(file.type)) {
    throw new Error("Use a JPG, PNG, WebP, AVIF, or GIF image.");
  }
  if (file.size > MAX_CLOUDINARY_IMAGE_BYTES) {
    throw new Error("Each marketing image must be 10 MB or smaller.");
  }

  const env = await requireCloudinaryEnv(context, "image");
  const folder = `edicut/marketing/${category}`;
  const title = marketingTitleFromFilename(file.name);
  const assetContext = marketingContext(title, category);
  const timestamp = Math.round(Date.now() / 1000);
  const uploadParams = { context: assetContext, folder, timestamp };
  const signature = await signUpload(uploadParams, env.apiSecret);
  const formData = new FormData();
  formData.set("file", file);
  formData.set("api_key", env.apiKey);
  formData.set("context", assetContext);
  formData.set("folder", folder);
  formData.set("timestamp", String(timestamp));
  formData.set("signature", signature);

  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  }, UPLOAD_FETCH_TIMEOUT_MS);
  const result = await response.json() as Partial<CloudinaryImageResource> & { error?: { message?: string } };
  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "Marketing image upload failed.");
  }

  return {
    public_id: result.public_id,
    secure_url: result.secure_url,
    bytes: result.bytes || file.size,
    width: result.width,
    height: result.height,
    format: result.format || file.type.split("/")[1],
    created_at: result.created_at,
    original_filename: result.original_filename || file.name.replace(/\.[^.]+$/, ""),
    context: { custom: { marketing_title: title, marketing_category: category } },
  } satisfies CloudinaryImageResource;
}

export async function listCloudinaryMarketingImages(context?: CloudinaryEnv) {
  return listMarketingMedia<CloudinaryImageResource>("image", context);
}

export async function updateCloudinaryMarketingImage(
  publicId: string,
  title: string,
  category: MarketingAssetCategory,
  context?: CloudinaryEnv,
) {
  const publicIdParts = publicId.split("/");
  if (
    publicIdParts.length < 3
    || publicIdParts[0] !== "edicut"
    || publicIdParts[1] !== "marketing"
    || publicIdParts.some((part) => !part || part === "." || part === ".." || part.includes("\\"))
  ) {
    throw new Error("Only marketing library images can be updated.");
  }
  if (!MARKETING_ASSET_CATEGORIES.includes(category)) {
    throw new Error("Choose a valid marketing asset type.");
  }

  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length > 120 || /[\u0000-\u001F\u007F]/.test(cleanTitle)) {
    throw new Error("Enter a title between 1 and 120 characters.");
  }

  const path = publicId.split("/").map(encodeURIComponent).join("/");
  const params = new URLSearchParams({ context: marketingContext(cleanTitle, category) });
  await cloudinaryAdminRequest(
    `/resources/image/upload/${path}`,
    context,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params },
  );
}

export async function uploadMarketingVideoToCloudinary(file: File, category: MarketingAssetCategory, context?: CloudinaryEnv) {
  if (!MARKETING_ASSET_CATEGORIES.includes(category)) {
    throw new Error("Choose a valid marketing asset type.");
  }
  if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) {
    throw new Error("Use an MP4, WebM, or MOV video.");
  }
  if (file.size > MAX_MARKETING_VIDEO_BYTES) {
    throw new Error("Marketing videos must be 40 MB or smaller.");
  }

  const env = await requireCloudinaryEnv(context, "video");
  const folder = `edicut/marketing/${category}`;
  const title = marketingTitleFromFilename(file.name);
  const assetContext = marketingContext(title, category);
  const timestamp = Math.round(Date.now() / 1000);
  const uploadParams = { context: assetContext, folder, timestamp };
  const signature = await signUpload(uploadParams, env.apiSecret);
  const formData = new FormData();
  formData.set("file", file);
  formData.set("api_key", env.apiKey);
  formData.set("context", assetContext);
  formData.set("folder", folder);
  formData.set("timestamp", String(timestamp));
  formData.set("signature", signature);

  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}/video/upload`, {
    method: "POST",
    body: formData,
  }, UPLOAD_FETCH_TIMEOUT_MS);
  const result = await response.json() as Partial<CloudinaryVideoResource> & { error?: { message?: string } };
  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "Marketing video upload failed.");
  }

  return {
    public_id: result.public_id,
    secure_url: result.secure_url,
    bytes: result.bytes || file.size,
    width: result.width,
    height: result.height,
    duration: result.duration,
    format: result.format || file.type.split("/")[1],
    created_at: result.created_at,
    original_filename: result.original_filename || file.name.replace(/\.[^.]+$/, ""),
    context: { custom: { marketing_title: title, marketing_category: category } },
  } satisfies CloudinaryVideoResource;
}

export async function listCloudinaryMarketingVideos(context?: CloudinaryEnv) {
  return listMarketingMedia<CloudinaryVideoResource>("video", context);
}

async function listMarketingMedia<T>(kind: "image" | "video", context?: CloudinaryEnv) {
  const resources: T[] = [];
  const cursors = new Set<string>();
  const path = `/resources/${kind}/upload?prefix=edicut/marketing/&max_results=100&context=true`;
  let nextCursor: string | undefined;
  do {
    const cursor = nextCursor ? `&next_cursor=${encodeURIComponent(nextCursor)}` : "";
    const page = await cloudinaryAdminRequest<{ resources?: T[]; next_cursor?: string }>(path + cursor, context, {}, kind);
    resources.push(...(page.resources ?? []));
    nextCursor = page.next_cursor;
    if (nextCursor) {
      if (cursors.has(nextCursor)) throw new Error("Cloudinary repeated a marketing library page.");
      cursors.add(nextCursor);
    }
  } while (nextCursor);
  return resources;
}

export async function updateCloudinaryMarketingVideo(
  publicId: string,
  title: string,
  category: MarketingAssetCategory,
  context?: CloudinaryEnv,
) {
  const publicIdParts = publicId.split("/");
  if (
    publicIdParts.length < 3
    || publicIdParts[0] !== "edicut"
    || publicIdParts[1] !== "marketing"
    || publicIdParts.some((part) => !part || part === "." || part === ".." || part.includes("\\"))
  ) {
    throw new Error("Only marketing library videos can be updated.");
  }
  if (!MARKETING_ASSET_CATEGORIES.includes(category)) {
    throw new Error("Choose a valid marketing asset type.");
  }

  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length > 120 || /[\u0000-\u001F\u007F]/.test(cleanTitle)) {
    throw new Error("Enter a title between 1 and 120 characters.");
  }

  const path = publicId.split("/").map(encodeURIComponent).join("/");
  const params = new URLSearchParams({ context: marketingContext(cleanTitle, category) });
  await cloudinaryAdminRequest(
    `/resources/video/upload/${path}`,
    context,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params },
    "video",
  );
}

function marketingTitleFromFilename(fileName: string) {
  const title = fileName.replace(/\.[^.]+$/, "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/[-_]+/g, " ").trim().slice(0, 120);
  return title || "Marketing asset";
}

function marketingContext(title: string, category: MarketingAssetCategory) {
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/=/g, "\\=");
  return `marketing_title=${escape(title)}|marketing_category=${category}`;
}

export async function listCloudinaryImages(context?: CloudinaryEnv) {
  const result = await cloudinaryAdminRequest<{ resources?: CloudinaryImageResource[] }>(
    "/resources/image/upload?prefix=edicut/&max_results=100", context,
  );
  return result.resources || [];
}

/** Fetch a scalar overview count instead of downloading the image inventory. */
export async function countCloudinaryImages(context?: CloudinaryEnv) {
  const result = await cloudinaryAdminRequest<{ total_count?: number }>("/resources/search", context, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expression: "resource_type:image AND type:upload AND public_id:edicut/*", max_results: 1 }),
  });
  if (!Number.isSafeInteger(result.total_count) || result.total_count! < 0) throw new Error("Cloudinary image count unavailable.");
  return result.total_count!;
}

export async function getCloudinaryUsage(context?: CloudinaryEnv) {
  return cloudinaryAdminRequest<CloudinaryUsage>("/usage", context);
}

export async function uploadPortfolioVideoToCloudinary(file: File, context?: CloudinaryEnv) {
  const env = await requireCloudinaryEnv(context, "video");

  const allowedPortfolioVideoTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);
  if (!allowedPortfolioVideoTypes.has(file.type)) {
    throw new Error("Only MP4, WebM, or MOV video files can be uploaded.");
  }
  if (file.size > MAX_CLOUDINARY_VIDEO_BYTES) {
    throw new Error("Portfolio video uploads are limited to 50 MB.");
  }

  const timestamp = Math.round(Date.now() / 1000);
  const uploadParams = {
    folder: "edicut/portfolio",
    timestamp,
  };
  const signature = await signUpload(uploadParams, env.apiSecret);
  const formData = new FormData();

  formData.set("file", file);
  formData.set("api_key", env.apiKey);
  formData.set("folder", uploadParams.folder);
  formData.set("timestamp", String(timestamp));
  formData.set("signature", signature);

  const response = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${env.cloudName}/video/upload`, {
    method: "POST",
    body: formData,
  }, UPLOAD_FETCH_TIMEOUT_MS);
  const result = await response.json() as Partial<CloudinaryVideoResource> & { error?: { message?: string } };

  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "Cloudinary video upload failed.");
  }

  return {
    public_id: result.public_id,
    secure_url: result.secure_url,
    bytes: result.bytes || file.size,
    width: result.width,
    height: result.height,
    duration: result.duration,
    format: result.format || file.type.split("/")[1],
  } satisfies CloudinaryVideoResource;
}

export async function listCloudinaryVideos(context?: CloudinaryEnv) {
  const result = await cloudinaryAdminRequest<{ resources?: CloudinaryVideoResource[] }>(
    "/resources/video/upload?prefix=edicut/portfolio&max_results=100", context, {}, "video",
  );
  return result.resources || [];
}

export async function getCloudinaryVideoUsage(context?: CloudinaryEnv) {
  return cloudinaryAdminRequest<CloudinaryUsage>("/usage", context, {}, "video");
}

export async function deleteCloudinaryImages(publicIds: string[], context?: CloudinaryEnv) {
  if (!publicIds.length) {
    return;
  }
  if (publicIds.length > MAX_CLOUDINARY_DELETE_IDS) {
    throw new Error(`Cloudinary deletes are limited to ${MAX_CLOUDINARY_DELETE_IDS} images per request.`);
  }

  const params = new URLSearchParams();
  for (const publicId of publicIds) {
    params.append("public_ids[]", publicId);
  }

  await cloudinaryAdminRequest(
    "/resources/image/upload",
    context,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    },
    "image",
  );
}

export async function deleteCloudinaryVideos(publicIds: string[], context?: CloudinaryEnv) {
  if (!publicIds.length) return;
  if (publicIds.length > MAX_CLOUDINARY_DELETE_IDS) {
    throw new Error(`Cloudinary deletes are limited to ${MAX_CLOUDINARY_DELETE_IDS} videos per request.`);
  }

  const params = new URLSearchParams();
  for (const publicId of publicIds) {
    params.append("public_ids[]", publicId);
  }

  await cloudinaryAdminRequest(
    "/resources/video/upload",
    context,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    },
    "video",
  );
}

export function removeCloudinaryUrlsFromPackages(packages: PricingPackage[], deletedUrls: string[]) {
  const deleted = new Set(deletedUrls);

  return packages.map((pkg) => ({
    ...pkg,
    galleryImages: pkg.galleryImages.filter((imageUrl) => !deleted.has(imageUrl)),
  }));
}

export function removeCloudinaryUrlsFromPortfolioSections(sections: PortfolioSection[], deletedUrls: string[]) {
  const deleted = new Set(deletedUrls);

  return sections.map((section) => ({
    ...section,
    videos: section.videos.filter((video) => !deleted.has(video.videoUrl)),
  }));
}
