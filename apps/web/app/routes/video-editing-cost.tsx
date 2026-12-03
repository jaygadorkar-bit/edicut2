import { useState } from "react";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
import { ArrowRight, Calculator, Check } from "lucide-react";
import { FaqSection } from "../components/site/FaqSection";
import { PageShell } from "../components/site/Marketing.js";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { getDbFromContext } from "../lib/db.server";
import { configuredPublicEditingPackages, getPricingPackages } from "../lib/pricing.server";
import {
  createBreadcrumbStructuredData,
  createFaqStructuredData,
  createRouteMeta,
  isCanonicalIndexableMeta,
} from "../lib/seo";
import { getYoutubeCostGuideDescription, PUBLIC_PAGE_META } from "../lib/public-page-meta";
import { formatPackagePrice, SHORT_FORM_PACKAGE_SLUG } from "../lib/subscriptions";
import "../styles/services.css";

const costFaqs = [
  {
    question: "How much does YouTube video editing cost per video?",
    answer: "Short-form edits (Shorts, Reels, TikTok) typically cost far less than long-form 10–20 minute YouTube videos. On EdiCut, single-video packages have clear upfront pricing with a free custom thumbnail and 48-hour first-cut target.",
  },
  {
    question: "When is a monthly video editing plan cheaper than paying per video?",
    answer: "If you publish 4 or more long-form videos per month—or combine weekly YouTube uploads with short-form clips—a monthly editing-hours package usually lowers your effective per-video cost while reserving dedicated editor capacity.",
  },
  {
    question: "What factors affect the cost of editing a video?",
    answer: "Raw footage length, finished video duration, multi-camera angles, custom motion graphics, captions, turnaround speed, and included thumbnails are the primary cost drivers.",
  },
  {
    question: "Are revisions and thumbnails included in EdiCut prices?",
    answer: "Yes. Every EdiCut video edit includes one custom thumbnail at no extra charge, plus the revision rounds listed on your selected package.",
  },
];

export async function loader({ context }: LoaderFunctionArgs) {
  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const packages = await getPricingPackages(db, context).then(configuredPublicEditingPackages);
  return { packages };
}

export const meta: MetaFunction<typeof loader> = (args) => {
  const packages = args.loaderData?.packages ?? [];
  const shortForm = packages.find((item) => item.slug === SHORT_FORM_PACKAGE_SLUG);
  const startLabel = shortForm ? formatPackagePrice(shortForm.basePrice) : "$40";
  const pageMeta = PUBLIC_PAGE_META["/youtube-video-editing-cost"];
  const routeMeta = createRouteMeta(
    args,
    pageMeta.title,
    getYoutubeCostGuideDescription(startLabel),
  );
  if (!isCanonicalIndexableMeta(routeMeta, "/youtube-video-editing-cost")) return routeMeta;
  return [
    ...routeMeta,
    { "script:ld+json": createFaqStructuredData(costFaqs) },
    {
      "script:ld+json": createBreadcrumbStructuredData([
        { name: "Home", path: "/" },
        { name: "Pricing", path: "/pricing" },
        { name: "Video Editing Cost Guide", path: "/youtube-video-editing-cost" },
      ]),
    },
  ];
};

