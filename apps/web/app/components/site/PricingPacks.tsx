import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, ChevronDown, Clapperboard, Film, Play, Scissors, Workflow } from "lucide-react";
import { gsap } from "gsap";
import { formatPackagePrice, formatVideoRange, getCheckoutUrl, getIncludedEditorCount, type EditingPackage, type SingleVideoPackage, type SubscriptionPackage } from "../../lib/subscriptions";
import { FaqSection } from "./FaqSection";
import { EditingArtwork } from "./EditingArtwork";
import { PricingPackageCard } from "./PricingPackageCard";
import { PackagePriceDisplay, type PriceDiscountStage } from "./PackagePriceDisplay";
import { ServiceBenefitsTicker } from "./ServiceBenefitsTicker";
import { FirstOrderOfferPopup } from "./FirstOrderOfferPopup";
import { PRICING_FAQS } from "../../lib/pricing-faq";

type PackageKind = EditingPackage["packageType"];
type PackageDirection = -1 | 1;

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function comparisonRows(packages: EditingPackage[]) {
  const monthly = packages.filter((pack): pack is SubscriptionPackage => pack.packageType === "monthly");
  if (monthly.length) {
    return [
      { label: "Sale price per month", values: monthly.map((pack) => formatPackagePrice(pack.basePrice)) },
      { label: "Regular price per month", values: monthly.map((pack) => formatPackagePrice(pack.regularPrice ?? pack.basePrice)) },
      { label: "Editing hours per month", values: monthly.map((pack) => `${pack.editingHoursPerMonth} hours`) },
      { label: "Editing hours per workday", values: monthly.map((pack) => `${pack.editingHoursPerWorkday} ${pack.editingHoursPerWorkday === 1 ? "hour" : "hours"}`) },
      { label: "Estimated videos per month", values: monthly.map((pack) => `${formatVideoRange(pack.estimatedVideosPerMonth)} videos`) },
      { label: "Included editors", values: monthly.map((pack) => `${getIncludedEditorCount(pack)} dedicated ${getIncludedEditorCount(pack) === 1 ? "editor" : "editors"}`) },
      { label: "Thumbnail", values: monthly.map(() => "Free thumbnail included") },
      { label: "Monthly planning basis", values: monthly.map((pack) => `${pack.workingDaysPerMonth} working days`) },
      { label: "How time is used", values: monthly.map(() => "Editing and revisions use reserved hours") },
      { label: "Unused time", values: monthly.map(() => "Does not roll over") },
      { label: "Stock and B-roll", values: monthly.map((pack) => pack.slug === "creator" ? "Quoted separately" : "Included asset library") },
      { label: "Branded motion", values: monthly.map((pack) => pack.slug === "creator-pro" ? "Light template-based motion" : "Not included") },
    ];
  }

  const single = packages.filter((pack): pack is SingleVideoPackage => pack.packageType === "single");
  return [
    { label: "Sale price per edit", values: single.map((pack) => formatPackagePrice(pack.basePrice)) },
    { label: "Regular price per edit", values: single.map((pack) => formatPackagePrice(pack.regularPrice ?? pack.basePrice)) },
    { label: "Deliverable", values: single.map((pack) => pack.videoFormat) },
    { label: "Finished length", values: single.map((pack) => pack.finishedLength) },
    { label: "Raw footage", values: single.map((pack) => pack.rawFootageLimit) },
    { label: "Revisions", values: single.map((pack) => `${pack.revisionRounds} ${pack.revisionRounds === 1 ? "round" : "rounds"}`) },
    { label: "Included editors", values: single.map((pack) => `${getIncludedEditorCount(pack)} dedicated ${getIncludedEditorCount(pack) === 1 ? "editor" : "editors"}`) },
    { label: "Thumbnail", values: single.map(() => "Free thumbnail included") },
    { label: "First-cut target", values: single.map((pack) => `${pack.firstCutHours} hours`) },
  ];
}

