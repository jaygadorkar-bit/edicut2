import type { LoaderFunctionArgs, MetaDescriptor, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import { PageShell } from "../components/site/Marketing.js";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { getPortfolioVideoSeo, PORTFOLIO_VIDEO_SEO_SOURCE } from "../lib/portfolio-video-seo";
import { createRouteMeta, getCanonicalSiteOrigin, getCanonicalUrl } from "../lib/seo";
import "../styles/portfolio-video.css";

export async function loader({ context, params }: LoaderFunctionArgs) {
  const youtubeId = params.youtubeId || "";
  if (!Object.prototype.hasOwnProperty.call(PORTFOLIO_VIDEO_SEO_SOURCE, youtubeId)) throw new Response("Not Found", { status: 404 });

  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const sections = publicPortfolioSections(await getPortfolioSections(db, context));
  for (const section of sections) {
    const video = section.videos.find((item) => item.youtubeId === youtubeId);
    if (!video) continue;
    const seo = getPortfolioVideoSeo(video, section);
    if (seo) return { video, section, seo };
  }

  throw new Response("Not Found", { status: 404 });
}

export const meta: MetaFunction<typeof loader> = (args) => {
  const data = args.loaderData;
  if (!data?.seo) return createRouteMeta(args, "Video reference not found | EdiCut", "This portfolio video reference is unavailable.");

  const base = createRouteMeta(args, data.seo.title, data.seo.description);
  const rootData = args.matches.find((match) => match.id === "root")?.loaderData as { appUrl?: string } | undefined;
  const canonicalHref = (base.find((item) => "tagName" in item && item.tagName === "link" && item.rel === "canonical") as { href?: string } | undefined)?.href;
  const indexable = base.some((item) => "name" in item && item.name === "robots" && item.content === "index, follow")
    && canonicalHref === getCanonicalUrl(rootData?.appUrl, args.location.pathname);
  const metadata: MetaDescriptor[] = base.map((item) => {
    if ("property" in item) {
      if (item.property === "og:type") return { ...item, content: "video.other" };
      if (item.property === "og:image") return { ...item, content: data.seo.thumbnailUrl };
      if (item.property === "og:image:type") return { ...item, content: "image/jpeg" };
      if (item.property === "og:image:width") return { ...item, content: String(data.seo.width) };
      if (item.property === "og:image:height") return { ...item, content: String(data.seo.height) };
      if (item.property === "og:image:alt") return { ...item, content: data.seo.thumbnailAlt };
    }
    if ("name" in item && item.name === "twitter:image") return { ...item, content: data.seo.thumbnailUrl };
    return item;
  });

  metadata.push(
    { property: "og:video", content: data.seo.videoUrl },
    { property: "og:video:secure_url", content: data.seo.videoUrl },
    { property: "og:video:type", content: "video/mp4" },
    { property: "og:video:width", content: String(data.seo.width) },
    { property: "og:video:height", content: String(data.seo.height) },
    { property: "og:video:duration", content: String(data.seo.durationSeconds) },
    { property: "video:tag", content: "video editing" },
    { property: "video:tag", content: data.seo.category },
    { name: "twitter:image:alt", content: data.seo.thumbnailAlt },
  );
  if (indexable) metadata.push({ "script:ld+json": createPortfolioVideoStructuredData(data.video, data.section, data.seo) });
  return metadata;
};

export default function PortfolioVideoPage() {
  const data = useLoaderData<typeof loader>();
  const publishedDate = new Date(`${data.seo.uploadDate.slice(0, 10)}T00:00:00Z`);
  const publishedLabel = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(publishedDate);

  return (
    <PageShell className="portfolio-watch-page">
      <article className="portfolio-watch-container" aria-labelledby="portfolio-watch-title">
        <nav className="portfolio-watch-breadcrumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link><span aria-hidden="true">/</span>
          <Link to="/portfolio">Video portfolio</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{data.video.title}</span>
        </nav>

        <div className="portfolio-watch-layout">
          <div className="portfolio-watch-main">
            <p className="portfolio-watch-kicker">{data.seo.category} video editing reference</p>
            <h1 id="portfolio-watch-title">{data.video.title}</h1>
            <p className="portfolio-watch-intro">{data.seo.description}</p>
            <div className={`portfolio-watch-frame ${data.video.orientation === "vertical" ? "portfolio-watch-frame--vertical" : ""}`}>
              <video
                className="portfolio-watch-video"
                src={data.seo.videoUrl}
                poster={data.seo.thumbnailUrl}
                width={data.seo.width}
                height={data.seo.height}
                controls
                controlsList="nodownload"
                playsInline
                preload="metadata"
                aria-label={`${data.video.title}, ${data.seo.category} video editing reference`}
                onContextMenu={(event) => event.preventDefault()}
              />
            </div>
          </div>

          <aside className="portfolio-watch-details" aria-labelledby="portfolio-watch-details-title">
            <p className="portfolio-watch-details-kicker">Reference video</p>
            <h2 id="portfolio-watch-details-title">About this example</h2>
            <dl>
              <div><dt>Format</dt><dd>{data.seo.category}</dd></div>
              <div><dt>Original creator</dt><dd>VibeMotion Studios</dd></div>
              <div><dt>Original publish date</dt><dd><time dateTime={data.seo.uploadDate}>{publishedLabel}</time></dd></div>
              <div><dt>Runtime</dt><dd>{formatDuration(data.seo.durationSeconds)}</dd></div>
            </dl>
            <p className="portfolio-watch-credit">This video is credited to VibeMotion Studios and is presented as a format reference. It was not produced by EdiCut.</p>
            <a className="portfolio-watch-source" href={data.seo.youtubeUrl} target="_blank" rel="noreferrer">View original on YouTube</a>
            <Link className="portfolio-watch-back" to="/portfolio">Browse all video editing samples</Link>
          </aside>
        </div>
      </article>
    </PageShell>
  );
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function createPortfolioVideoStructuredData(
  video: Awaited<ReturnType<typeof loader>>["video"],
  section: Awaited<ReturnType<typeof loader>>["section"],
  seo: Awaited<ReturnType<typeof loader>>["seo"],
) {
  const origin = getCanonicalSiteOrigin();
  const pageUrl = new URL(seo.path, `${origin}/`).toString();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "VideoObject",
        "@id": `${pageUrl}#video`,
        name: video.title,
        description: seo.description,
        thumbnailUrl: [seo.thumbnailUrl],
        uploadDate: seo.uploadDate,
        duration: seo.duration,
        contentUrl: seo.videoUrl,
        encodingFormat: "video/mp4",
        inLanguage: "en",
        author: { "@type": "Organization", name: "VibeMotion Studios", url: seo.sourceUrl },
        publisher: { "@id": `${origin}/#organization` },
        mainEntityOfPage: { "@id": pageUrl },
        isPartOf: { "@id": `${origin}/portfolio` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
          { "@type": "ListItem", position: 2, name: "Video portfolio", item: `${origin}/portfolio` },
          { "@type": "ListItem", position: 3, name: section.name, item: pageUrl },
          { "@type": "ListItem", position: 4, name: video.title, item: pageUrl },
        ],
      },
    ],
  };
}

