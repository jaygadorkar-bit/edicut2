// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, Outlet, redirect, RouterProvider, type ActionFunctionArgs } from "react-router";
import { afterEach, beforeEach, expect, it } from "vitest";
import { CONTACT_LEAD_RECEIPT_FIELD, contactLeadCookie, contactLeadCookieName } from "../../lib/contact-lead-receipt";
import { setSiteAnalyticsConsent, SITE_ANALYTICS_CONSENT_KEY } from "../../lib/site-analytics";
import { GoogleTagManager, GoogleTagManagerBootstrap, prepareGoogleContactLead, reportGoogleContactLead } from "./GoogleTagManager";

type GoogleTagTestWindow = Window & {
  dataLayer?: IArguments[];
  "ga-disable-G-F6ZQQRLQ5E"?: boolean;
  happyDOM: { setURL(url: string): void; settings: { handleDisabledFileLoadingAsSuccess: boolean } };
};

const tagWindow = window as GoogleTagTestWindow;
const tagSelector = "script[data-edicut-google-tag-manager]";
const disabledKey = "ga-disable-G-F6ZQQRLQ5E";
const deniedConsent = { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
let host: HTMLDivElement;
let root: Root;
let tagScript: HTMLScriptElement;
let router: ReturnType<typeof createMemoryRouter>;

function commands() {
  return (tagWindow.dataLayer ?? []).map((entry) => Array.from(entry));
}

function consentUpdates() {
  return commands().filter(([type, argument]) => type === "consent" && argument === "update").map((entry) => entry[2]);
}

function leadEvents() {
  return commands().filter(([type, name]) => type === "event" && name === "generate_lead");
}

function saveConsent(analytics: boolean) {
  window.localStorage.setItem(SITE_ANALYTICS_CONSENT_KEY, JSON.stringify({ analytics, marketing: analytics }));
  window.dispatchEvent(new Event("edicut:consent-change"));
}

async function contactAction({ request }: ActionFunctionArgs) {
  const page = new URL(request.url).pathname;
  const form = await request.formData();
  if (form.get("outcome") !== "sent") return redirect(`${page}?error=delivery#contact`);
  const receipt = contactLeadCookieName(form.get(CONTACT_LEAD_RECEIPT_FIELD));
  // A browser applies the POST response's Set-Cookie before the redirect finishes.
  if (receipt) document.cookie = contactLeadCookie(receipt, true);
  return redirect(`${page}?sent=1#contact`);
}

async function renderAt(path: string, privateLoader = async () => null) {
  router = createMemoryRouter([{
    element: <><GoogleTagManagerBootstrap /><GoogleTagManager /><Outlet /></>,
    children: [
      { index: true, element: <p>Home</p>, action: contactAction, loader: async () => null },
      { path: "contact", element: <p>Contact</p>, action: contactAction, loader: async () => null },
      { path: "dashboard/*", element: <p>Private</p>, loader: privateLoader },
      { path: "*", element: <p>Other page</p> },
    ],
  }], { initialEntries: [path] });
  await act(async () => root.render(<RouterProvider router={router} />));
}

async function submitContact(path: string, outcome: "sent" | "error") {
  const formData = new FormData();
  formData.set("outcome", outcome);
  formData.set("email", "private@example.com");
  formData.set("brief", "A private video brief.");
  const receipt = prepareGoogleContactLead(formData);
  await router.navigate(path, { formMethod: "post", formData });
  reportGoogleContactLead(receipt);
  return receipt;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  tagWindow.happyDOM.setURL("https://edicut.com/");
  tagWindow.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
  window.localStorage.clear();
  setSiteAnalyticsConsent(false);
  for (const property of ["dataLayer", "gtag", disabledKey]) Reflect.deleteProperty(window, property);
  tagScript = document.createElement("script");
  tagScript.dataset.edicutGoogleTagManager = "true";
  document.head.appendChild(tagScript);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  router?.dispose();
  host.remove();
  tagScript.remove();
  Reflect.deleteProperty(document, "referrer");
});

it.each(["missing", "essential-only"])("blocks Google before opt-in with %s consent", async (consent) => {
  if (consent === "essential-only") saveConsent(false);
  await renderAt("/");

  expect(tagScript.hasAttribute("src")).toBe(false);
  expect(tagWindow[disabledKey]).toBe(true);
  expect(commands()).toEqual([]);
  expect(document.querySelector("script[data-edicut-google-tag-bootstrap]")?.textContent).toContain("gtag('consent', 'default'");
});