export default function VideoEditingCostPage() {
  const { packages } = useLoaderData<typeof loader>();
  const [format, setFormat] = useState<"short" | "long">("long");
  const [videosPerMonth, setVideosPerMonth] = useState(4);

  const singlePackages = packages.filter((item) => item.packageType === "single");
  const monthlyPackages = packages.filter((item) => item.packageType === "monthly");
  const shortPkg = singlePackages.find((item) => item.slug === SHORT_FORM_PACKAGE_SLUG) ?? singlePackages[0];
  const longPkg = singlePackages.find((item) => item.slug !== SHORT_FORM_PACKAGE_SLUG) ?? singlePackages[0];
  const activeUnitPkg = format === "short" ? shortPkg : longPkg;
  const perVideoEstimate = activeUnitPkg ? activeUnitPkg.basePrice * videosPerMonth : null;

  const recommendedMonthly = monthlyPackages.length > 0
    ? monthlyPackages[Math.min(monthlyPackages.length - 1, videosPerMonth >= 8 ? 1 : 0)]
    : null;

  return (
    <PageShell className="services-page service-detail-page">
      <div className="services-container">
        <nav className="services-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><Link to="/">Home</Link></li>
            <li><Link to="/pricing">Pricing</Link></li>
            <li aria-current="page">Video Editing Cost Guide</li>
          </ol>
        </nav>

        <section className="services-hero service-detail-hero" aria-labelledby="cost-title">
          <div>
            <p className="neo-section-label mb-4"><Calculator size={15} aria-hidden="true" /> Transparent Pricing Guide</p>
            <h1 id="cost-title">How Much Does YouTube Video Editing Cost?</h1>
            <p className="services-lead">
              Compare real per-video and monthly editing costs for YouTube, Shorts, Reels, and podcasts—and estimate the cleanest plan for your upload schedule.
            </p>
            <div className="services-actions">
              <Link to="/pricing" className="neo-button neo-button--primary">See full pricing <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link to="/compare/edicut-vs-freelancer" className="services-text-link">EdiCut vs. freelancer comparison</Link>
            </div>
          </div>
          <aside className="services-hero-note" aria-label="Cost highlights">
            <dl className="services-overview">
              <div><dt>Short-form starting at</dt><dd>{shortPkg ? `${formatPackagePrice(shortPkg.basePrice)} / video` : "Fixed per-video pricing"}</dd></div>
              <div><dt>Included free</dt><dd>Custom thumbnail + 14-day refund guarantee</dd></div>
            </dl>
          </aside>
        </section>

        <section className="services-section" aria-labelledby="cost-estimator-title">
          <div className="services-section-heading">
            <h2 id="cost-estimator-title" className="site-section-title">Estimate your monthly video editing budget</h2>
            <p>Choose your primary video format and monthly upload frequency to compare single-video vs. monthly plans.</p>
          </div>

          <div className="mt-6 grid gap-6 rounded-2xl border border-white/85 bg-[#f5f8fb] p-6 shadow-sm lg:grid-cols-2">
            <div className="space-y-5">
              <div>
                <p className="text-sm font-bold text-[#17202a]">1. Primary video format</p>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormat("long")}
                    className={`neo-button ${format === "long" ? "neo-button--primary" : "neo-button--secondary"}`}
                    aria-pressed={format === "long"}
                  >
                    Long-form YouTube / Podcast
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat("short")}
                    className={`neo-button ${format === "short" ? "neo-button--primary" : "neo-button--secondary"}`}
                    aria-pressed={format === "short"}
                  >
                    Shorts / Reels / TikTok
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="videos-per-month" className="flex items-center justify-between text-sm font-bold text-[#17202a]">
                  <span>2. Videos per month</span>
                  <span className="rounded-lg bg-white px-2.5 py-1 text-base font-black text-[#c91d37]">{videosPerMonth} videos/mo</span>
                </label>
                <input
                  id="videos-per-month"
                  type="range"
                  min={1}
                  max={16}
                  value={videosPerMonth}
                  onChange={(event) => setVideosPerMonth(Number(event.target.value))}
                  className="mt-3 w-full accent-[#c91d37]"
                />
                <div className="mt-1 flex justify-between text-xs text-[#5b6875]">
                  <span>1 / mo</span>
                  <span>4 / mo (weekly)</span>
                  <span>8 / mo</span>
                  <span>16 / mo</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/70 bg-white p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#5b6875]">Estimated budget</p>
                <p className="mt-2 text-3xl font-black tracking-tight text-[#17202a]">
                  {perVideoEstimate !== null ? `${formatPackagePrice(perVideoEstimate)} / mo` : "Custom quote"}
                </p>
                <p className="mt-1 text-sm text-[#5b6875]">
                  Based on {videosPerMonth} × {activeUnitPkg?.name ?? "single-video package"} ({activeUnitPkg ? formatPackagePrice(activeUnitPkg.basePrice) : "fixed"} each).
                </p>
                {recommendedMonthly && videosPerMonth >= 4 ? (
                  <div className="mt-4 rounded-xl bg-[#eef4f8] p-3.5 text-sm text-[#17202a]">
                    <p className="font-bold">Save with a monthly plan: {recommendedMonthly.name}</p>
                    <p className="mt-1 text-xs text-[#526170]">
                      Reserved monthly editing hours starting at {formatPackagePrice(recommendedMonthly.basePrice)}/mo with a dedicated editor.
                    </p>
                  </div>
                ) : null}
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link to={activeUnitPkg ? `/pricing/${activeUnitPkg.slug}` : "/pricing"} className="neo-button neo-button--primary">
                  View {activeUnitPkg?.name ?? "pricing"} <ArrowRight size={15} aria-hidden="true" />
                </Link>
                {recommendedMonthly ? (
                  <Link to={`/pricing/${recommendedMonthly.slug}`} className="services-text-link">
                    Explore {recommendedMonthly.name}
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <section className="services-section" aria-labelledby="cost-factors-title">
          <div className="services-section-heading">
            <h2 id="cost-factors-title" className="site-section-title">What drives video editing pricing?</h2>
            <p>Four scope details that determine how long an edit takes and which package fits best.</p>
          </div>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              "Raw footage duration and multi-camera syncing",
              "Finished video length and pacing density",
              "Custom graphics, captions, B-roll, and sound design",
              "Upload frequency (single video vs. reserved monthly hours)",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5 rounded-xl border border-white/85 bg-[#f5f8fb] p-4 text-sm font-medium text-[#233342]">
                <Check size={17} className="mt-0.5 shrink-0 text-[#28715b]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <FaqSection
          id="cost-faq"
          title="Video editing cost FAQs"
          description="Straight answers on per-video vs. monthly pricing, thumbnails, and refunds."
          items={costFaqs}
        />
      </div>
    </PageShell>
  );
}
