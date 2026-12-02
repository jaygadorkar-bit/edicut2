import type { DatabaseClient } from "@edicut/db/client";
import type { SupabaseRuntimeContext } from "../integrations/supabase/client.server";
import { cloudinaryVideoThumbnailUrl, isCloudinaryVideoUrl } from "./cloudinary";
import { getSiteSetting, saveSiteSetting } from "./site-settings.server";

import { defaultPortfolioSections, EDICUT_TEAM_CREDIT } from "./portfolio-demo";
import { portfolioCloudinaryVideoUrls } from "./portfolio-cloudinary-assets";
export { defaultPortfolioSections } from "./portfolio-demo";

const PORTFOLIO_SECTIONS_KEY = "portfolio_sections";
const TAG_FILTERED_PORTFOLIO_SLUGS = new Set([
  "podcast",
  "gaming",
  "commercial",
  "health-and-beauty",
  "review",
]);
// These saved YouTube references are unavailable or resolve to videos whose
// public title/channel do not match the portfolio labels. Keep their admin
// records editable, but omit them until each URL is replaced and verified.
const REJECTED_PUBLIC_YOUTUBE_IDS = new Set([
  "ysz5S6PUM-U",
  "aqz-KE-bpKQ",
  "jNQXAC9IVRw",
  "M7lc1UVf-VE",
  "ScMzIvxBSi4",
]);

export type PortfolioVideo = {
  id: string;
  title: string;
  creatorName: string;
  tag: string;
  uniqueSellingPoint: string;
  videoUrl: string;
  youtubeId: string;
  videoProvider: "youtube" | "cloudinary";
  thumbnailUrl: string;
  orientation: "horizontal" | "vertical";
  sortOrder: number;
};

export type PortfolioSection = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  sortOrder: number;
  videos: PortfolioVideo[];
};

function normalizeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function createPortfolioId(prefix = "portfolio") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function portfolioSlug(value: string, fallback: string) {
  return normalizeSlug(value) || normalizeSlug(fallback) || createPortfolioId("tab");
}

export function youtubeIdFromUrl(value: string) {
  const input = value.trim();
  if (!input) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;

  try {
    const url = new URL(input);
    if (url.hostname.includes("youtu.be")) return url.pathname.replace("/", "").slice(0, 11);
    if (url.searchParams.get("v")) return String(url.searchParams.get("v")).slice(0, 11);
    const embedMatch = url.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
    return embedMatch?.[1] || "";
  } catch {
    return "";
  }

  return "";
}

export function youtubeThumbnailUrl(youtubeId: string) {
  return youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : "";
}

function normalizeVideo(value: unknown, index: number): PortfolioVideo | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<PortfolioVideo>;
  const title = String(row.title || "").trim();
  const videoUrl = String(row.videoUrl || "").trim();
  const youtubeId = youtubeIdFromUrl(String(row.youtubeId || videoUrl));
  const videoProvider = row.videoProvider === "cloudinary" || isCloudinaryVideoUrl(videoUrl) ? "cloudinary" : "youtube";
  if (!title || !videoUrl || (videoProvider === "youtube" && !youtubeId)) return null;
  const creatorName = String(row.creatorName || "").trim();
  const hasLegacyCredit = portfolioCloudinaryVideoUrls[youtubeId] === videoUrl
    && /^vibe\s*motion studios?$/i.test(creatorName);

  return {
    id: String(row.id || createPortfolioId("video")),
    title,
    creatorName: hasLegacyCredit ? EDICUT_TEAM_CREDIT : creatorName,
    tag: String(row.tag || "").trim(),
    uniqueSellingPoint: String(row.uniqueSellingPoint || "").trim(),
    videoUrl: videoUrl || `https://www.youtube.com/watch?v=${youtubeId}`,
    youtubeId,
    videoProvider,
    thumbnailUrl: String(row.thumbnailUrl || "").trim() || (videoProvider === "cloudinary" ? cloudinaryVideoThumbnailUrl(videoUrl) : youtubeThumbnailUrl(youtubeId)),
    orientation: row.orientation === "vertical" ? "vertical" : "horizontal",
    sortOrder: Number.isFinite(Number(row.sortOrder)) ? Number(row.sortOrder) : index + 1,
  };
}

