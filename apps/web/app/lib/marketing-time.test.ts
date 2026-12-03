import { describe, expect, it } from "vitest";
import { MARKETING_COUNTRIES, compareMarketingWindows, formatMarketingCountdown, formatMarketingWindowDates, getMarketingActivity, getMarketingPostingWindow } from "./marketing-time";

const time = (value: string) => Date.parse(value);

describe("Marketing Time schedule", () => {
  it("uses the viewer’s calendar for overnight posting windows", () => {
    const start = time("2026-12-07T17:30:00Z");
    const end = time("2026-12-07T19:30:00Z");
    expect(formatMarketingWindowDates(time("2026-12-07T17:00:00Z"), start, end, "Asia/Dhaka")).toEqual({
      label: "Today to Tomorrow", exactDates: "Mon, Dec 7 to Tue, Dec 8", spansDays: true,
    });
    expect(formatMarketingWindowDates(time("2026-12-07T18:15:00Z"), start, end, "Asia/Dhaka").label).toBe("Yesterday to Today");
    expect(formatMarketingWindowDates(time("2026-12-07T18:15:00Z"), start, end, "Europe/London")).toEqual({
      label: "Today", exactDates: "Mon, Dec 7", spansDays: false,
    });
  });

  it("marks local sleep across midnight and applies office hours only on weekdays", () => {
    const zone = "Europe/London";
    expect(getMarketingActivity(time("2026-12-07T22:59:59Z"), zone)).toBe("off-hours");
    expect(getMarketingActivity(time("2026-12-07T23:00:00Z"), zone)).toBe("sleep");
    expect(getMarketingActivity(time("2026-12-08T06:59:59Z"), zone)).toBe("sleep");
    expect(getMarketingActivity(time("2026-12-08T07:00:00Z"), zone)).toBe("off-hours");
    expect(getMarketingActivity(time("2026-12-08T09:00:00Z"), zone)).toBe("office");
    expect(getMarketingActivity(time("2026-12-08T17:00:00Z"), zone)).toBe("off-hours");
    expect(getMarketingActivity(time("2026-12-05T12:00:00Z"), zone)).toBe("off-hours");
  });

  it("keeps sleeping hours tied to the local clock across daylight saving changes", () => {
    expect(getMarketingActivity(time("2026-07-02T03:00:00Z"), "America/New_York")).toBe("sleep");
    expect(getMarketingActivity(time("2026-12-03T03:00:00Z"), "America/New_York")).toBe("off-hours");
    expect(getMarketingActivity(time("2026-12-03T03:00:00Z"), "Australia/Sydney")).toBe("office");
  });

  it("counts into a peak and advances at the end of the hour", () => {
    const monday = time("2026-12-07T21:00:00Z");
    expect(getMarketingPostingWindow(monday - 1000, "Europe/London", "peak")).toEqual({
      kind: "peak", startsAt: monday, endsAt: monday + 3_600_000, active: false, day: 1,
    });
    expect(getMarketingPostingWindow(monday, "Europe/London", "peak").active).toBe(true);
    expect(getMarketingPostingWindow(monday + 3_600_000, "Europe/London", "peak")).toEqual({
      kind: "peak", startsAt: time("2026-12-08T08:00:00Z"), endsAt: time("2026-12-08T09:00:00Z"), active: false, day: 2,
    });
  });

  it("uses the market's 7–9 PM window and switches straight to Monday's 9 PM peak", () => {
    const evening = time("2026-12-07T19:00:00Z");
    const close = time("2026-12-07T21:00:00Z");
    expect(getMarketingPostingWindow(evening - 1000, "Europe/London")).toEqual({ kind: "evening", startsAt: evening, endsAt: close, active: false, day: 1 });
    expect(getMarketingPostingWindow(evening, "Europe/London")).toMatchObject({ kind: "evening", active: true });
    expect(getMarketingPostingWindow(close, "Europe/London")).toMatchObject({ kind: "peak", startsAt: close, active: true });
    expect(getMarketingPostingWindow(close, "Europe/London", "evening")).toMatchObject({ kind: "evening", startsAt: time("2026-12-08T19:00:00Z"), active: false });
  });

  it("orders active windows by how soon they close before showing upcoming windows", () => {
    const now = time("2026-12-08T02:30:00Z");
    const upcoming = getMarketingPostingWindow(now, "Europe/London");
    const evening = getMarketingPostingWindow(now, "America/Denver");
    const peak = getMarketingPostingWindow(now, "America/New_York");
    expect(evening).toMatchObject({ kind: "evening", active: true });
    expect(peak).toMatchObject({ kind: "peak", active: true });
    expect([upcoming, evening, peak].sort(compareMarketingWindows)).toEqual([peak, evening, upcoming]);
  });

  it("uses North American and Australian daylight-saving rules", () => {
    const winter = time("2026-12-03T00:00:00Z");
    const summer = time("2026-07-02T00:00:00Z");
    expect(getMarketingPostingWindow(winter, "America/New_York", "peak").startsAt).toBe(time("2026-12-03T14:00:00Z"));
    expect(getMarketingPostingWindow(summer, "America/New_York", "peak").startsAt).toBe(time("2026-07-02T13:00:00Z"));
    expect(getMarketingPostingWindow(winter, "Australia/Sydney", "peak").startsAt).toBe(time("2026-12-03T21:00:00Z"));
    expect(getMarketingPostingWindow(winter, "Australia/Brisbane", "peak").startsAt).toBe(time("2026-12-03T22:00:00Z"));
    expect(getMarketingPostingWindow(summer, "Australia/Sydney", "peak").startsAt).toBe(time("2026-07-02T22:00:00Z"));
    expect(getMarketingPostingWindow(time("2026-12-03T12:00:00Z"), "America/New_York", "evening").startsAt).toBe(time("2026-12-04T00:00:00Z"));
    expect(getMarketingPostingWindow(time("2026-07-02T12:00:00Z"), "America/New_York", "evening").startsAt).toBe(time("2026-07-02T23:00:00Z"));
  });

  it("uses the audience's weekday and handles half-hour zones", () => {
    const thursday = time("2026-12-03T00:00:00Z");
    expect(getMarketingPostingWindow(thursday, "America/St_Johns", "peak").startsAt).toBe(time("2026-12-03T12:30:00Z"));
    expect(getMarketingPostingWindow(thursday, "Australia/Adelaide", "peak").startsAt).toBe(time("2026-12-03T21:30:00Z"));
    expect(getMarketingPostingWindow(time("2026-12-06T19:00:00Z"), "Pacific/Auckland", "peak").startsAt).toBe(time("2026-12-07T08:00:00Z"));
    const transitionSunday = getMarketingPostingWindow(time("2026-03-08T06:00:00Z"), "America/New_York", "peak");
    expect(transitionSunday.startsAt).toBe(time("2026-03-08T14:00:00Z"));
  });

  it("uses one reference per country and formats countdowns past 24 hours", () => {
    const now = time("2026-12-04T07:13:25Z");
    expect(new Set(MARKETING_COUNTRIES.map(({ country }) => country)).size).toBe(8);
    expect(MARKETING_COUNTRIES).toHaveLength(8);
    expect(MARKETING_COUNTRIES.filter(({ reference }) => reference === "Eastern time").map(({ country }) => country)).toEqual(["United States", "Australia", "Canada"]);
    for (const { timeZone } of MARKETING_COUNTRIES) {
      const window = getMarketingPostingWindow(now, timeZone);
      expect(window.endsAt - window.startsAt).toBe(window.kind === "evening" ? 7_200_000 : 3_600_000);
      expect(window.endsAt).toBeGreaterThan(now);
    }
    expect(formatMarketingCountdown(1)).toBe("1s");
    expect(formatMarketingCountdown(60_000)).toBe("1m");
    expect(formatMarketingCountdown(7_200_000)).toBe("2h");
    expect(formatMarketingCountdown(92_620_000)).toBe("1d 1h 44m");
    expect(formatMarketingCountdown(-1000)).toBe("0s");
  });
});
