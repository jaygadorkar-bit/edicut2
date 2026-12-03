import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import { ArrowUpRight, Camera, Check, Clapperboard, ClipboardList, Film, Scissors, Smartphone, Video } from "lucide-react";
import { EditingArtwork } from "../components/site/EditingArtwork";
import { FaqSection } from "../components/site/FaqSection";
import { PageShell } from "../components/site/Marketing";
import { PackagePromoVideo } from "../components/site/PackagePromoVideo";
import { ServiceDirectoryCard, getServiceIcon } from "../components/site/ServiceDirectoryCard";
import { ServicePackages } from "../components/site/ServicePackages";
import { shouldSuppressFirstOrderOffer } from "../lib/first-order-offer.server";
import { loadServicePackages } from "../lib/service-packages.server";
import { SERVICE_PAGES } from "../lib/services";
import { createPromoVideoStructuredData } from "../lib/package-seo";
import { createBreadcrumbStructuredData, createFaqStructuredData, createRouteMeta, getCanonicalSiteOrigin, serializeJsonLd } from "../lib/seo";
import promoVideoStyles from "../styles/promo-video.css?url";
import "../styles/services.css";

export const meta: MetaFunction = (args) => createRouteMeta(args,
  "Video Editing Services for Creators | EdiCut",
  "Explore EdiCut video editing services for YouTube, podcasts, Shorts, gaming, and thumbnails. Compare formats and find the service that fits your next upload.",
);

const heroOrnaments = [
  { Icon: Clapperboard, className: "neo-floating-icon-1 hidden sm:block", style: { top: "15%", left: "9%" }, size: 72 },
  { Icon: Video, className: "neo-floating-icon-2 hidden md:block", style: { top: "52%", left: "5%" }, size: 76 },
  { Icon: Scissors, className: "neo-floating-icon-3 hidden sm:block", style: { top: "70%", left: "14%" }, size: 66 },
  { Icon: Film, className: "neo-floating-icon-2 hidden sm:block", style: { top: "18%", right: "9%" }, size: 72 },
  { Icon: Camera, className: "neo-floating-icon-1 hidden md:block", style: { top: "59%", right: "7%" }, size: 74 },
];

const serviceQuestions = [
  {
    question: "What kinds of video can EdiCut edit?",
    answer: "EdiCut offers editing for YouTube videos, podcasts, short-form clips, gaming videos, and YouTube thumbnails. Each service page explains the format, deliverables, preparation, and review process for that type of work.",
  },
  {
    question: "Is EdiCut a video editing service or editing software?",
    answer: "EdiCut is a done-for-you editing service. Share your footage and brief, agree on the package scope with the team, then review the edit in your project workspace.",
  },
  {
    question: "What should I send before editing starts?",
    answer: "Share the source footage or a secure folder link, intended platform and finished length, the message or moments to preserve, and any style references or brand assets. The team can confirm the scope once it understands the recording and deliverables.",
  },
  {
    question: "Are Shorts included with a long-form video edit?",
    answer: "Short-form cutdowns are a separate scope unless they are listed in the package you choose. Include the number of clips, platforms, and any timestamps in your brief so the team can confirm the right deliverables.",
  },
  {
    question: "Does video editing guarantee more views or audience growth?",
    answer: "No. Editing can improve a video's clarity and presentation, but reach and growth depend on the subject, audience, publishing choices, and platform distribution.",
  },
];

export const links: LinksFunction = () => [{ rel: "stylesheet", href: promoVideoStyles }];

export async function loader({ request, context }: LoaderFunctionArgs) {
  const [packages, suppressFirstOrderOffer] = await Promise.all([
    loadServicePackages(context),
    shouldSuppressFirstOrderOffer(request, context),
  ]);
  return { packages, suppressFirstOrderOffer };
}

