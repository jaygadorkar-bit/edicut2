import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { X } from "lucide-react";
import {
  FIRST_ORDER_OFFER_COOLDOWN_MS,
  FIRST_ORDER_OFFER_LAST_SHOWN_KEY,
  isFirstOrderOfferCoolingDown,
} from "../../lib/first-order-offer.client";
import "../../styles/first-order-offer.css";

// Keep a per-document fallback for browsers where persistent storage is unavailable.
let lastOpenedFirstOrderOfferThisPageLoad: number | null = null;

function isOfferCoolingDownNow(preview: boolean) {
  if (preview) return false;
  const now = Date.now();
  if (
    lastOpenedFirstOrderOfferThisPageLoad !== null &&
    now - lastOpenedFirstOrderOfferThisPageLoad < FIRST_ORDER_OFFER_COOLDOWN_MS
  ) {
    return true;
  }
  try {
    return isFirstOrderOfferCoolingDown(window.localStorage.getItem(FIRST_ORDER_OFFER_LAST_SHOWN_KEY), now);
  } catch {
    return false;
  }
}

function isElementVisuallyOpaque(element: HTMLElement | null) {
  if (!element) return true;
  const style = window.getComputedStyle(element);
  return style.visibility !== "hidden" && style.display !== "none" && Number.parseFloat(style.opacity || "1") >= 0.98;
}

function isCardFullyVisibleInViewport(card: HTMLElement) {
  const header = document.querySelector<HTMLElement>(".neo-site-header");
  const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const rect = card.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;

  const viewportHeight = window.innerHeight;
  const availableHeight = Math.max(1, viewportHeight - headerBottom);

  // If the card fits below the sticky header, require the whole card to be visible.
  if (rect.height <= availableHeight) {
    return rect.top >= headerBottom - 4 && rect.bottom <= viewportHeight + 4;
  }

  // On very short viewports where the card is taller than the screen, require it to fill the viewport.
  const visibleTop = Math.max(rect.top, headerBottom);
  const visibleBottom = Math.min(rect.bottom, viewportHeight);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);
  return visibleHeight >= availableHeight * 0.9;
}

type FirstOrderOfferPopupProps = {
  pricingAreaId: string;
  suppressed: boolean;
  watchKey?: string;
  onOfferPending?: () => void;
  onOfferClose?: () => void;
};