export function HomePricingSection({
  packages,
  suppressFirstOrderOffer,
  id = "pricing",
  className = "pack-pricing pack-pricing--home",
}: {
  packages: EditingPackage[];
  suppressFirstOrderOffer: boolean;
  id?: string;
  className?: string;
}) {
  const [packageKind, setPackageKind] = useState<PackageKind>("single");
  const [discountStage, setDiscountStage] = useState<PriceDiscountStage>("discounted");

  useEffect(() => {
    if (discountStage !== "animating") return;
    const timer = window.setTimeout(() => setDiscountStage("discounted"), 1400);
    return () => window.clearTimeout(timer);
  }, [discountStage]);

  return <div className={className}>
    <PricingPackageOptions
      packages={packages}
      packageKind={packageKind}
      onPackageKindChange={(nextKind) => {
        if (discountStage === "animating") setDiscountStage("discounted");
        setPackageKind(nextKind);
      }}
      discountStage={discountStage}
      id={id}
    />
    <FirstOrderOfferPopup
      pricingAreaId={id}
      suppressed={suppressFirstOrderOffer}
      watchKey={packageKind}
      onOfferPending={() => setDiscountStage((current) => current === "discounted" ? "regular" : current)}
      onOfferClose={() => setDiscountStage("animating")}
    />
  </div>;
}

