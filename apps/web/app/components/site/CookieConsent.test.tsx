// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hasSiteAnalyticsConsent, SITE_ANALYTICS_CONSENT_KEY } from "../../lib/site-analytics";
import { CookieConsent } from "./CookieConsent";

const COOKIE_DISMISSAL_KEY = "edicut-cookie-consent-dismissed";

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.localStorage.removeItem(SITE_ANALYTICS_CONSENT_KEY);
  window.sessionStorage.removeItem(COOKIE_DISMISSAL_KEY);
  document.documentElement.removeAttribute("data-edicut-consent");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><CookieConsent /></MemoryRouter>));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.documentElement.removeAttribute("data-edicut-consent");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("renders the first-visit notice in server HTML", () => {
  const html = renderToString(<MemoryRouter><CookieConsent /></MemoryRouter>);
  expect(html).toContain('id="edicut-cookie-consent"');
  expect(html).toContain("We value your privacy");
});

it("keeps the nonmodal cookie notice in the complementary landmark, not as a dialog", () => {
  const notice = host.querySelector("aside");
  expect(notice).not.toBeNull();
  expect(notice?.getAttribute("role")).toBeNull();
  expect(notice?.getAttribute("aria-labelledby")).toBe("cookie-consent-title");
  expect(notice?.getAttribute("aria-describedby")).toBe("cookie-consent-description");
  expect(host.querySelector("#cookie-consent-title")?.textContent).toBe("We value your privacy");
  expect(host.querySelector("#cookie-consent-description")?.textContent).toContain("Optional cookies help us improve the site and measure marketing.");
});

it.each([
  { label: "Essential only", analytics: false, marketing: false },
  { label: "Accept all", analytics: true, marketing: true },
])("saves the $label choice and clears the support offset", async ({ label, analytics, marketing }) => {
  const consentChanged = vi.fn();
  window.addEventListener("edicut:consent-change", consentChanged, { once: true });
  const button = Array.from(host.querySelectorAll("button")).find((item) => item.textContent === label);
  expect(button).toBeDefined();

  await act(async () => button?.click());

  expect(JSON.parse(window.localStorage.getItem(SITE_ANALYTICS_CONSENT_KEY)!)).toMatchObject({ analytics, marketing });
  expect(hasSiteAnalyticsConsent()).toBe(analytics);
  expect(consentChanged).toHaveBeenCalledOnce();
  expect(document.documentElement.dataset.edicutConsent).toBe("saved");
  expect(host.querySelector("aside")).toBeNull();
  expect(document.documentElement.style.getPropertyValue("--edicut-cookie-consent-height")).toBe("");
});

it("tracks changes to banner height for the support widget and cleans up on dismissal", async () => {
  await act(async () => root.unmount());
  const disconnect = vi.fn();
  const observe = vi.fn();
  let resizeNotice: () => void = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resizeNotice = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 92 } as DOMRect);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><CookieConsent /></MemoryRouter>));

  expect(observe).toHaveBeenCalledWith(host.querySelector("aside"));
  expect(document.documentElement.style.getPropertyValue("--edicut-cookie-consent-height")).toBe("92px");
  bounds.mockReturnValue({ height: 176 } as DOMRect);
  resizeNotice();
  expect(document.documentElement.style.getPropertyValue("--edicut-cookie-consent-height")).toBe("176px");

  await act(async () => host.querySelector<HTMLButtonElement>("button[aria-label='Close cookie notice']")?.click());
  expect(disconnect).toHaveBeenCalledOnce();
  expect(document.documentElement.style.getPropertyValue("--edicut-cookie-consent-height")).toBe("");
  expect(hasSiteAnalyticsConsent()).toBe(false);
  expect(window.localStorage.getItem(SITE_ANALYTICS_CONSENT_KEY)).toBeNull();
});

it("hides the notice when a valid choice was saved", async () => {
  window.localStorage.setItem(
    SITE_ANALYTICS_CONSENT_KEY,
    JSON.stringify({ analytics: false, marketing: false, savedAt: "2026-11-08T00:00:00.000Z" }),
  );

  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><CookieConsent /></MemoryRouter>));

  expect(host.querySelector("#edicut-cookie-consent")).toBeNull();
  expect(document.documentElement.dataset.edicutConsent).toBe("saved");
});

it("dismisses the banner and clears the pending chat offset", async () => {
  const closeButton = host.querySelector<HTMLButtonElement>("button[aria-label='Close cookie notice']");
  expect(closeButton).not.toBeNull();

  await act(async () => closeButton?.click());

  expect(host.querySelector("#edicut-cookie-consent")).toBeNull();
  expect(document.documentElement.dataset.edicutConsent).toBe("dismissed");

  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><CookieConsent /></MemoryRouter>));
  expect(host.querySelector("#edicut-cookie-consent")).toBeNull();
});