export function FirstOrderOfferPopup({
  pricingAreaId,
  suppressed,
  watchKey,
  onOfferPending,
  onOfferClose,
}: FirstOrderOfferPopupProps) {
  const { search } = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onOfferPendingRef = useRef(onOfferPending);
  const onOfferCloseRef = useRef(onOfferClose);
  const hasOpenedRef = useRef(false);
  const campaignPreview = import.meta.env.DEV ? new URLSearchParams(search).get("campaignPreview") : null;
  const preview = campaignPreview === "1" || campaignPreview === "scroll";
  const openImmediately = campaignPreview === "1";

  onOfferPendingRef.current = onOfferPending;
  onOfferCloseRef.current = onOfferClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || (suppressed && !preview)) return;
    if (hasOpenedRef.current || isOfferCoolingDownNow(preview)) return;

    onOfferPendingRef.current?.();

    const openOffer = () => {
      if (dialog.open || hasOpenedRef.current || isOfferCoolingDownNow(preview)) return;

      const now = Date.now();
      hasOpenedRef.current = true;
      dialog.showModal();
      lastOpenedFirstOrderOfferThisPageLoad = now;
      if (!preview) {
        try {
          window.localStorage.setItem(FIRST_ORDER_OFFER_LAST_SHOWN_KEY, String(now));
        } catch {
          // The document-level guard still prevents repeat displays for this page load.
        }
      }
      closeButtonRef.current?.focus({ preventScroll: true });
    };

    if (openImmediately) {
      openOffer();
      return;
    }

    const pricingArea = document.getElementById(pricingAreaId);
    if (!pricingArea) return;

    // Wait until the first pricing card is fully visible in the viewport AND
    // visually settled (after stagger/tab transitions) before opening the offer.
    const getFirstCard = () => pricingArea.querySelector<HTMLElement>(".pack-grid > .pack-card");

    let isIntersecting = false;
    let frameId = 0;
    let settleTimer = 0;

    const cancelPending = () => {
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
      if (settleTimer !== 0) {
        window.clearTimeout(settleTimer);
        settleTimer = 0;
      }
    };

    const evaluateVisibility = () => {
      frameId = 0;
      if (hasOpenedRef.current || dialog.open) {
        cancelPending();
        return;
      }

      const firstCard = getFirstCard();
      if (!firstCard) {
        cancelPending();
        return;
      }

      const packGrid = firstCard.closest<HTMLElement>(".pack-grid");
      const fullyInView = isCardFullyVisibleInViewport(firstCard);

      if (!fullyInView) {
        if (settleTimer !== 0) {
          window.clearTimeout(settleTimer);
          settleTimer = 0;
        }
        return;
      }

      const visuallyReady = isElementVisuallyOpaque(packGrid) && isElementVisuallyOpaque(firstCard);
      if (!visuallyReady) {
        if (isIntersecting && frameId === 0) {
          frameId = window.requestAnimationFrame(evaluateVisibility);
        }
        return;
      }

      if (settleTimer === 0) {
        settleTimer = window.setTimeout(() => {
          settleTimer = 0;
          const liveCard = getFirstCard();
          if (!liveCard) return;
          const liveGrid = liveCard.closest<HTMLElement>(".pack-grid");
          if (
            isCardFullyVisibleInViewport(liveCard) &&
            isElementVisuallyOpaque(liveGrid) &&
            isElementVisuallyOpaque(liveCard)
          ) {
            openOffer();
          }
        }, 220);
      }
    };

    const scheduleCheck = () => {
      if (frameId === 0) {
        frameId = window.requestAnimationFrame(evaluateVisibility);
      }
    };

    const onScrollOrResize = () => {
      if (!isIntersecting && typeof IntersectionObserver !== "undefined") return;
      scheduleCheck();
    };

    const firstCard = getFirstCard();
    if (!firstCard) return;

    if (typeof IntersectionObserver === "undefined") {
      isIntersecting = true;
      scheduleCheck();
      window.addEventListener("scroll", onScrollOrResize, { passive: true });
      window.addEventListener("resize", onScrollOrResize, { passive: true });
      return () => {
        cancelPending();
        window.removeEventListener("scroll", onScrollOrResize);
        window.removeEventListener("resize", onScrollOrResize);
      };
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        isIntersecting = entry.isIntersecting;
        if (isIntersecting) {
          scheduleCheck();
        } else {
          cancelPending();
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 0.9, 0.98, 1] },
    );

    observer.observe(firstCard);
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    return () => {
      cancelPending();
      observer.disconnect();
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [openImmediately, pricingAreaId, preview, suppressed, watchKey]);

  if (suppressed && !preview) return null;

  function closeOffer() {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="first-order-offer"
      aria-labelledby="first-order-offer-title"
      onClose={() => onOfferCloseRef.current?.()}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeOffer();
      }}
    >
      <section className="first-order-offer__surface">
        <span className="first-order-offer__watermark first-order-offer__watermark--brand" aria-hidden="true">EDICUT</span>
        <span className="first-order-offer__watermark first-order-offer__watermark--service" aria-hidden="true">VIDEO EDITING</span>
        <button
          ref={closeButtonRef}
          type="button"
          className="first-order-offer__close"
          aria-label="Close first-order offer"
          onClick={closeOffer}
        >
          <X size={19} aria-hidden="true" />
        </button>

        <div className="first-order-offer__content">
          <div className="first-order-offer__discount" aria-hidden="true">
            <span className="first-order-offer__number">20</span>
            <span className="first-order-offer__percent">%</span>
            <span className="first-order-offer__off">OFF</span>
          </div>

          <div className="first-order-offer__footer">
            <div className="first-order-offer__copy">
              <h2 id="first-order-offer-title">Flat 20% discount on first order</h2>
            </div>
          </div>
        </div>
      </section>
    </dialog>
  );
}
