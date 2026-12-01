import type { PortfolioSection, PortfolioVideo } from "./portfolio.server";
import { cloudinaryVideoThumbnailUrl } from "./cloudinary";
import { portfolioCloudinaryVideoUrls } from "./portfolio-cloudinary-assets";

// Public video references from Vibe Motion Studio's portfolio. The titles and
// categories follow the source gallery; these are references, not EdiCut work.
function sample(
  youtubeId: string,
  title: string,
  tag: string,
  orientation: PortfolioVideo["orientation"] = "horizontal",
): PortfolioVideo {
  const videoUrl = portfolioCloudinaryVideoUrls[youtubeId];
  if (!videoUrl) throw new Error(`Missing Cloudinary video for portfolio item ${youtubeId}.`);

  return {
    id: `sample-${youtubeId}`,
    title,
    creatorName: "Vibe Motion Studio",
    tag,
    uniqueSellingPoint: "YouTube sample",
    videoUrl,
    youtubeId,
    videoProvider: "cloudinary",
    thumbnailUrl: cloudinaryVideoThumbnailUrl(videoUrl),
    orientation,
    sortOrder: 0,
  };
}

const sections = [
  {
    name: "Talking Head",
    slug: "talking-head",
    videos: [
      sample("_GHgzUHB25Y", "Talking-Head Demo 1", "Talking Head"),
      sample("0VEP6p3uJQM", "Talking-Head Demo 2", "Talking Head"),
      sample("I2-Ju5pMAKc", "Talking-Head Demo 3", "Talking Head"),
      sample("Msmg4bTg2t8", "Talking-Head Demo 4", "Talking Head"),
      sample("c5L0LQm6418", "Talking-Head Demo 5", "Talking Head"),
      sample("g2VdmYEILyo", "Talking-Head Demo 6", "Talking Head"),
      sample("kQGreQLvNjU", "Talking-Head Demo 7", "Talking Head"),
      sample("TPmMrJ7RGgk", "Talking-Head Demo 8", "Talking Head"),
      sample("4hXYZVgRuQ4", "Talking-Head Demo 9", "Talking Head"),
    ],
  },
  {
    name: "Reels/Shorts",
    slug: "reels-shorts",
    videos: [
      sample("Vzh50QSR0mw", "Shorts & Reels 1", "Reels/Shorts", "vertical"),
      sample("NsjAGOso25A", "Shorts & Reels 2", "Reels/Shorts", "vertical"),
      sample("BMtnwYpdOmo", "Shorts & Reels 3", "Reels/Shorts", "vertical"),
      sample("-3xB6Kv1WDY", "Shorts & Reels 4", "Reels/Shorts", "vertical"),
      sample("sKqS6cBLWLs", "Shorts & Reels 5", "Reels/Shorts", "vertical"),
      sample("pJlzvpSGtzE", "Shorts & Reels 6", "Reels/Shorts", "vertical"),
    ],
  },
  {
    name: "Real Estate",
    slug: "real-estate",
    videos: [
      sample("yzFd_A7tbg4", "Real Estate 1", "Real Estate", "vertical"),
      sample("LiADHenPRRY", "Real Estate 2", "Real Estate", "vertical"),
      sample("3rThsINb_9k", "Real Estate 3", "Real Estate", "vertical"),
      sample("fCWQvH-I8Ac", "Real Estate 4", "Real Estate", "vertical"),
      sample("nvThjL9x_cA", "Real Estate 5", "Real Estate", "vertical"),
      sample("z5Q2dgibHBw", "Real Estate 6", "Real Estate", "vertical"),
    ],
  },
  {
    name: "Podcast",
    slug: "podcast",
    videos: [
      sample("dDHtqtPg5Gw", "Podcast 1", "Podcast"),
      sample("Nunighw-jfY", "Podcast 2", "Podcast"),
      sample("krmddxGs4hQ", "Podcast 3", "Podcast"),
      sample("lPmzmb3OFN0", "Podcast 4", "Podcast"),
      sample("m3R-CzNuHEM", "Podcast 5", "Podcast"),
      sample("92OSZrH1cHQ", "Podcast 6", "Podcast"),
      sample("hb2zphjD0cs", "Podcast 7", "Podcast"),
      sample("w4Jt1nCgzJQ", "Podcast 8", "Podcast"),
      sample("q8HSdVYqr2M", "Podcast 9", "Podcast"),
    ],
  },
  {
    name: "Daily Vlog",
    slug: "daily-vlog",
    videos: [
      sample("0xpJWMHgFpM", "Daily Vlog 1", "Daily Vlog"),
      sample("sMLhKRY_lIA", "Daily Vlog 2", "Daily Vlog"),
      sample("XtxMI_lcVsw", "Daily Vlog 3", "Daily Vlog"),
      sample("XFr4-wNfipM", "Daily Vlog 4", "Daily Vlog"),
      sample("w2NljBZqMFA", "Daily Vlog 5", "Daily Vlog"),
      sample("JLBeUI9I_WU", "Daily Vlog 6", "Daily Vlog"),
      sample("3_hjM8kTMlg", "Daily Vlog 7", "Daily Vlog"),
      sample("QNnsPzvjRTI", "Daily Vlog 8", "Daily Vlog"),
      sample("zNDjnv24Aj8", "Daily Vlog 9", "Daily Vlog"),
    ],
  },
];

export const defaultPortfolioSections: PortfolioSection[] = sections.map((section, sectionIndex) => ({
  id: `portfolio-${section.slug}`,
  name: section.name,
  slug: section.slug,
  active: true,
  sortOrder: sectionIndex + 1,
  videos: section.videos.map((video, videoIndex) => ({
    ...video,
    id: `${section.slug}-${video.id}`,
    sortOrder: videoIndex + 1,
  })),
}));
