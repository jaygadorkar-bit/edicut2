import { BLOG_POSTS } from "./blog";
import { DEFAULT_CONTACT_EMAIL } from "./contact-email";
import { DEFAULT_GEO_BRAND_SUMMARY, type GeoEntityProfile } from "./geo";
import { DEFAULT_PUBLIC_SITE_ORIGIN, DEFAULT_SEO_DESCRIPTION } from "./seo";
import { SERVICE_PAGES } from "./services";
import { formatPackagePrice, type EditingPackage } from "./subscriptions";

function absoluteUrl(path: string, origin = DEFAULT_PUBLIC_SITE_ORIGIN) {
  return new URL(path, `${origin}/`).toString();
}

export function buildLlmsTxt(
  packages: readonly EditingPackage[],
  origin = DEFAULT_PUBLIC_SITE_ORIGIN,
  geoEntity?: Partial<GeoEntityProfile>,
) {
  const singlePackages = packages.filter((item) => item.packageType === "single");
  const monthlyPackages = packages.filter((item) => item.packageType === "monthly");
  const brandSummary = geoEntity?.brandSummary?.trim() || DEFAULT_GEO_BRAND_SUMMARY;
  const keyFacts = geoEntity?.keyFacts?.filter((fact) => fact.trim()) ?? [];

  const lines: string[] = [
    "# EdiCut",
    "",
    `> ${DEFAULT_SEO_DESCRIPTION}`,
    "",
    brandSummary,
    "",
    ...(keyFacts.length > 0
      ? ["## Key Facts", ...keyFacts.map((fact) => `- ${fact}`), ""]
      : []),
    "## Core Pages",
    `- [Home](${absoluteUrl("/", origin)}): Overview of EdiCut video editing services, studio workflow, pricing, and portfolio.`,
    `- [All Video Editing Services](${absoluteUrl("/services", origin)}): Complete directory of video editing services by format and creator niche.`,
    `- [Why Hire Us](${absoluteUrl("/why-hire-us", origin)}): Studio vs. freelance editor comparison, dedicated team workflow, and QA process.`,
    `- [Video Editing Pricing](${absoluteUrl("/pricing", origin)}): Single-video and monthly video editing packages with clear scope.`,
    `- [Monthly Packages](${absoluteUrl("/pricing/monthly-packages", origin)}): Reserved monthly editing hours for consistent creator upload schedules.`,
    `- [EdiCut vs. Freelancer Comparison](${absoluteUrl("/compare/edicut-vs-freelancer", origin)}): Side-by-side comparison of hiring a managed editing studio vs. a solo freelancer.`,
    `- [YouTube Video Editing Cost Guide](${absoluteUrl("/youtube-video-editing-cost", origin)}): Transparent pricing breakdown and interactive monthly cost estimator.`,
    `- [Portfolio](${absoluteUrl("/portfolio", origin)}): Edited video samples across talking head, Reels/Shorts, podcasts, real estate, and vlogs.`,
    `- [FAQ](${absoluteUrl("/faq", origin)}): Answers on footage handoff, turnaround, revisions, thumbnails, refunds, and billing.`,
    `- [Contact](${absoluteUrl("/contact", origin)}): Discuss your video format, footage, and schedule (${DEFAULT_CONTACT_EMAIL}).`,
    `- [Creator Blog](${absoluteUrl("/blog", origin)}): Video editing guides, checklists, and retention workflows.`,
    "",
    "## Video Editing Services",
    ...SERVICE_PAGES.map(
      (service) => `- [${service.title}](${absoluteUrl(`/services/${service.slug}`, origin)}): ${service.description}`,
    ),
    "",
  ];

  if (singlePackages.length > 0 || monthlyPackages.length > 0) {
    lines.push("## Editing Packages");
    for (const pkg of [...singlePackages, ...monthlyPackages]) {
      const priceLabel = pkg.packageType === "monthly"
        ? `${formatPackagePrice(pkg.basePrice)}/month`
        : `${formatPackagePrice(pkg.basePrice)}/video`;
      lines.push(`- [${pkg.name}](${absoluteUrl(`/pricing/${pkg.slug}`, origin)}) (${priceLabel}): ${pkg.description}`);
    }
    lines.push("");
  }

  lines.push("## Creator Guides (Blog)");
  for (const post of BLOG_POSTS) {
    lines.push(`- [${post.title}](${absoluteUrl(`/blog/${post.slug}`, origin)}): ${post.description}`);
  }

  lines.push(
    "",
    "## Full Reference",
    `- [llms-full.txt](${absoluteUrl("/llms-full.txt", origin)}): Complete Markdown reference including service deliverables, pricing specs, and FAQs.`,
    "",
  );

  return lines.join("\n");
}

export function buildLlmsFullTxt(
  packages: readonly EditingPackage[],
  origin = DEFAULT_PUBLIC_SITE_ORIGIN,
  geoEntity?: Partial<GeoEntityProfile>,
) {
  const sections: string[] = [
    buildLlmsTxt(packages, origin, geoEntity).trimEnd(),
    "",
    "---",
    "",
    "## Detailed Service Breakdown",
  ];

  for (const service of SERVICE_PAGES) {
    sections.push(
      "",
      `### ${service.title}`,
      `URL: ${absoluteUrl(`/services/${service.slug}`, origin)}`,
      `Audience: ${service.audience}`,
      `Format: ${service.format} | Focus: ${service.focus}`,
      "",
      service.introduction,
      "",
      "Deliverables:",
      ...service.deliverables.map((item) => `- **${item.title}**: ${item.description}`),
    );
    if (service.questions.length > 0) {
      sections.push("", "Common Questions:");
      for (const faq of service.questions) {
        sections.push(`- **${faq.question}** ${faq.answer}`);
      }
    }
  }

  if (packages.length > 0) {
    sections.push("", "---", "", "## Pricing Package Specifications");
    for (const pkg of packages) {
      const priceLabel = pkg.packageType === "monthly"
        ? `${formatPackagePrice(pkg.basePrice)} USD / month`
        : `${formatPackagePrice(pkg.basePrice)} USD / video`;
      sections.push(
        "",
        `### ${pkg.name} — ${priceLabel}`,
        `URL: ${absoluteUrl(`/pricing/${pkg.slug}`, origin)}`,
        pkg.description,
        ...pkg.features.map((feature) => `- ${feature}`),
      );
    }
  }

  sections.push("", "---", "", "## Editorial Guides Summary");
  for (const post of BLOG_POSTS) {
    sections.push(
      "",
      `### ${post.title}`,
      `URL: ${absoluteUrl(`/blog/${post.slug}`, origin)} | Published: ${post.publishedAt} | Topic: ${post.primaryKeyword}`,
      post.excerpt,
      `Key takeaway: ${post.takeaway}`,
    );
  }

  sections.push("");
  return sections.join("\n");
}