function normalizeSection(value: unknown, index: number): PortfolioSection | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<PortfolioSection>;
  const name = String(row.name || "").trim();
  const slug = portfolioSlug(String(row.slug || name), name);
  if (!name || !slug) return null;

  const videos = Array.isArray(row.videos)
    ? row.videos.map(normalizeVideo).filter((video): video is PortfolioVideo => Boolean(video))
    : [];

  return {
    id: String(row.id || slug),
    name,
    slug,
    active: row.active !== false,
    sortOrder: Number.isFinite(Number(row.sortOrder)) ? Number(row.sortOrder) : index + 1,
    videos: sortVideos(videos),
  };
}

export function sortVideos(videos: PortfolioVideo[]) {
  return [...videos].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

export function sortPortfolioSections(sections: PortfolioSection[]) {
  return [...sections].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export async function getPortfolioSections(
  db: DatabaseClient | null | undefined,
  context?: SupabaseRuntimeContext,
  options: { failOnError?: boolean } = {},
) {
  const value = await getSiteSetting(db, PORTFOLIO_SECTIONS_KEY, context, { failOnError: options.failOnError });

  if (value == null) return defaultPortfolioSections;
  if (!value.trim()) {
    if (options.failOnError) throw new Error("Saved portfolio sections are empty.");
    return defaultPortfolioSections;
  }

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) throw new Error("Saved portfolio sections have an unsupported format.");
    const sections = parsed.map(normalizeSection).filter((section): section is PortfolioSection => Boolean(section));
    if (options.failOnError && sections.length !== parsed.length) {
      throw new Error("Saved portfolio sections could not be read safely.");
    }

    if (sections.length) return sortPortfolioSections(sections);
    if (options.failOnError) throw new Error("Saved portfolio sections could not be read.");
    return defaultPortfolioSections;
  } catch (error) {
    if (options.failOnError) throw error;
    return defaultPortfolioSections;
  }
}

export async function savePortfolioSections(db: DatabaseClient | null | undefined, sections: PortfolioSection[], context?: SupabaseRuntimeContext) {
  const value = JSON.stringify(sortPortfolioSections(sections).map((section) => ({
    ...section,
    videos: sortVideos(section.videos),
  })));
  await saveSiteSetting(db, PORTFOLIO_SECTIONS_KEY, value, context);
}

export function publicPortfolioSections(sections: PortfolioSection[]) {
  const filteredSections = filterPublicPortfolioSections(sections);
  const hasActiveSavedVideos = sections.some((section) => section.active && section.videos.length > 0);
  const hasUsableSavedVideos = filteredSections.some((section) => section.videos.length > 0);

  // Preserve the built-in sample gallery if saved items are all unusable.
  if (hasActiveSavedVideos && !hasUsableSavedVideos) {
    return filterPublicPortfolioSections(defaultPortfolioSections);
  }

  return filteredSections;
}

function filterPublicPortfolioSections(sections: PortfolioSection[]) {
  return sortPortfolioSections(sections)
    .filter((section) => section.active)
    .map((section) => {
      const videos = sortVideos(section.videos);
      const shouldFilterByTag = TAG_FILTERED_PORTFOLIO_SLUGS.has(section.slug);

      return {
        ...section,
        videos: shouldFilterByTag
          ? videos.filter((video) => isPublicPortfolioVideo(video) && video.tag.trim() && portfolioSlug(video.tag, video.tag) === section.slug)
          : videos.filter(isPublicPortfolioVideo),
      };
    });
}

function isPublicPortfolioVideo(video: PortfolioVideo) {
  return !(video.videoProvider === "youtube" && REJECTED_PUBLIC_YOUTUBE_IDS.has(video.youtubeId));
}
