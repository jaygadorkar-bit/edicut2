import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigation } from "react-router";
import { CONTACT_LEAD_RECEIPT_FIELD, contactLeadCookie, contactLeadCookieName } from "../../lib/contact-lead-receipt";
import { hasSiteAnalyticsConsent, isPublicAnalyticsPath, setSiteAnalyticsConsent, SITE_ANALYTICS_CONSENT_KEY } from "../../lib/site-analytics";

const GOOGLE_TAG_MANAGER_ID = "GTM-MFT59BNH";
const GA4_MEASUREMENT_ID = "G-F6ZQQRLQ5E";
const GA4_DISABLED = `ga-disable-${GA4_MEASUREMENT_ID}`;
const GOOGLE_TAG_MANAGER_URL = `https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_MANAGER_ID}`;
const GOOGLE_TAG_MANAGER_SCRIPT = "script[data-edicut-google-tag-manager]";
const SITE_ORIGINS = new Set(["https://edicut.com", "https://www.edicut.com"]);
const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_content", "utm_term"];
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const REVOKED_CONSENT = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
};
const ANALYTICS_CONSENT = {
  ...REVOKED_CONSENT,
  analytics_storage: "granted",
};
const GOOGLE_TAG_MANAGER_BOOTSTRAP =
  `window['${GA4_DISABLED}'] = true;\n` +
  "window.dataLayer = window.dataLayer || [];\n" +
  "function gtag(){dataLayer.push(arguments);}\n" +
  `gtag('consent', 'default', ${JSON.stringify(REVOKED_CONSENT)});\n` +
  "gtag('js', new Date());";

type GoogleTagCommand = (...args: unknown[]) => void;
type GoogleTagWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: GoogleTagCommand;
  [GA4_DISABLED]?: boolean;
};

function normalizePublicPath(pathname: string) {
  return pathname.replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
}

function isGoogleTagManagerPage(pathname: string) {
  const path = normalizePublicPath(pathname);
  if (path === "/maintenance") return false;
  return isPublicAnalyticsPath(path) || path === "/blog" || /^\/blog\/[a-z0-9-]{1,100}$/.test(path);
}

function ensureGoogleTagQueue(tagWindow: GoogleTagWindow) {
  tagWindow.dataLayer ??= [];
  if (!tagWindow.gtag) {
    tagWindow.gtag = function gtag() {
      tagWindow.dataLayer?.push(arguments);
    };
    tagWindow.gtag("consent", "default", REVOKED_CONSENT);
    tagWindow.gtag("js", new Date());
  }
  return tagWindow.gtag;
}

function landingCampaign(search: string) {
  const incoming = new URLSearchParams(search);
  const safe = new URLSearchParams();
  for (const key of CAMPAIGN_KEYS) {
    const value = incoming.get(key);
    if (value && /^[a-z0-9][a-z0-9._~-]{0,79}$/i.test(value)) safe.set(key, value);
  }
  const query = safe.toString();
  return query ? `?${query}` : "";
}

function landingReferrer() {
  try {
    const url = new URL(document.referrer);
    if (!/^https?:$/.test(url.protocol) || url.port) return "";
    if (!SITE_ORIGINS.has(url.origin)) {
      return url.hostname.includes(".") && !/^\d+(\.\d+){3}$/.test(url.hostname) && !url.hostname.endsWith(".localhost") ? url.origin : "";
    }
    return isGoogleTagManagerPage(url.pathname) ? url.origin + normalizePublicPath(url.pathname) : "";
  } catch {
    return "";
  }
}

/** Sets up Google's queue in the document head before the async container script runs. */
export function GoogleTagManagerBootstrap() {
  return <script data-edicut-google-tag-bootstrap="true" dangerouslySetInnerHTML={{ __html: GOOGLE_TAG_MANAGER_BOOTSTRAP }} />;
}

