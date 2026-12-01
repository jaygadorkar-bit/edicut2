import type { PortfolioSection, PortfolioVideo } from "./portfolio.server";
import { cloudinaryVideoThumbnailUrl } from "./cloudinary";
import { portfolioCloudinaryVideoUrls } from "./portfolio-cloudinary-assets";

type PortfolioVideoSeoSource = {
  sectionSlug: string;
  category: string;
  keyword: string;
  uploadDate: string;
  durationSeconds: number;
};

// Publish dates and runtimes are read from the original public YouTube pages.
// The Cloudinary upload timestamp is intentionally not used as the source date.
export const PORTFOLIO_VIDEO_SEO_SOURCE = {
  _GHgzUHB25Y: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:14-07:00", durationSeconds: 69 },
  "0VEP6p3uJQM": { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:24-07:00", durationSeconds: 64 },
  "I2-Ju5pMAKc": { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:34-07:00", durationSeconds: 30 },
  Msmg4bTg2t8: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:40-07:00", durationSeconds: 64 },
  c5L0LQm6418: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:47-07:00", durationSeconds: 67 },
  g2VdmYEILyo: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:21:58-07:00", durationSeconds: 57 },
  kQGreQLvNjU: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:22:06-07:00", durationSeconds: 66 },
  TPmMrJ7RGgk: { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-28T12:22:16-07:00", durationSeconds: 58 },
  "4hXYZVgRuQ4": { sectionSlug: "talking-head", category: "Talking Head", keyword: "talking head video editing sample", uploadDate: "2026-07-29T12:41:36-07:00", durationSeconds: 91 },
  Vzh50QSR0mw: { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-27T12:55:59-07:00", durationSeconds: 44 },
  NsjAGOso25A: { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-27T12:56:08-07:00", durationSeconds: 59 },
  BMtnwYpdOmo: { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-27T12:56:20-07:00", durationSeconds: 69 },
  "-3xB6Kv1WDY": { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-27T12:56:34-07:00", durationSeconds: 54 },
  sKqS6cBLWLs: { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-28T12:18:58-07:00", durationSeconds: 56 },
  pJlzvpSGtzE: { sectionSlug: "reels-shorts", category: "Reels and Shorts", keyword: "vertical Reels and Shorts video editing sample", uploadDate: "2026-07-28T12:19:08-07:00", durationSeconds: 66 },
  yzFd_A7tbg4: { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T10:21:37-07:00", durationSeconds: 60 },
  LiADHenPRRY: { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T10:22:06-07:00", durationSeconds: 61 },
  "3rThsINb_9k": { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T12:50:09-07:00", durationSeconds: 57 },
  "fCWQvH-I8Ac": { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T12:15:51-07:00", durationSeconds: 58 },
  nvThjL9x_cA: { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T12:16:02-07:00", durationSeconds: 39 },
  z5Q2dgibHBw: { sectionSlug: "real-estate", category: "Real Estate", keyword: "real estate video editing sample", uploadDate: "2026-07-27T12:50:21-07:00", durationSeconds: 57 },
  dDHtqtPg5Gw: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:36:04-07:00", durationSeconds: 94 },
  "Nunighw-jfY": { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:36:29-07:00", durationSeconds: 90 },
  krmddxGs4hQ: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:36:56-07:00", durationSeconds: 95 },
  lPmzmb3OFN0: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:37:30-07:00", durationSeconds: 82 },
  "m3R-CzNuHEM": { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:37:51-07:00", durationSeconds: 89 },
  "92OSZrH1cHQ": { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:38:21-07:00", durationSeconds: 89 },
  hb2zphjD0cs: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:39:20-07:00", durationSeconds: 87 },
  w4Jt1nCgzJQ: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:39:44-07:00", durationSeconds: 80 },
  q8HSdVYqr2M: { sectionSlug: "podcast", category: "Podcast", keyword: "podcast video editing sample", uploadDate: "2026-07-30T11:41:15-07:00", durationSeconds: 89 },
  "0xpJWMHgFpM": { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:56:03-07:00", durationSeconds: 68 },
  sMLhKRY_lIA: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:56:20-07:00", durationSeconds: 68 },
  XtxMI_lcVsw: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T15:04:31-07:00", durationSeconds: 73 },
  "XFr4-wNfipM": { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:56:55-07:00", durationSeconds: 71 },
  w2NljBZqMFA: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:57:24-07:00", durationSeconds: 67 },
  JLBeUI9I_WU: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:57:03-07:00", durationSeconds: 67 },
  "3_hjM8kTMlg": { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:57:40-07:00", durationSeconds: 67 },
  QNnsPzvjRTI: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:57:56-07:00", durationSeconds: 69 },
  zNDjnv24Aj8: { sectionSlug: "daily-vlog", category: "Daily Vlog", keyword: "daily vlog video editing sample", uploadDate: "2026-07-30T14:58:13-07:00", durationSeconds: 66 },
} as const satisfies Record<string, PortfolioVideoSeoSource>;

export const PORTFOLIO_VIDEO_SEO_IDS = Object.keys(PORTFOLIO_VIDEO_SEO_SOURCE) as Array<keyof typeof PORTFOLIO_VIDEO_SEO_SOURCE>;

export function isPortfolioVideoSeoPath(path: string) {
  const match = path.match(/^\/portfolio\/video\/([A-Za-z0-9_-]{11})$/);
  return Boolean(match && Object.prototype.hasOwnProperty.call(PORTFOLIO_VIDEO_SEO_SOURCE, match[1]));
}

export function getPortfolioVideoSeo(video: PortfolioVideo, section: Pick<PortfolioSection, "slug">) {
  if (!Object.prototype.hasOwnProperty.call(PORTFOLIO_VIDEO_SEO_SOURCE, video.youtubeId)) return null;
  const source = PORTFOLIO_VIDEO_SEO_SOURCE[video.youtubeId as keyof typeof PORTFOLIO_VIDEO_SEO_SOURCE];
  if (source.sectionSlug !== section.slug || video.videoProvider !== "cloudinary") return null;
  if (video.videoUrl !== portfolioCloudinaryVideoUrls[video.youtubeId]) return null;

  const path = `/portfolio/video/${video.youtubeId}`;
  const title = `${video.title} | ${source.category} Video Editing | EdiCut`;
  const description = `Watch ${video.title}, a ${source.keyword} by VibeMotion Studios. This credited reference is shown for format inspiration, not as EdiCut work.`;
  const thumbnailAlt = `${video.title}: ${source.category} video editing reference from VibeMotion Studios`;

  return {
    path,
    category: source.category,
    keyword: source.keyword,
    title,
    description,
    thumbnailAlt,
    uploadDate: source.uploadDate,
    durationSeconds: source.durationSeconds,
    duration: `PT${source.durationSeconds}S`,
    width: video.orientation === "vertical" ? 720 : 1280,
    height: video.orientation === "vertical" ? 1280 : 720,
    videoUrl: video.videoUrl,
    thumbnailUrl: cloudinaryVideoThumbnailUrl(video.videoUrl),
    sourceUrl: "https://vibemotionstudios.com/",
    youtubeUrl: `https://www.youtube.com/watch?v=${video.youtubeId}`,
  };
}
