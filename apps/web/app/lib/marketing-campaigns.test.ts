import { describe, expect, it } from "vitest";
import { getMarketingCampaignCalendar } from "./marketing-campaigns";
import { MARKETING_COUNTRIES, getMarketingCalendarDay } from "./marketing-time";

describe("Marketing campaign calendar", () => {
  it("covers every calendar month for every supported country", () => {
    for (const { code } of MARKETING_COUNTRIES) {
      const months = getMarketingCampaignCalendar(Date.UTC(2026, 11, 1), code);
      expect(months).toHaveLength(12);
      for (const month of months) expect(month.events.length).toBeGreaterThan(0);
    }
  });

  it("calculates Black Friday, Cyber Monday, and Easter across calendar boundaries", () => {
    const events2025 = getMarketingCampaignCalendar(Date.UTC(2025, 10, 1), "all").flatMap(({ events }) => events);
    const events2027 = getMarketingCampaignCalendar(Date.UTC(2027, 0, 1), "all").flatMap(({ events }) => events);
    expect(events2025.find(({ id }) => id === "black-friday")).toMatchObject({ date: Date.UTC(2025, 10, 28), prepDate: Date.UTC(2025, 10, 7) });
    expect(events2025.find(({ id }) => id === "cyber-monday")?.date).toBe(Date.UTC(2025, 11, 1));
    expect(events2025.find(({ id }) => id === "easter")?.date).toBe(Date.UTC(2026, 3, 5));
    expect(events2027.find(({ id }) => id === "black-friday")?.date).toBe(Date.UTC(2027, 10, 26));
    expect(events2027.find(({ id }) => id === "cyber-monday")?.date).toBe(Date.UTC(2027, 10, 29));
    expect(events2027.find(({ id }) => id === "easter")?.date).toBe(Date.UTC(2027, 2, 28));
    const events2028 = getMarketingCampaignCalendar(Date.UTC(2028, 0, 1), "all").flatMap(({ events }) => events);
    expect(events2028.find(({ id }) => id === "easter")?.date).toBe(Date.UTC(2028, 3, 16));
  });

  it("filters country-only campaigns and keeps relevant dates and ideas", () => {
    const us = getMarketingCampaignCalendar(Date.UTC(2026, 11, 1), "us").flatMap(({ events }) => events);
    const gb = getMarketingCampaignCalendar(Date.UTC(2026, 11, 1), "gb").flatMap(({ events }) => events);
    const sg = getMarketingCampaignCalendar(Date.UTC(2026, 11, 1), "sg").flatMap(({ events }) => events);
    expect(us.find(({ id }) => id === "independence-day")?.date).toBe(Date.UTC(2027, 6, 4));
    expect(us.find(({ id }) => id === "mothers-day")?.date).toBe(Date.UTC(2027, 4, 9));
    expect(us.find(({ id }) => id === "boxing-day")).toBeUndefined();
    expect(gb.find(({ id }) => id === "mothering-sunday")?.date).toBe(Date.UTC(2027, 2, 7));
    expect(gb.find(({ id }) => id === "mothers-day")).toBeUndefined();
    expect(sg.find(({ id }) => id === "singapore-national-day")?.date).toBe(Date.UTC(2027, 7, 9));
    expect(sg.find(({ id }) => id === "mothers-day")).toBeUndefined();
    expect(sg.find(({ id }) => id === "august-backlog")?.kind).toBe("idea");
    expect(sg.find(({ id }) => id === "christmas")?.date).toBe(Date.UTC(2026, 11, 25));
  });

  it("advances at local midnight and keeps the following Christmas in the rolling year", () => {
    const midnight = Date.parse("2026-12-24T18:00:00Z");
    const today = getMarketingCalendarDay(midnight, "Asia/Dhaka");
    expect(getMarketingCampaignCalendar(today, "gb")[0].events[0]).toMatchObject({ id: "christmas", daysUntil: 0 });
    const events = getMarketingCampaignCalendar(Date.UTC(2026, 11, 27), "gb").flatMap((month) => month.events);
    expect(events.filter(({ id }) => id === "christmas" || id === "boxing-day").map(({ date }) => date)).toEqual([
      Date.UTC(2027, 11, 25), Date.UTC(2027, 11, 26),
    ]);
  });
});
