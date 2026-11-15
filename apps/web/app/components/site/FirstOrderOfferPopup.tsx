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

type FirstOrderOfferPopupProps = {
  pricingAreaId: string;
  suppressed: boolean;
};

export function FirstOrderOfferPopup({ pricingAreaId, suppressed }: FirstOrderOfferPopupProps) {
  const { search } = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const preview = import.meta.env.DEV && new URLSearchParams(search).get("campaignPreview") === "1";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || (suppressed && !preview)) return;

    const openOffer = () => {
      const now = Date.now();
      if (
        dialog.open ||
        (lastOpenedFirstOrderOfferThisPageLoad !== null &&
          now - lastOpenedFirstOrderOfferThisPageLoad < FIRST_ORDER_OFFER_COOLDOWN_MS)
      ) return;

      if (!preview) {
        try {
          if (isFirstOrderOfferCoolingDown(window.localStorage.getItem(FIRST_ORDER_OFFER_LAST_SHOWN_KEY))) return;
        } catch {
          // Keep the offer available when browser storage is disabled or unavailable.
        }
      }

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

    if (preview) {
      openOffer();
      return;
    }

    const pricingArea = document.getElementById(pricingAreaId);
    if (!pricingArea) return;
    // The pricing section begins with its heading and controls. Wait until the
    // visitor can see an actual package before interrupting with the offer.
    const pricingPackages = pricingArea.querySelector<HTMLElement>(".pack-grid > .pack-card") ?? pricingArea;

    if (typeof IntersectionObserver === "undefined") {
      let wasInsidePricingArea = false;
      const showWhenVisible = () => {
        const bounds = pricingPackages.getBoundingClientRect();
        const isInsidePricingArea = bounds.bottom > 0 && bounds.top < window.innerHeight;
        if (isInsidePricingArea && !wasInsidePricingArea) openOffer();
        wasInsidePricingArea = isInsidePricingArea;
      };
      showWhenVisible();
      window.addEventListener("scroll", showWhenVisible, { passive: true });
      return () => window.removeEventListener("scroll", showWhenVisible);
    }

    let wasInsidePricingArea = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      const isInsidePricingArea = entry.isIntersecting;
      if (isInsidePricingArea && !wasInsidePricingArea) openOffer();
      wasInsidePricingArea = isInsidePricingArea;
    }, { threshold: 0.01 });

    observer.observe(pricingPackages);
    return () => observer.disconnect();
  }, [pricingAreaId, preview, suppressed]);

  if (suppressed && !preview) return null;

  function closeOffer() {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="first-order-offer"
      aria-labelledby="first-order-offer-title"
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
