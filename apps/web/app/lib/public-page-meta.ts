import { DEFAULT_SEO_DESCRIPTION, DEFAULT_SEO_TITLE } from "./seo";

export type PublicPageMetaSpec = {
  label: string;
  title: string;
  description: string;
  focusKeyword: string;
  socialImageUrl?: string;
};

/**
 * Single source of truth for static public marketing, guide, and policy page metadata.
 * Every route owns a distinct buyer search intent and focus keyword to avoid cannibalization.
 */
export const PUBLIC_PAGE_META = {
  "/": {
    label: "Home",
    title: DEFAULT_SEO_TITLE,
    description: DEFAULT_SEO_DESCRIPTION,
    focusKeyword: "YouTube video editing service",
  },
  "/why-hire-us": {
    label: "Why hire EdiCut",
    title: "Why Hire a Managed Video Editing Studio? | EdiCut",
    description:
      "Hire a managed video editing studio with a dedicated editor, project manager, and QA review—built for creators who want reliable weekly uploads.",
    focusKeyword: "managed video editing studio",
  },
  "/compare/edicut-vs-freelancer": {
    label: "EdiCut vs. Freelancer",
    title: "EdiCut vs. Freelance Video Editor: Comparison | EdiCut",
    description:
      "Compare hiring a managed video editing studio vs. a freelance video editor on cost, reliability, QA review, backup editors, and revision workflow.",
    focusKeyword: "EdiCut vs freelance video editor",
  },
  "/youtube-video-editing-cost": {
    label: "Video Editing Cost Guide",
    title: "How Much Does YouTube Video Editing Cost? Guide | EdiCut",
    description:
      "How much does it cost to hire a YouTube or short-form video editor? Compare per-video rates from $20, monthly plans, and estimate your budget.",
    focusKeyword: "YouTube video editing cost",
  },
  "/services": {
    label: "Services",
    title: "Video Editing Services by Format & Niche | EdiCut",
    description:
      "Browse 12 video editing services by format: YouTube channels, podcasts, Reels, TikTok, Shorts, gaming, real estate, fitness, and custom thumbnails.",
    focusKeyword: "video editing services by format",
  },
  "/portfolio": {
    label: "Portfolio",
    title: "Video Editing Portfolio & Client Samples | EdiCut",
    description:
      "Watch real 16:9 and 9:16 video editing portfolio samples across talking-head YouTube, Reels, Shorts, podcasts, real estate tours, and daily vlogs.",
    focusKeyword: "video editing portfolio",
  },
  "/faq": {
    label: "FAQs",
    title: "Video Editing FAQs: Revisions, Footage & Refunds | EdiCut",
    description:
      "Get answers to video editing FAQs on sharing raw footage, revision rounds, custom thumbnails, package limits, delivery timing, and 14-day refunds.",
    focusKeyword: "video editing FAQs",
  },
  "/contact": {
    label: "Contact",
    title: "Contact Our Video Editing Team | Custom Quotes | EdiCut",
    description:
      "Request a custom video editing quote or discuss your YouTube, podcast, Shorts, or Reels upload schedule—get scope and pricing within 24 hours.",
    focusKeyword: "custom video editing quote",
  },
  "/privacy": {
    label: "Privacy policy",
    title: "Privacy Policy & Creator Data Protection | EdiCut",
    description:
      "Read how EdiCut protects your account details, confidential source footage links, project briefs, and billing records across our platform.",
    focusKeyword: "creator footage privacy policy",
  },
  "/terms": {
    label: "Terms of service",
    title: "Terms of Service & Editing Scope Terms | EdiCut",
    description:
      "Review EdiCut terms of service covering editing scope, package limits, revision policies, billing, cancellations, and our 14-day refund policy.",
    focusKeyword: "video editing terms of service",
  },
  "/blog": {
    label: "Blog",
    title: "Video Editing Guides, Checklists & Creator Blog | EdiCut",
    description:
      "Read 6 practical video editing guides and checklists for YouTube creators, podcasters, and short-form channels—briefs, retention, and repurposing.",
    focusKeyword: "video editing guides",
    socialImageUrl: "/images/blog/choose-editing-partner.webp",
  },
} as const satisfies Record<string, PublicPageMetaSpec>;

export function getYoutubeCostGuideDescription(startLabel: string) {
  return `How much does it cost to hire a YouTube or short-form video editor? Compare per-video rates from ${startLabel}, monthly plans, and estimate your budget.`;
}