export default function ServicesPage() {
  const { packages, suppressFirstOrderOffer } = useLoaderData<typeof loader>();
  const origin = getCanonicalSiteOrigin();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${origin}/services#webpage`,
        name: "EdiCut video editing and thumbnail services",
        description: "Explore EdiCut video editing services for YouTube, podcasts, Shorts, gaming, and thumbnails. Compare formats and find the service that fits your next upload.",
        url: `${origin}/services`,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: SERVICE_PAGES.map((service, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: service.title,
            url: `${origin}/services/${service.slug}`,
          })),
        },
        subjectOf: { "@id": `${origin}/#editing-workflow-video` },
      },
      createPromoVideoStructuredData(),
      createFaqStructuredData(serviceQuestions),
      createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Services", path: "/services" },
      ]),
    ],
  };

  return (
    <PageShell className="neo-homepage-shell services-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />
      <div className="neo-home neo-homepage services-home">
        <div className="services-container services-breadcrumb-wrap">
          <nav className="services-breadcrumb" aria-label="Breadcrumb">
            <ol><li><Link to="/">Home</Link></li><li aria-current="page">Services</li></ol>
          </nav>
        </div>

        <section className="services-home-hero relative overflow-hidden border-b neo-line px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:pb-24 lg:pt-20" aria-labelledby="services-title">
          <div className="neo-hero-glow neo-hero-glow--left pointer-events-none absolute -left-20 top-10 h-80 w-80 rounded-full bg-[#cbdbe8]/50 blur-3xl" />
          <div className="neo-hero-glow neo-hero-glow--right pointer-events-none absolute -right-20 top-10 h-80 w-80 rounded-full bg-[#e2c9ce]/40 blur-3xl" />
          <div className="neo-hero-glow neo-hero-glow--top pointer-events-none absolute left-1/2 -top-24 h-72 w-96 -translate-x-1/2 rounded-full bg-white/60 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
            {heroOrnaments.map(({ Icon, className, style, size }) => (
              <div key={className + size} className={`services-hero-ornament absolute ${className}`} style={style}>
                <Icon size={size} strokeWidth={1.55} />
              </div>
            ))}
          </div>

          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <p className="neo-pill inline-flex max-w-full items-center justify-center gap-2 rounded-full px-3 py-2 yt-tag neo-section-label sm:px-4">
              <Clapperboard size={16} aria-hidden="true" />
              <span>Editing services for every creator format</span>
            </p>
            <h1 id="services-title" className="neo-hero-title mt-7 tracking-tight neo-ink">Video editing services for creators</h1>
            <p className="neo-hero-subtitle yt-subtitle neo-muted mx-auto mt-5 max-w-2xl leading-7 sm:mt-6 sm:leading-8">
              Explore editing for YouTube videos, podcasts, short-form clips, gaming, and thumbnails. Each service page explains its format, deliverables, preparation, and review process.
            </p>
            <div className="neo-hero-actions mt-8 flex flex-col items-center justify-center gap-3 sm:mt-9 sm:flex-row sm:gap-3.5">
              <a href="#service-packages" className="neo-button neo-button--primary">Explore editing packages</a>
              <Link to="/portfolio" className="neo-button neo-button--secondary">See the portfolio</Link>
            </div>

            <aside className="neo-card services-hero-note mx-auto mt-10 max-w-3xl rounded-2xl p-5 text-left sm:p-6" aria-label="How to choose an editing service">
              <span className="neo-icon-badge services-hero-note-icon flex h-11 w-11 items-center justify-center rounded-xl" aria-hidden="true"><ClipboardList size={21} /></span>
              <div className="services-hero-note-copy">
                <h2>Need a video editing service?</h2>
                <p>Tell us what you are making, how much material you have, and where it will be published. We can help you choose a scope that fits.</p>
              </div>
              <Link to="/contact" className="services-hero-note-link">Discuss your project <ArrowUpRight size={17} aria-hidden="true" /></Link>
            </aside>
          </div>
        </section>

        <section className="services-video-section border-b neo-line px-5 py-14 sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-video-title">
          <div className="mx-auto max-w-7xl text-center">
            <p className="neo-section-label mx-auto"><Film size={16} aria-hidden="true" /> A look at the editing process</p>
            <h2 id="services-video-title" className="site-section-title mt-3 neo-ink">From your footage to a finished video</h2>
            <p className="services-video-intro mx-auto mt-4 max-w-2xl neo-muted">See how our video editing service brings the story, pacing, and final details together.</p>
            <figure className="neo-card services-video-card mx-auto mt-9 rounded-3xl p-2.5 sm:mt-11 sm:p-4">
              <PackagePromoVideo />
              <figcaption>A 45-second look at how EdiCut turns your footage into a finished video.</figcaption>
            </figure>
          </div>
        </section>

        <section className="services-directory border-b neo-line px-5 py-14 sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-directory-title">
          <div className="mx-auto max-w-7xl text-center">
            <p className="neo-section-label mx-auto"><Film size={16} aria-hidden="true" /> Video editing by content type</p>
            <h2 id="services-directory-title" className="site-section-title mt-3 neo-ink">What kind of video editing can we help with?</h2>
            <p className="services-section-intro mx-auto mt-4 max-w-2xl neo-muted">Choose a format to see what the editing involves, what to prepare, and how to review the finished work.</p>
            <div className="services-directory-grid mt-9 sm:mt-11">
              {SERVICE_PAGES.map((service) => (
                <ServiceDirectoryCard
                  key={service.slug}
                  to={`/services/${service.slug}`}
                  title={service.title}
                  description={service.summary}
                  label={service.format}
                  Icon={getServiceIcon(service.slug)}
                  actionLabel={`Explore ${service.title}`}
                />
              ))}
            </div>
          </div>
        </section>

        <div className="services-container">
          <ServicePackages packages={packages} suppressFirstOrderOffer={suppressFirstOrderOffer} />
        </div>

        <section className="services-overview-section border-b neo-line px-5 py-14 sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-overview-title">
          <div className="mx-auto max-w-7xl text-center">
            <p className="neo-section-label mx-auto"><ClipboardList size={16} aria-hidden="true" /> A clear scope before the first cut</p>
            <h2 id="services-overview-title" className="site-section-title mt-3 neo-ink">What does a video editing service include?</h2>
            <p className="services-section-intro mx-auto mt-4 max-w-3xl neo-muted">An editing service takes your footage and direction, then returns a finished cut aligned with the platform, duration, and deliverables you agree on. EdiCut confirms the brief and package scope before editing begins.</p>
            <div className="services-overview-grid mt-9 sm:mt-11">
              <article className="neo-card services-overview-card rounded-2xl p-5 text-center sm:p-6">
                <span className="neo-icon-badge mx-auto flex h-11 w-11 items-center justify-center rounded-xl" aria-hidden="true"><ClipboardList size={20} /></span>
                <h3>Editing to your brief</h3>
                <p>Share the intended viewer, main message, source footage, and examples of the style you want. The editor uses those details to shape the cut and keep the agreed priorities in view.</p>
              </article>
              <article className="neo-card services-overview-card rounded-2xl p-5 text-center sm:p-6">
                <span className="neo-icon-badge mx-auto flex h-11 w-11 items-center justify-center rounded-xl" aria-hidden="true"><Smartphone size={20} /></span>
                <h3>Formats for different channels</h3>
                <p>Choose a service for YouTube, podcasts, short-form platforms, gaming, or thumbnail design. Additional versions and cutdowns can be scoped with the team before work starts.</p>
              </article>
              <article className="neo-card services-overview-card rounded-2xl p-5 text-center sm:p-6">
                <span className="neo-icon-badge mx-auto flex h-11 w-11 items-center justify-center rounded-xl" aria-hidden="true"><Check size={20} /></span>
                <h3>Time to review the edit</h3>
                <p>Compare footage limits, finished length, revisions, and delivery details on the package page. Review the cut and share feedback within the revision scope listed for your order.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="services-process-section border-b neo-line px-5 py-14 sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-process-title">
          <div className="mx-auto max-w-7xl text-center">
            <p className="neo-section-label mx-auto"><Film size={16} aria-hidden="true" /> From raw footage to final export</p>
            <h2 id="services-process-title" className="site-section-title mt-3 neo-ink">A straightforward video editing process</h2>
            <p className="services-section-intro mx-auto mt-4 max-w-3xl neo-muted">The editing plan depends on the recording and the format you need. These steps keep the expectations clear as your video moves from brief to review.</p>
            <ol className="services-process-grid mt-9 sm:mt-11">
              <li className="neo-card services-process-card rounded-2xl p-5 text-center sm:p-6">
                <span className="services-step-number">01</span>
                <EditingArtwork stage="upload" />
                <h3>Agree on the scope</h3>
                <p>Choose the service and share your footage length, intended platform, target duration, and any must-keep moments. Confirm what the package includes before editing begins.</p>
              </li>
              <li className="neo-card services-process-card rounded-2xl p-5 text-center sm:p-6">
                <span className="services-step-number">02</span>
                <EditingArtwork stage="edit" timelineScene />
                <h3>Shape the edit</h3>
                <p>Your editor works from the agreed direction, supplied assets, and editing notes. Captions, graphics, audio treatment, and alternate versions depend on the selected service scope.</p>
              </li>
              <li className="neo-card services-process-card rounded-2xl p-5 text-center sm:p-6">
                <span className="services-step-number">03</span>
                <EditingArtwork stage="review" />
                <h3>Review and approve</h3>
                <p>Watch the cut, leave clear timestamped feedback in your project workspace, and approve the agreed export after included revisions are complete.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="services-brief-section border-b neo-line px-5 py-14 sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-brief-title">
          <div className="neo-card services-brief-card mx-auto grid max-w-6xl items-center gap-6 rounded-3xl p-6 sm:gap-10 sm:p-9 lg:grid-cols-[0.85fr_1.15fr]">
            <div className="services-brief-intro text-center lg:text-left">
              <p className="neo-section-label mx-auto lg:mx-0"><Check size={16} aria-hidden="true" /> Prepare your handoff</p>
              <h2 id="services-brief-title" className="site-section-title mt-3 neo-ink">What to include in a video editing brief</h2>
              <p className="mt-4 neo-muted">A concise brief helps the editing team understand what you want to publish and where to focus. Include:</p>
            </div>
            <ul className="services-brief-list">
              <li><Check size={18} aria-hidden="true" />The source footage and any separate audio tracks, shared through a secure folder or upload.</li>
              <li><Check size={18} aria-hidden="true" />The topic, intended viewer, platform, aspect ratio, and finished length.</li>
              <li><Check size={18} aria-hidden="true" />Timestamps, required lines or scenes, and anything that should be left out.</li>
              <li><Check size={18} aria-hidden="true" />Brand assets and references for captions, music, graphics, and pacing.</li>
            </ul>
          </div>
        </section>

        <FaqSection
          className="services-faq"
          items={serviceQuestions}
          title="Video editing service FAQs"
          description="Common questions. Compare the service formats, package scope, and preparation details before you send your footage."
        />

        <section className="services-cta-section border-t neo-line px-5 py-14 text-center sm:px-6 sm:py-16 lg:py-20" aria-labelledby="services-closing-title">
          <div className="neo-card mx-auto max-w-5xl rounded-3xl px-6 py-8 sm:px-10 sm:py-11">
            <p className="neo-section-label mx-auto"><Clapperboard size={16} aria-hidden="true" /> Find the right editing plan</p>
            <h2 id="services-closing-title" className="site-section-title mx-auto mt-3 max-w-3xl neo-ink">Do you need one video edit or ongoing video editing?</h2>
            <p className="services-section-intro mx-auto mt-4 max-w-2xl neo-muted">Compare the current editing packages and their footage, length, and revision allowances. For a different brief, talk with the team before choosing.</p>
            <div className="neo-hero-actions mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/pricing" className="neo-button neo-button--primary">Compare packages</Link>
              <Link to="/contact" className="neo-button neo-button--secondary">Discuss your project <ArrowUpRight size={17} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
