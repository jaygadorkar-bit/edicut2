import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Cookie, X } from "lucide-react";
import { Link } from "react-router";
import { setSiteAnalyticsConsent, SITE_ANALYTICS_CONSENT_KEY } from "../../lib/site-analytics";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type ConsentState = {
  analytics: boolean;
  marketing: boolean;
};

const COOKIE_DISMISSAL_KEY = "edicut-cookie-consent-dismissed";

function wasCookieNoticeDismissed() {
  try {
    return window.sessionStorage.getItem(COOKIE_DISMISSAL_KEY) === "true";
  } catch {
    return false;
  }
}

export function CookieConsent() {
  const [isVisible, setIsVisible] = useState(true);
  const noticeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const notice = noticeRef.current;
    if (!isVisible || !notice) return;

    // Keep support above the banner even when copy wraps or text is enlarged.
    const updateHeight = () => {
      document.documentElement.style.setProperty(
        "--edicut-cookie-consent-height",
        `${notice.getBoundingClientRect().height}px`,
      );
    };
    updateHeight();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateHeight);
    observer?.observe(notice);
    window.addEventListener("resize", updateHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateHeight);
      document.documentElement.style.removeProperty("--edicut-cookie-consent-height");
    };
  }, [isVisible]);

  useIsomorphicLayoutEffect(() => {
    try {
      const saved = window.localStorage.getItem(SITE_ANALYTICS_CONSENT_KEY);

      if (saved) {
        const consent = JSON.parse(saved) as Partial<ConsentState> | null;
        if (
          consent &&
          typeof consent.analytics === "boolean" &&
          typeof consent.marketing === "boolean"
        ) {
          setSiteAnalyticsConsent(consent.analytics);
          document.documentElement.dataset.edicutConsent = "saved";
          setIsVisible(false);
          return;
        }
      }
      if (wasCookieNoticeDismissed()) {
        setSiteAnalyticsConsent(false);
        document.documentElement.dataset.edicutConsent = "dismissed";
        setIsVisible(false);
        return;
      }
      document.documentElement.dataset.edicutConsent = "pending";
    } catch {
      document.documentElement.dataset.edicutConsent = "pending";
    }

    setSiteAnalyticsConsent(false);
    setIsVisible(true);
  }, []);

  function saveConsent(next: ConsentState) {
    try {
      window.localStorage.setItem(
        SITE_ANALYTICS_CONSENT_KEY,
        JSON.stringify({ ...next, savedAt: new Date().toISOString() }),
      );
    } catch {
      // The choice still applies for the current page when storage is unavailable.
    }
    try {
      window.sessionStorage.removeItem(COOKIE_DISMISSAL_KEY);
    } catch {
      // Saving a consent choice still works when session storage is unavailable.
    }

    setSiteAnalyticsConsent(next.analytics);
    document.documentElement.dataset.edicutConsent = "saved";
    window.dispatchEvent(new Event("edicut:consent-change"));
    setIsVisible(false);
  }

  if (!isVisible) return null;

  function dismissNotice() {
    try {
      window.sessionStorage.setItem(COOKIE_DISMISSAL_KEY, "true");
    } catch {
      // The notice stays dismissed for this mount when session storage is unavailable.
    }
    document.documentElement.dataset.edicutConsent = "dismissed";
    setIsVisible(false);
  }

  return (
    <aside
      ref={noticeRef}
      id="edicut-cookie-consent"
      className="edicut-cookie-consent"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-description"
    >
      <div className="edicut-cookie-consent__inner">
        <div className="edicut-cookie-consent__copy">
          <div className="edicut-cookie-consent__heading">
            <Cookie size={20} strokeWidth={1.8} aria-hidden="true" />
            <h2 id="cookie-consent-title">We value your privacy</h2>
          </div>
          <p id="cookie-consent-description">
            Essential cookies keep EdiCut working. Optional cookies help us improve the site and measure marketing. Read our{" "}
            <Link to="/privacy">Cookie Policy</Link>.
          </p>
        </div>

        <div className="edicut-cookie-consent__actions">
          <button
            type="button"
            onClick={() => saveConsent({ analytics: false, marketing: false })}
            className="edicut-cookie-consent__button"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => saveConsent({ analytics: true, marketing: true })}
            className="edicut-cookie-consent__button edicut-cookie-consent__button--accept"
          >
            Accept all
          </button>
        </div>
        <button
          type="button"
          onClick={dismissNotice}
          aria-label="Close cookie notice"
          title="Close without accepting optional cookies"
          className="edicut-cookie-consent__close"
        >
          <X size={19} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
