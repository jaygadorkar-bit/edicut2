import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Clapperboard,
  ClipboardList,
  Film,
  Layers,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Users,
  Video,
  Workflow,
} from "lucide-react";
import { EditingArtwork } from "../components/site/EditingArtwork";
import { FaqSection } from "../components/site/FaqSection";
import { ButtonLink, PageShell } from "../components/site/Marketing";
import { PackagePromoVideo } from "../components/site/PackagePromoVideo";
import {
  ServiceBriefArtwork,
  ServiceDeliverableArtwork,
  ServiceOverviewArtwork,
} from "../components/site/ServiceDetailArtworks";
import { ServiceDirectoryCard, getServiceIcon } from "../components/site/ServiceDirectoryCard";
import { ServicePackages } from "../components/site/ServicePackages";
import { InstagramReelsSamplesSection, InstagramReelsShowcase } from "../components/site/InstagramReelsShowcase";
import { getBlogPost } from "../lib/blog";
import { shouldSuppressFirstOrderOffer } from "../lib/first-order-offer.server";
import { getDbFromContext } from "../lib/db.server";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { defaultPortfolioSections } from "../lib/portfolio-demo";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { loadServicePackages } from "../lib/service-packages.server";
import { getServiceBySlug } from "../lib/services";
import { createFaqStructuredData, createRouteMeta, getCanonicalSiteOrigin, serializeJsonLd } from "../lib/seo";
import "../styles/faq.css";
import "../styles/promo-video.css";
import "../styles/services.css";

export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const service = getServiceBySlug(params.slug);
  if (!service) throw new Response("Service not found", { status: 404 });
  const relatedGuides = (serviceGuideSlugs[service.slug] ?? []).map(getBlogPost)
    .filter((post) => post !== undefined)
    .map(({ slug, title, excerpt, category }) => ({ slug, title, excerpt, category }));
  const db = getSupabaseClient(context) ? null : getDbFromContext(context ?? {});
  const [packages, suppressFirstOrderOffer, savedPortfolioSections] = await Promise.all([
    loadServicePackages(context),
    shouldSuppressFirstOrderOffer(request, context),
    service.slug === "instagram-reels-editing"
      ? getPortfolioSections(db, context).catch(() => [])
      : Promise.resolve([]),
  ]);
  const reelsSections = service.slug === "instagram-reels-editing"
    ? (() => {
        const publicSections = publicPortfolioSections(savedPortfolioSections);
        const match = publicSections.find((item) => item.slug === "reels-shorts");
        if (match?.videos.length) return [match];
        const fallback = defaultPortfolioSections.find((item) => item.slug === "reels-shorts");
        return fallback ? [fallback] : [];
      })()
    : [];
  return { service, relatedGuides, packages, suppressFirstOrderOffer, reelsSections };
}

export const meta: MetaFunction<typeof loader> = (args) => createRouteMeta(args,
  args.loaderData?.service.metaTitle ?? "Service Not Found | EdiCut",
  args.loaderData?.service.description ?? "Explore EdiCut's video editing and thumbnail services.",
);

function sentenceCaseServiceTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/\byoutube\b/gu, "YouTube")
    .replace(/\btiktok\b/gu, "TikTok")
    .replace(/\binstagram reels\b/gu, "Instagram Reels");
}

const serviceGuideSlugs: Record<string, string[]> = {
  "youtube-video-editing": ["how-to-choose-youtube-video-editing-service", "youtube-video-editing-brief-checklist", "youtube-audience-retention-editing-checklist"],
  "podcast-video-editing": ["video-podcast-editing-checklist"],
  "short-form-video-editing": ["repurpose-youtube-videos-into-shorts"],
  "gaming-video-editing": ["youtube-video-editing-brief-checklist", "repurpose-youtube-videos-into-shorts"],
  "youtube-thumbnail-design": ["youtube-video-editing-brief-checklist", "how-to-choose-youtube-video-editing-service"],
  "fitness-video-editing": ["youtube-audience-retention-editing-checklist", "repurpose-youtube-videos-into-shorts"],
  "educational-video-editing": ["youtube-audience-retention-editing-checklist", "youtube-video-editing-brief-checklist"],
  "product-review-video-editing": ["how-to-choose-youtube-video-editing-service", "youtube-video-editing-brief-checklist"],
  "vlog-video-editing": ["youtube-audience-retention-editing-checklist", "3-reasons-why-you-should-hire-edicut"],
  "tiktok-video-editing": ["repurpose-youtube-videos-into-shorts", "youtube-audience-retention-editing-checklist"],
  "instagram-reels-editing": ["repurpose-youtube-videos-into-shorts", "youtube-video-editing-brief-checklist"],
};

