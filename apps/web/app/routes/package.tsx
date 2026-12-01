import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Link, redirect, useLoaderData, useSearchParams } from "react-router";
import { useState } from "react";
import { ArrowRight, BadgeCheck, CalendarDays, Captions, Clapperboard, ClipboardList, Clock3, FileVideo, Film, History, Image, Layers3, Library, MessageSquareText, Scissors, SlidersHorizontal, UserRoundCheck, UsersRound, WandSparkles } from "lucide-react";
import { ContactSection, PageShell, PortfolioSection } from "../components/site/Marketing.js";
import { PackagePromoVideo } from "../components/site/PackagePromoVideo";
import { PackageChoiceLink } from "../components/site/PackageChoiceLink";
import { PackagePriceDisplay } from "../components/site/PackagePriceDisplay";
import { PackageAddOns } from "../components/site/PackageAddOns";
import { PackageCarousel } from "../components/site/PackageCarousel";
import { FaqSection } from "../components/site/FaqSection";
import { packageAddOnTotal, selectedPackageAddOns, type PackageAddOnId } from "../lib/package-addons";
import packageStyles from "../styles/package.css?url";
import promoVideoStyles from "../styles/promo-video.css?url";
import addOnStyles from "../styles/package-addons.css?url";
import priceStyles from "../styles/package-prices.css?url";
import { getDbFromContext } from "../lib/db.server";
import { getPortfolioSections, publicPortfolioSections } from "../lib/portfolio.server";
import { getPricingPackages, configuredEditingPackage, configuredPublicEditingPackages, publicPricingPackages } from "../lib/pricing.server";
import { getSupabaseClient } from "../integrations/supabase/client.server";
import { optimizeCloudinaryUrl } from "../lib/cloudinary";
import { createRouteMeta, serializeJsonLd } from "../lib/seo";
import { createPackageStructuredData, getPackageSeoDescription, getPackageSeoTitle } from "../lib/package-seo";
import { getLegacyPricingRedirectPath } from "../lib/pricing-slugs";
import { formatPackagePrice, formatVideoRange, getCheckoutUrl, getHiddenCheckoutPackage, getIncludedEditorCount, PAYMENT_TEST_PACKAGE_SLUG, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "../lib/subscriptions";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: packageStyles }, { rel: "stylesheet", href: promoVideoStyles }, { rel: "stylesheet", href: addOnStyles }, { rel: "stylesheet", href: priceStyles }];

export const meta: MetaFunction<typeof loader> = (args) => createRouteMeta(
  args,
  args.loaderData?.editingPackage
    ? getPackageSeoTitle(args.loaderData.editingPackage)
    : "Video Editing Package | EdiCut",
  args.loaderData?.editingPackage ? getPackageSeoDescription(args.loaderData.editingPackage) : "Explore EdiCut single-video editing and monthly editing-hours packages.",
);

export async function loader({ params, context }: LoaderFunctionArgs) {
  const legacyPath = params.slug ? getLegacyPricingRedirectPath(params.slug) : null;
  if (legacyPath) throw redirect(legacyPath, { status: 301 });

  const db = getSupabaseClient(context) ? null : getDbFromContext(context);
  const allPackages = await getPricingPackages(db, context);
  const hiddenPackage = params.slug ? getHiddenCheckoutPackage(params.slug) : undefined;
  const packages = publicPricingPackages(allPackages);
  const matchedRecord = packages.find((item) => item.slug === params.slug);
  const editingPackage = hiddenPackage ?? (matchedRecord ? configuredEditingPackage(matchedRecord.slug, packages) : null);
  const packageRecord = hiddenPackage ? { galleryImages: [] as string[] } : matchedRecord;
  if (!packageRecord || !editingPackage) throw new Response("Package not found", { status: 404 });

  const alternatives = configuredPublicEditingPackages(allPackages).filter((item) => item.slug !== editingPackage.slug);
  const portfolioSections = publicPortfolioSections(await getPortfolioSections(db, context));
  return { packageRecord, editingPackage, alternatives, portfolioSections };
}