function PricingPackageOptions({ packages, packageKind, onPackageKindChange, discountStage = "discounted", id = "editing-packs", comparisonHref, showTypeSwitch = true, crossLink }: {
  packages: EditingPackage[];
  packageKind: PackageKind;
  onPackageKindChange: (kind: PackageKind) => void;
  discountStage?: PriceDiscountStage;
  id?: string;
  comparisonHref?: string;
  showTypeSwitch?: boolean;
  crossLink?: { to: string; label: string };
}) {
  const packs = packages.filter((pack) => pack.packageType === packageKind);
  const isMonthly = packageKind === "monthly";
  const titleId = `${id}-title`;
  const [isTransitioning, setIsTransitioning] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const transitionActiveRef = useRef(false);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const incomingTransitionRef = useRef<{ kind: PackageKind; direction: PackageDirection; distance: number } | null>(null);

  useIsomorphicLayoutEffect(() => {
    const incoming = incomingTransitionRef.current;
    if (!incoming || incoming.kind !== packageKind) return;

    const grid = gridRef.current;
    const cards = grid ? Array.from(grid.querySelectorAll<HTMLElement>(":scope > .pack-card")) : [];
    incomingTransitionRef.current = null;

    if (!cards.length) {
      transitionActiveRef.current = false;
      setIsTransitioning(false);
      return;
    }

    tweenRef.current = gsap.fromTo(cards, {
      x: incoming.direction * incoming.distance,
      y: incoming.direction > 0 ? -10 : 10,
      autoAlpha: 0,
      scale: 0.975,
    }, {
      x: 0,
      y: 0,
      autoAlpha: 1,
      scale: 1,
      duration: 0.48,
      stagger: { each: 0.1, from: incoming.direction > 0 ? "end" : "start" },
      ease: "power3.out",
      overwrite: "auto",
      clearProps: "transform,opacity,visibility",
      onComplete: () => {
        tweenRef.current = null;
        transitionActiveRef.current = false;
        setIsTransitioning(false);
      },
    });
  }, [packageKind]);

  useEffect(() => () => {
    tweenRef.current?.kill();
  }, []);

  const handlePackageKindChange = (nextKind: PackageKind) => {
    if (nextKind === packageKind || transitionActiveRef.current) return;

    const grid = gridRef.current;
    const cards = grid ? Array.from(grid.querySelectorAll<HTMLElement>(":scope > .pack-card")) : [];
    const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!grid || !cards.length || prefersReducedMotion) {
      onPackageKindChange(nextKind);
      return;
    }

    transitionActiveRef.current = true;
    setIsTransitioning(true);

    const exitDirection: PackageDirection = nextKind === "monthly" ? -1 : 1;
    const incomingDirection: PackageDirection = exitDirection === -1 ? 1 : -1;
    const distance = Math.min(260, Math.max(110, grid.clientWidth * 0.28));

    tweenRef.current?.kill();
    tweenRef.current = gsap.to(cards, {
      x: exitDirection * distance,
      y: exitDirection < 0 ? 10 : -10,
      autoAlpha: 0,
      scale: 0.975,
      duration: 0.36,
      stagger: { each: 0.08, from: exitDirection < 0 ? "start" : "end" },
      ease: "power2.in",
      overwrite: "auto",
      onComplete: () => {
        incomingTransitionRef.current = { kind: nextKind, direction: incomingDirection, distance };
        onPackageKindChange(nextKind);
      },
    });
  };

  return <section id={id} data-analytics-region="pricing" data-transitioning={isTransitioning ? "true" : undefined} aria-busy={isTransitioning} className="pack-options pack-container" aria-labelledby={titleId}>
    <div className="pack-options-intro">
      <div>
        <h2 id={titleId} className="site-section-title">{isMonthly ? "Monthly YouTube, podcast & Shorts editing plans" : "YouTube & short-form editing pricing"}</h2>
      </div>
      {packs.length > 0 && comparisonHref
        ? <Link to={comparisonHref} className="pack-text-link">Compare every detail <ChevronDown size={16} aria-hidden="true" /></Link>
        : null}
    </div>

    {showTypeSwitch ? <div className="pack-type-switch neo-inset" data-kind={packageKind} role="group" aria-label="Choose a pricing option" aria-busy={isTransitioning}>
      <span className="pack-type-indicator" aria-hidden="true" />
      <button type="button" aria-pressed={!isMonthly} aria-disabled={isTransitioning} onClick={() => handlePackageKindChange("single")}>Single video</button>
      <button type="button" aria-pressed={isMonthly} aria-disabled={isTransitioning} onClick={() => handlePackageKindChange("monthly")}>Monthly packages</button>
    </div> : null}
    {crossLink ? <p className="pack-catalog-link"><Link to={crossLink.to} className="pack-text-link">{crossLink.label} <ArrowRight size={16} aria-hidden="true" /></Link></p> : null}

    {packs.length ? <>
      <div ref={gridRef} aria-busy={isTransitioning} inert={isTransitioning} className={`pack-grid pack-grid--${packs.length}`}>
        {packs.map((pack, index) => <PricingPackageCard key={pack.slug} pack={pack} index={index} discountStage={discountStage} />)}
      </div>
      <article className="pack-custom pack-card neo-card" aria-labelledby={`${id}-custom-title`}>
        <div className="pack-custom-copy">
          <h3 id={`${id}-custom-title`}>Have a larger project?</h3>
          <p>Build a brief around your formats, editing needs, and schedule. We’ll confirm the scope and price before production starts.</p>
        </div>
        <div className="pack-custom-action"><Link to="/custom-quote" className="neo-button pack-button">Request a custom quote <ArrowRight size={17} aria-hidden="true" /></Link></div>
      </article>
    </> : <div className="pack-empty neo-surface"><p>We’re updating these editing packages. Tell us what you need and we’ll help you find the right scope.</p><Link to="/contact" className="neo-button pack-button">Discuss my editing needs <ArrowRight size={17} aria-hidden="true" /></Link></div>}
  </section>;
}

