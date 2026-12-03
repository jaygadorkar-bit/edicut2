// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RouterContextProvider } from "react-router";
import { expect, it, vi } from "vitest";
import { MarketingTimePanel } from "../components/admin/MarketingTimePanel";
import { headers, loader } from "./admin-marketing-time";
import { requireAdminUser } from "../lib/session.server";

vi.mock("../lib/db.server", () => ({ getDbFromContext: () => ({}) }));
vi.mock("../lib/session.server", () => ({ requireAdminUser: vi.fn() }));

async function selectOption(host: HTMLElement, id: string, label: string) {
  const trigger = host.querySelector<HTMLButtonElement>(`#${id}`);
  if (!trigger) throw new Error(`Missing ${id} selector`);
  await act(async () => trigger.click());
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((item) => item.textContent?.trim() === label);
  if (!option) throw new Error(`Missing ${label} option`);
  await act(async () => option.click());
}

it("protects the marketing clock with admin authentication and private headers", async () => {
  const url = new URL("https://edicut.com/site/node-logmin/marketing-time");
  const request = new Request(url);
  const args = { request, url, context: new RouterContextProvider(), params: {}, pattern: url.pathname };
  vi.mocked(requireAdminUser).mockRejectedValueOnce(new Response(null, { status: 302, headers: { Location: "/signin" } }));
  await expect(loader(args)).rejects.toMatchObject({ status: 302 });
  vi.mocked(requireAdminUser).mockResolvedValueOnce({ name: "Admin", email: "admin@example.test", passwordHash: "fixture" } as Awaited<ReturnType<typeof requireAdminUser>>);
  await expect(loader(args)).resolves.toEqual({ account: { name: "Admin", detail: "admin@example.test" }, initialNow: expect.any(Number) });
  expect(headers()).toMatchObject({ "Cache-Control": "no-store", "X-Robots-Tag": expect.stringContaining("noindex") });
});