it("loads once after opt-in and queues only public location, safe campaign tags and referrer", async () => {
  Object.defineProperty(document, "referrer", { configurable: true, value: "https://www.google.com/search?private=client" });
  await renderAt("/blog/editing-guide?email=private@example.com&utm_source=newsletter&utm_medium=email&utm_term=private%40example.com");

  await act(async () => saveConsent(true));
  await act(async () => saveConsent(true));

  expect(tagScript.src).toBe("https://www.googletagmanager.com/gtm.js?id=GTM-MFT59BNH");
  expect(document.head.querySelectorAll(tagSelector)).toHaveLength(1);
  expect(tagWindow[disabledKey]).toBe(false);
  expect(commands()[0]).toEqual(["consent", "default", deniedConsent]);
  expect(consentUpdates()).toEqual([{ ...deniedConsent, analytics_storage: "granted" }]);
  expect(commands().find(([type]) => type === "set")?.[1]).toMatchObject({
    page_location: "https://edicut.com/blog/editing-guide?utm_source=newsletter&utm_medium=email",
    page_referrer: "https://www.google.com",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  expect(JSON.stringify(commands())).not.toMatch(/private|client/);
});

it.each([
  ["https://edicut.com/", "/dashboard/projects/private-id"],
  ["https://edicut.com/", "/maintenance"],
  ["https://edicut.com/", "/checkout/brand-package"],
  ["https://edicut.com/", "/custom-quote"],
  ["http://127.0.0.1:3002/", "/"],
  ["https://preview.edicut.com/", "/contact"],
])("does not load Google at %s on %s despite an opt-in", async (origin, path) => {
  tagWindow.happyDOM.setURL(origin);
  saveConsent(true);
  await renderAt(path);

  expect(tagScript.hasAttribute("src")).toBe(false);
  expect(tagWindow[disabledKey]).toBe(true);
});

it("blocks a pending workspace navigation and restores analytics on the next public route", async () => {
  saveConsent(true);
  const { promise, resolve } = Promise.withResolvers<null>();
  await renderAt("/", () => promise);

  await act(async () => { void router.navigate("/dashboard/projects/private-id?email=private@example.com"); });
  expect(router.state.location.pathname).toBe("/");
  expect(tagWindow[disabledKey]).toBe(true);
  expect(consentUpdates().at(-1)).toEqual(deniedConsent);

  await act(async () => { resolve(null); });
  expect(router.state.location.pathname).toContain("/dashboard/");
  await act(async () => router.navigate("/pricing?email=private@example.com"));

  expect(tagWindow[disabledKey]).toBe(false);
  expect(consentUpdates().at(-1)).toEqual({ ...deniedConsent, analytics_storage: "granted" });
  expect(commands().filter(([type]) => type === "set").at(-1)?.[1]).toMatchObject({
    page_location: "https://edicut.com/pricing",
    page_referrer: "https://edicut.com/",
  });
  expect(JSON.stringify(commands())).not.toContain("private");
});

it("disables an already loaded tag when consent is removed in another tab", async () => {
  saveConsent(true);
  await renderAt("/");

  await act(async () => {
    window.localStorage.removeItem(SITE_ANALYTICS_CONSENT_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: SITE_ANALYTICS_CONSENT_KEY, newValue: null }));
  });

  expect(tagWindow[disabledKey]).toBe(true);
  expect(consentUpdates().at(-1)).toEqual(deniedConsent);
});

it.each(["/contact", "/?index#contact"])("sends one lead per confirmed contact POST to %s", async (formAction) => {
  saveConsent(true);
  tagWindow.happyDOM.setURL("https://edicut.com/pricing?email=private%40example.com");
  await renderAt("/pricing");

  await act(async () => {
    const receipt = await submitContact(formAction, "sent");
    reportGoogleContactLead(receipt);
  });
  expect(router.state.location.search).toBe("?sent=1");
  expect(leadEvents()).toEqual([["event", "generate_lead", {
    send_to: "G-F6ZQQRLQ5E", lead_source: "contact_form", page_location: "https://edicut.com/pricing",
  }]]);
  expect(JSON.stringify(commands())).not.toMatch(/private|sent=1|receipt/);

  await act(async () => router.navigate(-1));
  await act(async () => router.navigate(1));
  expect(leadEvents()).toHaveLength(1);

  await act(async () => { await submitContact(formAction, "sent"); });
  expect(leadEvents()).toHaveLength(2);
});

it("skips direct confirmation visits, validation errors, and successes without consent", async () => {
  saveConsent(true);
  await renderAt("/contact?sent=1#contact");
  expect(leadEvents()).toHaveLength(0);

  await act(async () => { await submitContact("/contact", "error"); });
  expect(leadEvents()).toHaveLength(0);

  await act(async () => saveConsent(false));
  await act(async () => { expect(await submitContact("/contact", "sent")).toBeNull(); });
  expect(leadEvents()).toHaveLength(0);
});

it("keeps concurrent request receipts distinct and discards confirmations after opt-out", async () => {
  saveConsent(true);
  await renderAt("/contact");
  const first = prepareGoogleContactLead(new FormData())!;
  const second = prepareGoogleContactLead(new FormData())!;
  expect(first.cookieName).not.toBe(second.cookieName);
  document.cookie = contactLeadCookie(first.cookieName, true);
  document.cookie = contactLeadCookie(second.cookieName, true);

  reportGoogleContactLead(first);
  expect(document.cookie).toContain(second.cookieName);
  await act(async () => saveConsent(false));
  reportGoogleContactLead(second);

  expect(leadEvents()).toHaveLength(1);
  expect(document.cookie).not.toContain(second.cookieName);
});