function PricingWorkflow({ monthlyLanding, film }: { monthlyLanding: boolean; film?: ReactNode }) {
  return (
    <section className="pack-workflow pack-container" aria-labelledby="workflow-title">
      <header className="pack-workflow-heading">
        <p className="neo-section-label"><Workflow size={16} aria-hidden="true" />From brief to publish</p>
        <h2 id="workflow-title" className="site-section-title">How does the video editing process work?</h2>
        {monthlyLanding ? <p>One clear process, whether you need a single edit or a month of support.</p> : null}
      </header>
      {monthlyLanding ? <ol className="pack-workflow-steps">
        <li className="neo-card"><div className="pack-step-art"><EditingArtwork stage="upload" /></div><div className="pack-step-copy"><span className="pack-step-number">01 / THE BRIEF</span><h3>Share your footage</h3><p>Once scope and payment are confirmed, send your footage links, references, brand assets, and brief.</p></div></li>
        <li className="neo-card"><div className="pack-step-art"><EditingArtwork stage="edit" /></div><div className="pack-step-copy"><span className="pack-step-number">02 / THE EDIT</span><h3>We make the cut</h3><p>Your editor shapes the story within your single-video scope or reserved monthly editing hours.</p></div></li>
        <li className="neo-card"><div className="pack-step-art"><EditingArtwork stage="review" /></div><div className="pack-step-copy"><span className="pack-step-number">03 / YOUR NEXT UPLOAD</span><h3>Review, then publish</h3><p>Share feedback within your included revision rounds or monthly hours, then receive your finished edit.</p></div></li>
      </ol> : film}
    </section>
  );
}

