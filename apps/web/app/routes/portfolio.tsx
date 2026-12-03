import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import { ArrowDown, ArrowUpRight, Check, Clapperboard, Film, Layers3, Scissors } from "lucide-react";
import { PageShell, PortfolioSection } from "../components/site/Marketing.js";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { getPortfolioVideoSeo } from "../lib/portfolio-video-seo";
import { createBreadcrumbStructuredData, createRouteMeta, getCanonicalSiteOrigin, isCanonicalIndexableMeta } from "../lib/seo";
import type { SingleVideoPackage } from "../lib/subscriptions";
import { configuredPublicEditingPackages, getPricingPackages } from "../lib/pricing.server";
import { PackagePriceDisplay } from "../components/site/PackagePriceDisplay";
import "../styles/package-prices.css";
import "../styles/portfolio.css";

export const meta: MetaFunction<typeof loader> = (args) => {
  const routeMeta = createRouteMeta(args,
    "Video Editing Portfolio & Samples | EdiCut",
    "See videos edited by EdiCut Team, including talking head, Reels, Shorts, real estate, podcasts, and daily vlogs.",
  );
  if (!isCanonicalIndexableMeta(routeMeta, "/portfolio")) return routeMeta;
  const origin = getCanonicalSiteOrigin();
  const sections = args.loaderData?.portfolioSections ?? [];
  const videoItems = sections.flatMap((section) =>
    section.videos.flatMap((video) => {
      const seo = getPortfolioVideoSeo(video, section);
      return seo ? [{ title: video.title, url: `${origin}${seo.path}` }] : [];
    }),
  );
  return [
    ...routeMeta,
    ...(videoItems.length > 0
      ? [{
          "script:ld+json": {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: "EdiCut video editing portfolio samples",
            numberOfItems: videoItems.length,
            itemListElement: videoItems.map((item, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: item.title,
              url: item.url,
            })),
          },
        }]
      : []),
    {
      "script:ld+json": createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Portfolio", path: "/portfolio" },
      ]),
    },
  ];
};

export async function loader({ context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const [portfolioSections, pricingPackages] = await Promise.all([
    getPortfolioSections(db, context).then(publicPortfolioSections),
    getPricingPackages(db, context),
  ]);
  return {
    portfolioSections,
    singleVideoPackages: configuredPublicEditingPackages(pricingPackages).filter((item): item is SingleVideoPackage => item.packageType === "single"),
  };
}

export default function PortfolioPage() {
  const { portfolioSections, singleVideoPackages } = useLoaderData<typeof loader>();
  const startingPackage = [...singleVideoPackages].sort((left, right) => left.basePrice - right.basePrice)[0] ?? null;
  const videoDetails = portfolioSections.flatMap((section) => {
    const videos = section.videos.flatMap((video) => {
      const seo = getPortfolioVideoSeo(video, section);
      return seo ? [{ title: video.title, path: seo.path }] : [];
    });
    return videos.length ? [{ name: section.name, slug: section.slug, videos }] : [];
  });

  return (
    <PageShell className="portfolio-page">
      <section data-analytics-region="portfolio" className="portfolio-hero" aria-labelledby="portfolio-title">
        <div className="portfolio-hero-objects" aria-hidden="true">
          <Clapperboard className="portfolio-hero-object portfolio-hero-object--clapper" strokeWidth={1.5} />
          <Scissors className="portfolio-hero-object portfolio-hero-object--scissors" strokeWidth={1.5} />
          <Film className="portfolio-hero-object portfolio-hero-object--film" strokeWidth={1.5} />
        </div>
        <div className="portfolio-container portfolio-hero-layout">
          <div className="portfolio-hero-copy">
            <p className="portfolio-kicker neo-section-label"><Film size={18} aria-hidden="true" /> Video editing examples</p>
            <h1 id="portfolio-title">Video editing samples for every creator format</h1>
            <p className="portfolio-description">
              Explore talking head, Reels and Shorts, real estate, podcast, and daily vlog videos edited by EdiCut Team.
            </p>
            <div className="portfolio-actions">
              <a href="#portfolio" className="neo-button portfolio-button portfolio-button-primary">
                Explore the videos <ArrowDown size={18} aria-hidden="true" />
              </a>
              <Link to="/pricing" className="neo-button portfolio-button">
                Shop editing packs <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
      <PortfolioSection full sections={portfolioSections} />
      {videoDetails.length ? (
        <details className="portfolio-container mb-10 rounded-2xl border border-slate-300 p-5">
          <summary className="cursor-pointer font-bold focus-visible:outline-2 focus-visible:outline-offset-4">All video details</summary>
          <nav className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="All portfolio video details">
            {videoDetails.map((section) => (
              <div key={section.slug}>
                <h2 className="font-bold">{section.name}</h2>
                <ul className="mt-2 space-y-1">
                  {section.videos.map((video) => (
                    <li key={video.path}>
                      <Link className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4" to={video.path}>{video.title}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </details>
      ) : null}
      <nav className="portfolio-container" aria-label="Explore video editing services">
        <h2 className="site-section-title">Explore services for these video formats</h2>
        <div className="portfolio-actions">
          <Link className="portfolio-text-link" to="/services/youtube-video-editing">YouTube video editing <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <Link className="portfolio-text-link" to="/services/podcast-video-editing">Podcast video editing <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <Link className="portfolio-text-link" to="/services/gaming-video-editing">Gaming video editing <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <Link className="portfolio-text-link" to="/services/short-form-video-editing">Short-form video editing <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <Link className="portfolio-text-link" to="/services/youtube-thumbnail-design">YouTube thumbnail design <ArrowUpRight size={18} aria-hidden="true" /></Link>
        </div>
      </nav>
      <section data-analytics-region="pricing" className="portfolio-packs" aria-labelledby="portfolio-packs-title">
        <div className="portfolio-container">
          <div className="portfolio-packs-panel">
            <div className="portfolio-packs-copy">
              <p className="portfolio-kicker neo-section-label"><Layers3 size={18} aria-hidden="true" /> Your next video starts here</p>
              <h2 id="portfolio-packs-title" className="site-section-title">Need video editing for your next upload?</h2>
              <p className="portfolio-description">
                Put these ideas to work for your channel. Choose an editing pack
                that fits your publishing schedule, and let us handle the cut.
              </p>
              <ul className="portfolio-packs-benefits">
                {["Clear monthly scope", "Free thumbnail with every video", "Room for your feedback"].map((benefit) => (
                  <li key={benefit}><Check size={17} aria-hidden="true" />{benefit}</li>
                ))}
              </ul>
            </div>
            <div className="portfolio-packs-action">
              <div className="portfolio-packs-offer">
                <span className="portfolio-pack-icon" aria-hidden="true"><Layers3 size={32} strokeWidth={1.5} /></span>
                <div className="portfolio-packs-offer-copy">
                  {startingPackage ? <>
                    <p>Single video edits from</p>
                    <div className="portfolio-packs-price"><PackagePriceDisplay pack={startingPackage} unit="/video" variant="portfolio" /></div>
                  </> : <p>Ask us about your next single-video edit.</p>}
                </div>
              </div>
              <Link to="/pricing" className="neo-button portfolio-button portfolio-button-primary">
                Shop editing packs <ArrowUpRight size={19} aria-hidden="true" />
              </Link>
              <Link to="/contact" className="portfolio-text-link">Need help choosing a pack?</Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