const heroOrnaments = [
  { Icon: Clapperboard, className: "neo-floating-icon-1 hidden sm:block", style: { top: "9%", left: "5%" }, size: 68 },
  { Icon: Scissors, className: "neo-floating-icon-3 hidden md:block", style: { top: "42%", left: "3%" }, size: 60 },
  { Icon: Film, className: "neo-floating-icon-2 hidden sm:block", style: { top: "11%", right: "5%" }, size: 68 },
  { Icon: Video, className: "neo-floating-icon-1 hidden md:block", style: { top: "45%", right: "3%" }, size: 62 },
];

const processStages = ["upload", "edit", "review"] as const;

export default function ServicePage() {
  const { service, relatedGuides, packages, suppressFirstOrderOffer, reelsSections } = useLoaderData<typeof loader>();
  const isInstagramReelsPage = service.slug === "instagram-reels-editing";
  const serviceName = sentenceCaseServiceTitle(service.title);
  const ServiceIcon = getServiceIcon(service.slug);
  const origin = getCanonicalSiteOrigin();
  const url = `${origin}/services/${service.slug}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        "@id": `${url}#service`,
        name: service.title,
        serviceType: service.title,
        description: service.description,
        url,
        areaServed: "Worldwide",
        provider: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
          { "@type": "ListItem", position: 2, name: "Services", item: `${origin}/services` },
          { "@type": "ListItem", position: 3, name: service.title, item: url },
        ],
      },
      createFaqStructuredData(service.questions),
    ],
  };
  const relatedServices = service.relatedSlugs.map(getServiceBySlug).filter((item) => item !== undefined);

  return (
    <PageShell className="neo-homepage-shell services-page service-detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />
      <div className="neo-home service-detail-home">
        <div className="services-container">
          <nav className="services-breadcrumb service-detail-breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li><Link to="/">Home</Link></li>
              <li><Link to="/services">Services</Link></li>
              <li aria-current="page">{service.title}</li>
            </ol>
          </nav>

          <section className="service-detail-hero" aria-labelledby="service-title" data-analytics-region="hero">
            <div aria-hidden="true" className="service-detail-hero__ornaments">
              {heroOrnaments.map(({ Icon, className, style, size }) => (
                <div key={className + size} className={`services-hero-ornament ${className}`} style={style}>
                  <Icon size={size} strokeWidth={1.55} />
                </div>
              ))}
            </div>
            <div className="service-detail-hero__copy">
              <p className="neo-pill service-detail-hero__format" data-stagger-item>
                <ServiceIcon size={16} aria-hidden="true" />
                <span>{service.format}</span>
              </p>
              <h1 id="service-title" className="neo-hero-title neo-ink" data-stagger-item>
                {service.heading ?? service.title}
              </h1>
              <p className="services-lead" data-stagger-item>{service.summary}</p>
              <div className="services-actions" data-stagger-item>
                <a href="#service-packages" className="neo-button neo-button--primary">
                  {isInstagramReelsPage ? "Order Reels package" : "See packages"} <ChevronDown size={17} aria-hidden="true" />
                </a>
                {isInstagramReelsPage ? (
                  <a href="#instagram-reels-samples" className="neo-button neo-button--secondary">
                    See real samples <ChevronDown size={17} aria-hidden="true" />
                  </a>
                ) : (
                  <ButtonLink to="/portfolio" variant="secondary">See real samples</ButtonLink>
                )}
              </div>
              {isInstagramReelsPage ? (
                <ul className="ig-trust-strip" aria-label="Instagram video editing highlights" data-stagger-item>
                  <li><Check size={15} aria-hidden="true" /> From $20 / Reel</li>
                  <li><Check size={15} aria-hidden="true" /> 24-hour first cut</li>
                  <li><Check size={15} aria-hidden="true" /> Free custom cover</li>
                  <li><Check size={15} aria-hidden="true" /> 14-day refund guarantee</li>
                </ul>
              ) : null}
            </div>
            <figure className="service-detail-hero__film neo-card" data-stagger-item>
              <PackagePromoVideo preload="none" showTranscript />
              <figcaption>
                <span>How EdiCut works</span>
                <span>45 sec</span>
              </figcaption>
            </figure>
          </section>

          {isInstagramReelsPage && reelsSections.length > 0 ? (
            <InstagramReelsSamplesSection reelsSections={reelsSections} />
          ) : null}

          <ServicePackages packages={packages} suppressFirstOrderOffer={suppressFirstOrderOffer} />

          {isInstagramReelsPage ? <InstagramReelsShowcase /> : null}

          <section className="services-section service-detail-approach" aria-labelledby="service-approach-title">
            <header className="service-detail-heading" data-stagger-item>
              <p className="neo-section-label">
                <Sparkles size={15} aria-hidden="true" /> Tailored for your format
              </p>
              <h2 id="service-approach-title" className="site-section-title">
                How does {serviceName} work?
              </h2>
              <p className="service-detail-subtitle">{service.audience}</p>
            </header>

            <div className="neo-card service-approach-card" data-stagger-item>
              <div className="service-approach-card__art">
                <ServiceOverviewArtwork slug={service.slug} />
              </div>
              <p className="service-approach-card__intro">{service.introduction}</p>
              <div className="service-approach-highlights">
                <article className="neo-inset service-approach-pill">
                  <span className="neo-icon-badge service-approach-pill__icon" aria-hidden="true">
                    <ServiceIcon size={18} />
                  </span>
                  <span className="service-approach-pill__label">Format</span>
                  <strong className="service-approach-pill__value">{service.format}</strong>
                </article>
                <article className="neo-inset service-approach-pill">
                  <span className="neo-icon-badge service-approach-pill__icon" aria-hidden="true">
                    <SlidersHorizontal size={18} />
                  </span>
                  <span className="service-approach-pill__label">Creative focus</span>
                  <strong className="service-approach-pill__value">{service.focus}</strong>
                </article>
                <article className="neo-inset service-approach-pill">
                  <span className="neo-icon-badge service-approach-pill__icon" aria-hidden="true">
                    <Users size={18} />
                  </span>
                  <span className="service-approach-pill__label">Built for</span>
                  <strong className="service-approach-pill__value">{service.audience}</strong>
                </article>
              </div>
            </div>
          </section>

          <section className="services-section service-detail-deliverables" aria-labelledby="service-work-title">
            <header className="service-detail-heading" data-stagger-item>
              <p className="neo-section-label">
                <Layers size={15} aria-hidden="true" /> Scope &amp; finishing
              </p>
              <h2 id="service-work-title" className="site-section-title">
                What does {serviceName} include?
              </h2>
              <p className="service-detail-subtitle">
                We agree on the deliverables and level of finishing before the project begins.
              </p>
            </header>

            <div className="service-deliverables-grid">
              {service.deliverables.map((item, index) => (
                <article key={item.title} className="neo-card service-deliverable-card" data-stagger-item>
                  <span className="services-step-number">0{index + 1}</span>
                  <div className="service-deliverable-card__art">
                    <ServiceDeliverableArtwork slug={service.slug} index={index} />
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="services-section service-detail-preparation" aria-labelledby="service-brief-title">
            <header className="service-detail-heading" data-stagger-item>
              <p className="neo-section-label">
                <ClipboardList size={15} aria-hidden="true" /> Prepare your handoff
              </p>
              <h2 id="service-brief-title" className="site-section-title">
                What do you need for {serviceName}?
              </h2>
              <p className="service-detail-subtitle">
                These details help the team assess your footage, understand your style, and set a realistic scope.
              </p>
            </header>

            <div className="neo-card service-prep-shell" data-stagger-item>
              <div className="service-prep-shell__art">
                <ServiceBriefArtwork />
              </div>
              <ul className="service-prep-grid">
                {service.preparation.map((item, index) => (
                  <li key={item} className="neo-inset service-prep-item">
                    <span className="service-prep-item__badge" aria-hidden="true">
                      <Check size={16} strokeWidth={2.5} />
                    </span>
                    <span className="service-prep-item__index" aria-hidden="true">0{index + 1}</span>
                    <p>{item}</p>
                  </li>
                ))}
              </ul>
              <div className="service-prep-shell__action">
                <Link to="/contact" className="neo-button neo-button--secondary">
                  Get help with your brief <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <section className="services-section service-detail-process" aria-labelledby="service-process-title">
            <header className="service-detail-heading" data-stagger-item>
              <p className="neo-section-label">
                <Workflow size={15} aria-hidden="true" /> From brief to publish
              </p>
              <h2 id="service-process-title" className="site-section-title">
                What happens during {serviceName}?
              </h2>
              <p className="service-detail-subtitle">
                A shared direction, a review, and an agreed final delivery.
              </p>
            </header>

            <ol className="service-process-grid">
              {service.process.map((item, index) => (
                <li key={item.title} className="neo-card service-process-card" data-stagger-item>
                  <span className="services-step-number">0{index + 1}</span>
                  <div className="service-process-card__art">
                    <EditingArtwork stage={processStages[index] ?? "review"} timelineScene={index === 1} />
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </li>
              ))}
            </ol>
          </section>

          <div className="service-detail-faq-wrap">
            <FaqSection
              className="service-detail-faq"
              items={service.questions}
              title={`Have questions about ${serviceName}?`}
              description="Straight answers on deliverables, revisions, and how we prepare your edit."
            />
          </div>

          <section className="services-section service-detail-closing" aria-labelledby="service-next-title">
            <div className="neo-card service-closing-card" data-stagger-item>
              <div className="service-closing-card__art">
                <EditingArtwork stage="review" />
              </div>
              <p className="neo-section-label">
                <Clapperboard size={15} aria-hidden="true" /> Ready for your next upload
              </p>
              <h2 id="service-next-title" className="site-section-title">
                Need {serviceName} for your next video?
              </h2>
              <p className="service-detail-subtitle">
                See current packages, scope, and revision allowances, or share your brief for help choosing.
              </p>
              <div className="services-actions">
                <a href="#service-packages" className="neo-button neo-button--primary">See packages</a>
                <Link to="/contact" className="neo-button neo-button--secondary">
                  Talk with the team <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <section className="services-section service-detail-related" aria-labelledby="related-services-title">
            <nav className="services-related" aria-label="Related services">
              <header className="service-detail-heading" data-stagger-item>
                <p className="neo-section-label">
                  <Film size={15} aria-hidden="true" /> More editing formats
                </p>
                <h2 id="related-services-title" className="site-section-title">
                  Explore related video editing services
                </h2>
              </header>
              <div className={`services-directory-grid services-directory-grid--count-${relatedServices.length} mt-8`}>
                {relatedServices.map((item) => (
                  <ServiceDirectoryCard
                    key={item.slug}
                    to={`/services/${item.slug}`}
                    title={item.title}
                    description={item.summary}
                    label={item.format}
                    Icon={getServiceIcon(item.slug)}
                    actionLabel={`Explore ${item.title}`}
                    staggerItem
                  />
                ))}
              </div>
              <div className="service-related-action" data-stagger-item>
                <Link to="/services" className="neo-button neo-button--secondary">
                  View all services <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </nav>
          </section>

          {relatedGuides.length > 0 ? (
            <section className="services-section service-detail-related service-detail-related--guides" aria-labelledby="related-guides-title">
              <nav className="services-related" aria-label="Related editing guides">
                <header className="service-detail-heading" data-stagger-item>
                  <p className="neo-section-label">
                    <BookOpen size={15} aria-hidden="true" /> Creator playbooks
                  </p>
                  <h2 id="related-guides-title" className="site-section-title">
                    Related video editing guides
                  </h2>
                </header>
                <div className={`services-directory-grid services-directory-grid--count-${relatedGuides.length} mt-8`}>
                  {relatedGuides.map((post) => (
                    <ServiceDirectoryCard
                      key={post.slug}
                      to={`/blog/${post.slug}`}
                      title={post.title}
                      description={post.excerpt}
                      label={post.category}
                      Icon={BookOpen}
                      actionLabel={`Read ${post.title}`}
                      staggerItem
                    />
                  ))}
                </div>
              </nav>
            </section>
          ) : null}
        </div>
      </div>
    </PageShell>
  );
}