export function PricingPacks({ packages, initialKind = "single", suppressFirstOrderOffer, monthlyLanding = false, workflowFilm }: {
  packages: EditingPackage[];
  initialKind?: PackageKind;
  suppressFirstOrderOffer: boolean;
  monthlyLanding?: boolean;
  workflowFilm?: ReactNode;
}) {
  const [packageKind, setPackageKind] = useState<PackageKind>(initialKind);
  const [discountStage, setDiscountStage] = useState<PriceDiscountStage>("discounted");
  const packs = packages.filter((pack) => pack.packageType === packageKind);
  const isMonthly = packageKind === "monthly";

  useEffect(() => {
    if (discountStage !== "animating") return;
    const timer = window.setTimeout(() => setDiscountStage("discounted"), 1400);
    return () => window.clearTimeout(timer);
  }, [discountStage]);

  return (
    <div className={monthlyLanding ? "pack-pricing" : "pack-pricing pack-pricing--main"}>
      <section className="pack-hero" aria-labelledby="pricing-title">
        <div className="pack-hero-objects" aria-hidden="true">
          <Clapperboard className="pack-hero-object pack-hero-object--clapper" strokeWidth={1.5} />
          <Scissors className="pack-hero-object pack-hero-object--scissors" strokeWidth={1.5} />
          <Play className="pack-hero-object pack-hero-object--play" strokeWidth={1.5} />
          <Film className="pack-hero-object pack-hero-object--film" strokeWidth={1.5} />
        </div>
        <div className="pack-container pack-hero-content">
          <p className="pack-hero-label neo-section-label"><Scissors size={17} aria-hidden="true" /> Your footage. Our editing team.</p>
          <h1 id="pricing-title">{monthlyLanding ? "Monthly video editing packages" : "How much does video editing cost?"}</h1>
          <p className="pack-hero-copy">{monthlyLanding
            ? "Reserve editing capacity for YouTube, podcast, and short-form videos with clear monthly hours, estimated video volume, and package pricing."
            : <>Choose one video at a time, or reserve editing hours for the month.<br className="pack-desktop-break" /> Clear scope and pricing before the first cut.</>}</p>
          {monthlyLanding && <div className="pack-hero-actions">
            <a href="#editing-packs" className="neo-button pack-button">Editing packages <ArrowRight size={18} aria-hidden="true" /></a>
            <Link to="/portfolio" className="neo-button pack-button">See the work <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>}
        </div>
        <ServiceBenefitsTicker />
      </section>

      <PricingPackageOptions
        packages={packages}
        packageKind={packageKind}
        onPackageKindChange={(nextKind) => {
          if (discountStage === "animating") setDiscountStage("discounted");
          setPackageKind(nextKind);
        }}
        discountStage={discountStage}
        showTypeSwitch={!monthlyLanding}
        crossLink={monthlyLanding ? { to: "/pricing", label: "Compare single-video editing prices" } : undefined}
      />
      <FirstOrderOfferPopup
        pricingAreaId="editing-packs"
        suppressed={suppressFirstOrderOffer}
        watchKey={packageKind}
        onOfferPending={() => setDiscountStage((current) => current === "discounted" ? "regular" : current)}
        onOfferClose={() => setDiscountStage("animating")}
      />

      {monthlyLanding && <PricingWorkflow monthlyLanding />}

      {packs.length > 0 && <section id="pack-comparison" className="pack-comparison pack-container" aria-labelledby="comparison-title">
        <div className="pack-section-heading pack-comparison-heading">
          <div>
            <h2 id="comparison-title" className="site-section-title">{isMonthly ? "Compare monthly YouTube and short-form editing plans" : "Compare YouTube long-form and short-form editing prices"}</h2>
            <p>Pick the option that fits the work you have ready.</p>
          </div>
          {!monthlyLanding ? (
            <div className="pack-type-switch pack-type-switch--comparison neo-inset" data-kind={packageKind} role="group" aria-label="Choose a pricing comparison option">
              <span className="pack-type-indicator" aria-hidden="true" />
              <button
                type="button"
                aria-pressed={!isMonthly}
                onClick={() => {
                  if (discountStage === "animating") setDiscountStage("discounted");
                  setPackageKind("single");
                }}
              >
                Single video
              </button>
              <button
                type="button"
                aria-pressed={isMonthly}
                onClick={() => {
                  if (discountStage === "animating") setDiscountStage("discounted");
                  setPackageKind("monthly");
                }}
              >
                Monthly packages
              </button>
            </div>
          ) : null}
        </div>
        <p className="pack-table-hint">Scroll to compare all packages on smaller screens.</p>
        <div className="pack-table-scroll neo-surface" role="region" aria-label={`${isMonthly ? "Monthly packages" : "Single-video"} package comparison`} tabIndex={0}>
          <table><caption className="sr-only">{isMonthly ? "Monthly editing hours and prices" : "Single-video scope, turnaround, and prices"}</caption><thead><tr><th scope="col">Package details</th>{packs.map((pack) => <th key={pack.slug} scope="col"><span>{pack.name}</span><PackagePriceDisplay pack={pack} unit={isMonthly ? "/ month" : "/ video"} variant="compact" discountStage={discountStage} /></th>)}</tr></thead>
            <tbody>{comparisonRows(packs).map((row) => <tr key={row.label}><th scope="row">{row.label}</th>{row.values.map((value, index) => <td key={packs[index]?.slug}>{value}</td>)}</tr>)}</tbody>
            <tfoot><tr><th scope="row">Choose a package</th>{packs.map((pack) => <td key={pack.slug}><Link to={getCheckoutUrl(pack)} className="pack-text-link">Choose {pack.name}<ArrowRight size={15} aria-hidden="true" /></Link></td>)}</tr></tfoot>
          </table>
        </div>
      </section>}

      {!monthlyLanding && <PricingWorkflow monthlyLanding={false} film={workflowFilm} />}

      <FaqSection items={PRICING_FAQS} title={<>What’s included in a video editing package?</>} description="Straight answers on editing scope, monthly hours, and what happens next." />

      <section className="pack-final pack-container neo-surface" aria-labelledby="final-title">
        <div className="pack-final-copy">
          <p className="neo-section-label"><Clapperboard size={16} aria-hidden="true" />Make room to create</p>
          <h2 id="final-title" className="site-section-title">Ready to hire a video editor?</h2>
          <p>One finished video or a steady editing partner. Choose the support that fits your channel.</p>
          <div className="pack-final-actions"><a href="#editing-packs" className="neo-button pack-button">Find my package <ArrowRight size={17} aria-hidden="true" /></a><Link to="/contact" className="pack-text-link">Let’s talk first <ArrowRight size={16} aria-hidden="true" /></Link></div>
          <p className="pack-final-note"><Check size={15} aria-hidden="true" />Clear scope before editing starts.</p>
        </div>
        <div className="pack-final-art"><EditingArtwork stage="review" /></div>
      </section>
    </div>
  );
}