/** Keeps a stable head node for React Router while the public-page effect enables GTM. */
export function GoogleTagManagerScript() {
  return <script data-edicut-google-tag-manager="true" />;
}

export function prepareGoogleContactLead(formData: FormData) {
  const tagWindow = window as GoogleTagWindow;
  if (tagWindow[GA4_DISABLED] !== false || !tagWindow.gtag || !hasSiteAnalyticsConsent()) return null;
  const receipt = window.crypto.randomUUID?.().replaceAll("-", "");
  const cookieName = contactLeadCookieName(receipt);
  if (!receipt || !cookieName) return null;

  formData.set(CONTACT_LEAD_RECEIPT_FIELD, receipt);
  return { cookieName, pageLocation: window.location.origin + normalizePublicPath(window.location.pathname) };
}

export function reportGoogleContactLead(receipt: ReturnType<typeof prepareGoogleContactLead>) {
  if (!receipt) return;
  try {
    if (!document.cookie.split(/;\s*/).includes(`${receipt.cookieName}=1`)) return;
    document.cookie = contactLeadCookie(receipt.cookieName, false);

    const tagWindow = window as GoogleTagWindow;
    if (tagWindow[GA4_DISABLED] === false && hasSiteAnalyticsConsent()) {
      tagWindow.gtag?.("event", "generate_lead", {
        send_to: GA4_MEASUREMENT_ID,
        lead_source: "contact_form",
        page_location: receipt.pageLocation,
      });
    }
  } catch {
    // Optional tracking must not affect delivery or the confirmation UI.
  }
}

export function GoogleTagManager() {
  const { pathname, search } = useLocation();
  const navigation = useNavigation();
  const pendingPathname = navigation.location?.pathname;
  const lastPublicPage = useRef("");

  useBrowserLayoutEffect(() => {
    const tagWindow = window as GoogleTagWindow;
    const script = document.querySelector<HTMLScriptElement>(GOOGLE_TAG_MANAGER_SCRIPT);
    const syncRoute = (routePath: string, routeSearch: string, nextPath?: string) => {
      const origin = window.location.origin;
      const enabled = SITE_ORIGINS.has(origin) && isGoogleTagManagerPage(routePath) &&
        (!nextPath || isGoogleTagManagerPage(nextPath)) && hasSiteAnalyticsConsent();
      const wasEnabled = tagWindow[GA4_DISABLED] === false;
      tagWindow[GA4_DISABLED] = !enabled;
      if (!enabled) {
        if (wasEnabled) tagWindow.gtag?.("consent", "update", REVOKED_CONSENT);
        return;
      }
      if (!script) return;

      const gtag = ensureGoogleTagQueue(tagWindow);
      const page = origin + normalizePublicPath(routePath);
      const loadingTag = !script.hasAttribute("src");
      if (lastPublicPage.current !== page || loadingTag) {
        const pageLocation = page + (loadingTag ? landingCampaign(routeSearch) : "");
        gtag("set", {
          page_location: pageLocation,
          page_referrer: lastPublicPage.current || landingReferrer(),
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        });
        lastPublicPage.current = page;
      }
      if (!wasEnabled || loadingTag) gtag("consent", "update", ANALYTICS_CONSENT);
      if (loadingTag) {
        script.async = true;
        script.src = GOOGLE_TAG_MANAGER_URL;
      }
    };
    const sync = () => syncRoute(pathname, search, pendingPathname);
    const onHistoryNavigation = () => syncRoute(window.location.pathname, window.location.search);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== SITE_ANALYTICS_CONSENT_KEY) return;
      if (event.newValue === null) setSiteAnalyticsConsent(false);
      sync();
    };

    sync();
    window.addEventListener("popstate", onHistoryNavigation, true);
    window.addEventListener("edicut:consent-change", sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("popstate", onHistoryNavigation, true);
      window.removeEventListener("edicut:consent-change", sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [pathname, search, pendingPathname]);

  return null;
}