export default function PackagePage() {
  const { packageRecord, editingPackage, alternatives, portfolioSections } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const rawAffiliateCode = searchParams.get("ref")?.trim().toUpperCase() ?? "";
  const affiliateCode = /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(rawAffiliateCode) ? rawAffiliateCode : "";
  const addOns = selectedPackageAddOns(searchParams.getAll("addon"), editingPackage.packageType, editingPackage.slug).map(item => item.id);
  const isMonthly = editingPackage.packageType === "monthly";
  const isShortForm = editingPackage.slug === SHORT_FORM_PACKAGE_SLUG;
  const editorCount = getIncludedEditorCount(editingPackage);
  const facts = isMonthly ? [
    [Clock3, "Editing hours per month", `${editingPackage.editingHoursPerMonth} hours`],
    [Film, "Estimated videos per month", `${formatVideoRange(editingPackage.estimatedVideosPerMonth)} videos`],
    [Clock3, "Editing hours per workday", `${editingPackage.editingHoursPerWorkday} ${editingPackage.editingHoursPerWorkday === 1 ? "hour" : "hours"}`],
    [UsersRound, "Included editors", `${editorCount} dedicated ${editorCount === 1 ? "editor" : "editors"}`],
    [CalendarDays, "Monthly planning basis", `${editingPackage.workingDaysPerMonth} working days`],
    [History, "Unused time", "Does not roll over"],
  ] as const : [
    [Film, "Deliverable", editingPackage.videoFormat],
    [Clock3, "Finished length", editingPackage.finishedLength],
    [FileVideo, "Raw footage limit", editingPackage.rawFootageLimit],
    [Scissors, "Included revisions", `${editingPackage.revisionRounds} ${editingPackage.revisionRounds === 1 ? "round" : "rounds"}`],
    [UsersRound, "Included editors", `${editorCount} dedicated ${editorCount === 1 ? "editor" : "editors"}`],
  ] as const;
  const isHiddenTestPackage = editingPackage.slug === PAYMENT_TEST_PACKAGE_SLUG;
  const structuredData = isHiddenTestPackage ? null : serializeJsonLd(createPackageStructuredData(editingPackage));

  return (
    <PageShell className="package-page">
      {structuredData ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} /> : null}
      <section className="package-hero border-b neo-line" aria-labelledby="package-title">
        <div className="package-container package-hero-layout">
          <Link to="/pricing" className="package-back">All packages <ArrowRight size={14} aria-hidden="true" /></Link>
          <div className="package-hero-grid">
            <div className="package-visual">
              <PackagePromoVideo />
            </div>
            <aside className="package-selection">
              <PackageCheckoutCard key={`${editingPackage.slug}:${addOns.join(",")}`} editingPackage={editingPackage} affiliateCode={affiliateCode} initialAddOns={addOns} />
              <Link to="/pricing" className="package-compare">Compare available packages <ArrowRight size={16} aria-hidden="true" /></Link>
            </aside>
          </div>
        </div>
        <div className="package-container package-scope">
          <div className="package-scope-heading"><h2><ClipboardList size={17} aria-hidden="true" />Your package at a glance</h2>{!isMonthly && editingPackage.firstCutHours > 0 ? <p><Clock3 size={16} aria-hidden="true" />First-cut target: <strong>{editingPackage.firstCutHours} hours</strong></p> : null}</div>
          <dl className="package-facts">{facts.map(([Icon, label, value]) => <div key={label} className="neo-inset"><dt><Icon size={16} aria-hidden="true" />{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      </section>

      {packageRecord.galleryImages.length ? <section className="border-b neo-line px-5 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <p className="yt-tag neo-section-label"><Image size={16} aria-hidden="true" />Visual showcase</p>
          <h2 className="site-section-title mt-3 neo-ink">Editing style previews</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {packageRecord.galleryImages.map((imageUrl, index) => <div key={imageUrl} className={`neo-card overflow-hidden rounded-2xl p-2 ${index === 0 ? "md:col-span-2 md:row-span-2" : ""}`}>
              <img src={optimizeCloudinaryUrl(imageUrl)} alt={`${editingPackage.name} preview ${index + 1}`} loading="lazy" decoding="async" className="aspect-video w-full rounded-xl object-cover" />
            </div>)}
          </div>
        </div>
      </section> : null}

      <section className="border-b neo-line px-5 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="package-included-heading">
            <p className="yt-tag neo-section-label"><BadgeCheck size={16} aria-hidden="true" />Included in your package</p>
            <h2 className="site-section-title mt-3 neo-ink">Clear scope, before the first cut.</h2>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editingPackage.deliverables.map((item) => {
              const Icon = packageFeatureIcon(item);
              return <div key={item} className="neo-inset flex min-w-0 items-start gap-3 rounded-xl p-4">
                <span className="neo-icon-badge flex h-6 w-6 shrink-0 items-center justify-center rounded-full"><Icon size={15} aria-hidden="true" /></span>
                <span className="text-sm font-bold neo-ink">{item}</span>
              </div>;
            })}
          </div>
        </div>
      </section>

      {isShortForm ? <>
        <section className="border-b neo-line px-5 py-16 sm:px-6" aria-labelledby="short-form-scope-title">
          <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)] lg:items-center">
            <div>
              <p className="yt-tag neo-section-label"><Clapperboard size={16} aria-hidden="true" />Short-form video editing</p>
              <h2 id="short-form-scope-title" className="site-section-title mt-3 neo-ink">One focused short, ready for a vertical feed.</h2>
              <p className="mt-4 max-w-2xl text-base leading-7 neo-muted">This {formatPackagePrice(editingPackage.basePrice)} package covers one vertical edit up to 60 seconds, made from up to 15 minutes of footage you provide. Share the exact clip or timestamps, the platform, and the point you want viewers to remember. Moment selection from a longer recording, additional versions, and work beyond this scope need a separate quote.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/services/short-form-video-editing" className="package-compare">How our short-form editing works <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link to="/portfolio" className="package-compare">Browse editing examples <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
            <ol className="grid gap-3">
              {([
                ["01", "Share the moment", "Send the footage link, timestamps or exact clip, intended platform, and any caption or brand references."],
                ["02", "We shape the short", "Your editor makes a vertical 9:16 cut with burned-in captions and basic color and audio finishing."],
                ["03", "Review and approve", `A first-cut target of 48 hours applies after the brief and files are ready. At least ${editingPackage.revisionRounds} revision rounds are included.`],
              ] as const).map(([number, title, description]) => <li key={number} className="neo-inset rounded-2xl p-5">
                <p className="text-xs font-black tracking-widest text-primary">{number} / SHORT-FORM EDIT</p>
                <h3 className="mt-2 text-lg font-black neo-ink">{title}</h3>
                <p className="mt-2 text-sm leading-6 neo-muted">{description}</p>
              </li>)}
            </ol>
          </div>
        </section>
        <FaqSection
          title={<>What’s included in short-form video editing?</>}
          description={`Know what one ${formatPackagePrice(editingPackage.basePrice)} short includes before you place an order.`}
          items={[
            { question: "How many short videos are included?", answer: "One edited vertical video up to 60 seconds. Place another order for another short; alternate aspect ratios, multiple versions, or several clips from one source need a separate scope." },
            { question: "What footage should I send?", answer: "Share the video files or a secure folder link, up to 15 minutes of source footage, and the exact clip or timestamps to edit. Selecting highlights from an extended recording is not included in this package." },
            { question: `What does the ${formatPackagePrice(editingPackage.basePrice)} edit include?`, answer: `One 9:16 vertical export, burned-in captions, basic color and audio finishing, at least ${editingPackage.revisionRounds} revision rounds, and a first-cut target of 48 hours once your brief and files are ready.` },
            { question: "Will the edit go viral or guarantee more views?", answer: "No. Editing can make a clip easier to follow and publish, but reach depends on the content, audience, publishing choices, and platform distribution." },
          ]}
        />
      </> : null}

      <PortfolioSection sections={portfolioSections} />

      {alternatives.length ? <section className="border-b neo-line px-5 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="text-center"><p className="yt-tag neo-section-label"><Layers3 size={16} aria-hidden="true" />Other options</p><h2 className="site-section-title mt-3 neo-ink">Compare the other packages</h2></div>
          <PackageCarousel>
            {alternatives.map((item) => <Link key={item.slug} to={`/pricing/${item.slug}${affiliateCode ? `?ref=${encodeURIComponent(affiliateCode)}` : ""}`} className="neo-card flex min-w-0 flex-col justify-between rounded-2xl p-6 transition hover:border-primary/40">
              <div><span className="neo-pill rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider neo-muted">{item.packageType === "monthly" ? "Monthly package" : "Single video"}</span><p className="mt-4 text-xl font-black neo-ink">{item.name}</p><p className="mt-2 text-sm font-medium leading-relaxed neo-muted">{item.description}</p></div>
              <div className="mt-6 flex items-baseline gap-1 border-t neo-line pt-4"><PackagePriceDisplay pack={item} unit={item.packageType === "monthly" ? "/ month" : "/ video"} variant="compact" /><ArrowRight className="ml-auto" size={17} aria-hidden="true" /></div>
            </Link>)}
          </PackageCarousel>
        </div>
      </section> : null}
      <ContactSection compact />
    </PageShell>
  );
}

