import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import type { EditingPackage } from "../../lib/subscriptions";
import { formatPackagePrice } from "../../lib/subscriptions";

type PriceVariant = "card" | "compact" | "summary" | "portfolio";
export type PriceDiscountStage = "regular" | "animating" | "discounted";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function PackagePriceDisplay({
  pack,
  unit,
  variant = "card",
  discountStage = "discounted",
  animateDelayMs = 0,
}: {
  pack: EditingPackage;
  unit: string;
  variant?: PriceVariant;
  discountStage?: PriceDiscountStage;
  animateDelayMs?: number;
}) {
  const hasSale = pack.regularPrice !== undefined
    && pack.saleDiscountPercent !== undefined
    && pack.regularPrice > pack.basePrice;

  const showSaleMarkup = hasSale && discountStage !== "regular";
  const initialAmount = hasSale && discountStage !== "discounted"
    ? pack.regularPrice!
    : pack.basePrice;

  const [displayAmount, setDisplayAmount] = useState(initialAmount);
  const currentRef = useRef<HTMLElement>(null);
  const regularRef = useRef<HTMLModElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);

  useIsomorphicLayoutEffect(() => {
    if (!hasSale || discountStage === "discounted") {
      setDisplayAmount(pack.basePrice);
      return;
    }

    if (discountStage === "regular") {
      setDisplayAmount(pack.regularPrice!);
      return;
    }

    // discountStage === "animating"
    const fromPrice = pack.regularPrice!;
    const toPrice = pack.basePrice;
    const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (prefersReducedMotion) {
      setDisplayAmount(toPrice);
      return;
    }

    setDisplayAmount(fromPrice);

    const currentEl = currentRef.current;
    const regularEl = regularRef.current;
    const badgeEl = badgeRef.current;
    const useIntegerStep = Number.isInteger(fromPrice) && Number.isInteger(toPrice);
    const proxy = { value: fromPrice };
    const delaySec = Math.max(0, animateDelayMs) / 1000;

    if (regularEl) {
      gsap.set(regularEl, { y: -8, autoAlpha: 0 });
    }
    if (badgeEl) {
      gsap.set(badgeEl, { scale: 0.55, autoAlpha: 0 });
    }

    const tl = gsap.timeline({ delay: delaySec });

    tl.to(proxy, {
      value: toPrice,
      duration: 0.68,
      ease: "power2.out",
      onUpdate: () => {
        const rounded = useIntegerStep
          ? Math.round(proxy.value)
          : Math.round(proxy.value * 100) / 100;
        setDisplayAmount(rounded);
      },
      onComplete: () => {
        setDisplayAmount(toPrice);
      },
    }, 0);

    if (currentEl) {
      tl.to(currentEl, {
        scale: 1.1,
        color: "var(--pack-accent, #C90F20)",
        duration: 0.24,
        ease: "power2.out",
      }, 0).to(currentEl, {
        scale: 1,
        color: "var(--neo-ink)",
        duration: 0.42,
        ease: "power2.inOut",
        clearProps: "transform,color",
      }, 0.24);
    }

    if (regularEl) {
      tl.to(regularEl, {
        y: 0,
        autoAlpha: 1,
        duration: 0.36,
        ease: "power2.out",
        clearProps: "transform,opacity,visibility",
      }, 0.08);
    }

    if (badgeEl) {
      tl.to(badgeEl, {
        scale: 1,
        autoAlpha: 1,
        duration: 0.44,
        ease: "back.out(2.2)",
        clearProps: "transform,opacity,visibility",
      }, 0.18);
    }

    return () => {
      tl.kill();
    };
  }, [animateDelayMs, discountStage, hasSale, pack.basePrice, pack.regularPrice]);

  return (
    <div className={`package-price-display package-price-display--${variant}${pack.packageType === "monthly" ? " package-price-display--monthly" : ""}${showSaleMarkup ? " package-price-display--sale" : ""}`}>
      {showSaleMarkup ? <span className="sr-only">Sale price </span> : null}
      <strong ref={currentRef} className="package-price-display__current">{formatPackagePrice(displayAmount)}</strong>
      {showSaleMarkup ? (
        <span className="package-price-display__details">
          <del ref={regularRef} className="package-price-display__regular"><span className="sr-only">Regular price </span>{formatPackagePrice(pack.regularPrice!)}</del>
          <span className="package-price-display__unit">{unit}</span>
        </span>
      ) : (
        <span className="package-price-display__unit">{unit}</span>
      )}
      {showSaleMarkup ? <span ref={badgeRef} className="package-price-display__badge">{pack.saleDiscountPercent}% off</span> : null}
    </div>
  );
}