it("updates the countdown and resets audience and converted windows when filters change", async () => {
  const initialNow = Date.parse("2026-12-07T18:59:58Z");
  vi.useFakeTimers();
  vi.setSystemTime(initialNow);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  try {
    await act(async () => root.render(<MarketingTimePanel initialNow={initialNow} />));
    const countries = Array.from(host.querySelectorAll(".marketing-time__row h4"), (item) => item.textContent);
    expect(countries).toHaveLength(8);
    expect(new Set(countries).size).toBe(8);
    expect(countries).toContain("United States");
    expect(countries).toContain("Australia");
    expect(countries).toContain("Canada");
    expect(host.textContent).not.toContain("New York");
    const flags = Array.from(host.querySelectorAll<HTMLImageElement>(".marketing-time__market img"));
    expect(flags.map((flag) => flag.getAttribute("src")).sort()).toEqual(
      ["au", "ca", "gb", "ie", "mt", "nz", "sg", "us"].map((code) => `/images/marketing-flags/${code}.png`),
    );
    expect(flags.every((flag) => flag.alt === "")).toBe(true);
    expect(host.textContent).toContain("Dhaka (Bangladesh)");
    expect(host.querySelector(".marketing-time__local-clock")?.getAttribute("data-activity")).toBe("sleep");

    await selectOption(host, "marketing-country", "United Kingdom");
    expect(host.querySelectorAll(".marketing-time__row")).toHaveLength(1);
    let region = host.querySelector(".marketing-time__row");
    expect(region?.getAttribute("data-activity")).toBe("off-hours");
    expect(host.querySelector(".marketing-time__routine")?.textContent).toContain("Office hours9 AM–5 PM weekdaysSleeping hours11 PM–7 AM daily");
    expect(region?.getAttribute("data-window")).toBe("evening");
    expect(region?.querySelector('[role="timer"]')?.textContent).toBe("2s");
    expect(region?.querySelector(".marketing-time__converted-time .marketing-time__window-date")?.getAttribute("title")).toBe("Tue, Dec 8");
    expect(region?.querySelector(".marketing-time__audience-time .marketing-time__window-date")?.textContent).toBe("Mon, Dec 7");
    expect(host.querySelector(".marketing-time__next-up")?.textContent).toContain("United Kingdom");

    const openOnly = host.querySelector<HTMLInputElement>(".marketing-time__open-filter input");
    if (!openOnly) throw new Error("Missing open-now filter");
    await act(async () => openOnly.click());
    expect(host.querySelectorAll(".marketing-time__row")).toHaveLength(0);
    expect(host.querySelector(".marketing-time__empty")?.textContent).toContain("No posting windows are open");

    await act(async () => vi.advanceTimersByTimeAsync(2000));
    region = host.querySelector(".marketing-time__row");
    expect(region?.getAttribute("data-active")).toBe("true");
    expect(region?.querySelector('[role="timer"]')?.textContent).toBe("Closes in 2h");
    expect(host.querySelector(".marketing-time__open-filter")?.textContent).toContain("(1)");
    await act(async () => openOnly.click());

    const controls = Array.from(host.querySelectorAll<HTMLButtonElement>(".marketing-time__window-filter button"));
    const daily = controls.find((button) => button.textContent === "Daily peak");
    const evening = controls.find((button) => button.textContent === "Evening 7–9 PM");
    if (!daily || !evening) throw new Error("Missing posting window filters");
    await act(async () => daily.click());
    expect(daily.getAttribute("aria-pressed")).toBe("true");
    expect(region?.getAttribute("data-window")).toBe("peak");
    expect(region?.getAttribute("data-active")).toBe("false");
    await act(async () => evening.click());
    expect(evening.getAttribute("aria-pressed")).toBe("true");
    expect(region?.getAttribute("data-window")).toBe("evening");

    await selectOption(host, "marketing-local-zone", "United Kingdom");
    expect(region?.querySelector(".marketing-time__converted-time .marketing-time__window-date")?.getAttribute("title")).toBe("Mon, Dec 7");
    expect(window.localStorage.getItem("edicut-marketing-time-zone")).toBe("Europe/London");

    vi.setSystemTime(Date.parse("2026-12-07T22:59:59Z"));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(region?.getAttribute("data-activity")).toBe("sleep");
    expect(region?.querySelector(".marketing-time__activity-label")?.textContent).toBe("Sleeping hours");
    expect(host.querySelector(".marketing-time__local-clock")?.getAttribute("data-activity")).toBe("sleep");

    vi.setSystemTime(Date.parse("2026-12-08T06:59:59Z"));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(region?.getAttribute("data-activity")).toBe("off-hours");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    window.localStorage.clear();
    vi.useRealTimers();
  }
});

it("shows campaign months, filters dates by country, and copies an event brief", async () => {
  const initialNow = Date.parse("2026-12-04T08:00:00Z");
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.useFakeTimers();
  vi.setSystemTime(initialNow);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  try {
    await act(async () => root.render(<MarketingTimePanel initialNow={initialNow} />));
    const switchView = async (view: string) => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>(".marketing-time__page-filter button")).find((item) => item.textContent === view);
      if (!button) throw new Error(`Missing ${view} button`);
      await act(async () => button.click());
    };
    await switchView("Campaigns");
    expect(host.querySelectorAll(".marketing-campaigns__month")).toHaveLength(12);
    expect(host.textContent).toContain("Christmas Day");
    expect(host.textContent).toContain("Boxing Day");
    await selectOption(host, "marketing-country", "United States");
    expect(host.textContent).toContain("U.S. Independence Day");
    expect(host.textContent).not.toContain("Boxing Day");
    await selectOption(host, "marketing-campaign-month", "November 2027");
    expect(host.querySelectorAll(".marketing-campaigns__month")).toHaveLength(1);
    expect(host.textContent).toContain("Cyber Monday");
    const copy = host.querySelector<HTMLButtonElement>('button[aria-label="Copy campaign brief for Black Friday"]');
    if (!copy) throw new Error("Missing campaign copy button");
    await act(async () => copy.click());
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("November 26, 2027"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Post starter"));
    expect(host.querySelector(".marketing-campaigns__feedback")?.textContent).toBe("Brief copied.");
    await switchView("Posting times");
    expect(host.querySelectorAll(".marketing-time__row")).toHaveLength(1);
    expect(host.querySelector(".marketing-time__market h4")?.textContent).toBe("United States");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