function PackageCheckoutCard({ editingPackage, affiliateCode, initialAddOns }: { editingPackage: EditingPackage; affiliateCode: string; initialAddOns: PackageAddOnId[] }) {
  const [addOns, setAddOns] = useState(initialAddOns);
  const extras = packageAddOnTotal(selectedPackageAddOns(addOns, editingPackage.packageType, editingPackage.slug)) / 100;
  const checkoutHref = getCheckoutUrl(editingPackage, { affiliateCode, addOns });
  const isMonthly = editingPackage.packageType === "monthly";
  return <section className="package-checkout neo-surface" aria-labelledby="package-title">
    <h1 id="package-title">{editingPackage.slug === SHORT_FORM_PACKAGE_SLUG ? "Short-form Video Editing" : `${editingPackage.name} ${editingPackage.packageType === "monthly" ? "Monthly Video Editing" : "Editing"}`}</h1>
    <div className="package-base-price neo-inset">
      <p className="text-sm font-black neo-ink">{isMonthly ? "Monthly package price" : "One-time video price"}</p>
      <PackagePriceDisplay pack={editingPackage} unit={isMonthly ? "/month" : "one time"} variant="summary" />
    </div>
    <ul className="mt-5 grid gap-3 text-xs font-bold neo-ink">
      {editingPackage.features.slice(0, 2).map((feature) => {
        const Icon = packageFeatureIcon(feature);
        return <li key={feature} className="flex gap-2"><Icon size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{feature}</li>;
      })}
      {isMonthly ? <li className="flex gap-2"><Clock3 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{editingPackage.editingHoursPerMonth} hours per month · {editingPackage.editingHoursPerWorkday} {editingPackage.editingHoursPerWorkday === 1 ? "hour" : "hours"} per workday</li>
        : <li className="flex gap-2"><FileVideo size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{editingPackage.slug === PAYMENT_TEST_PACKAGE_SLUG ? `${editingPackage.videoFormat} · ${editingPackage.rawFootageLimit}` : `${editingPackage.finishedLength} finished · ${editingPackage.rawFootageLimit} raw footage`}</li>}
    </ul>
    <PackageAddOns editingPackage={editingPackage} selected={addOns} onChange={setAddOns} />
    <div className="package-selection-total" aria-live="polite" aria-atomic="true"><span>{isMonthly ? "Monthly total" : "Your total"}</span><strong>{formatPackagePrice(editingPackage.basePrice + extras)}</strong></div>
    <PackageChoiceLink to={checkoutHref} label={isMonthly ? "Choose monthly package" : "Choose this video edit"} className="package-checkout-button" />
  </section>;
}

function packageFeatureIcon(feature: string) {
  const text = feature.toLowerCase();
  if (text.includes("project manager")) return UserRoundCheck;
  if (text.includes("two") && text.includes("editors")) return UsersRound;
  if (text.includes("editor")) return Scissors;
  if (text.includes("revision")) return MessageSquareText;
  if (text.includes("workday") || text.includes("working days")) return CalendarDays;
  if (text.includes("hours")) return Clock3;
  if (text.includes("caption")) return Captions;
  if (text.includes("color") || text.includes("audio")) return SlidersHorizontal;
  if (text.includes("stock") || text.includes("b-roll")) return Library;
  if (text.includes("motion")) return WandSparkles;
  if (text.includes("narrative") || text.includes("pacing")) return Clapperboard;
  if (text.includes("video")) return Film;
  return FileVideo;
}
