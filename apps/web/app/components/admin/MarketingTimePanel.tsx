import { useEffect, useMemo, useState } from "react";
import { Select } from "../Select";
import { MarketingCampaignCalendar } from "./MarketingCampaignCalendar";
import type { MarketingCountryFilter } from "../../lib/marketing-campaigns";
import {
  DEFAULT_MARKETING_TIME_ZONE,
  FACEBOOK_GROUP_INSIGHTS,
  FACEBOOK_TIMING_SOURCE,
  MARKETING_COUNTRIES,
  MARKETING_ROUTINE_HOURS,
  compareMarketingWindows,
  formatMarketingCountdown,
  formatMarketingWindowDates,
  getMarketingActivity,
  getMarketingPostingWindow,
  type MarketingActivity,
  type MarketingWindowView,
} from "../../lib/marketing-time";
import "../../styles/admin-marketing-time.css";

const TIME_ZONE_PREFERENCE = "edicut-marketing-time-zone";
const PAGE_VIEWS = [
  { value: "posting", label: "Posting times" },
  { value: "campaigns", label: "Campaigns" },
] as const;
const WINDOW_VIEWS = [
  { value: "next", label: "Next available" },
  { value: "peak", label: "Daily peak" },
  { value: "evening", label: "Evening 7–9 PM" },
] as const;
const ACTIVITY_LABELS: Record<MarketingActivity, string> = {
  office: "Office hours",
  sleep: "Sleeping hours",
  "off-hours": "Off hours",
};
const planningClock = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric" });
function formatPlanningHours({ start, end }: { start: number; end: number }) {
  return `${planningClock.format(start * 3_600_000)}–${planningClock.format(end * 3_600_000)}`;
}
const OFFICE_HOURS_LABEL = formatPlanningHours(MARKETING_ROUTINE_HOURS.office);
const SLEEP_HOURS_LABEL = formatPlanningHours(MARKETING_ROUTINE_HOURS.sleep);
const TIME_ZONES = [
  { value: DEFAULT_MARKETING_TIME_ZONE, label: "Dhaka (Bangladesh)" },
  { value: "device", label: "Device time zone" },
  ...MARKETING_COUNTRIES.map(({ timeZone, reference, country }) => ({ value: timeZone, label: reference ? `${country} (${reference})` : country })),
];

function formatWindow(now: number, startsAt: number, endsAt: number, timeZone: string) {
  const dates = formatMarketingWindowDates(now, startsAt, endsAt, timeZone);
  const clock = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return {
    ...dates,
    hours: dates.spansDays ? `${clock.format(startsAt)}–${clock.format(endsAt)}` : clock.formatRange(startsAt, endsAt),
  };
}

export function MarketingTimePanel({ initialNow }: { initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  const [zonePreference, setZonePreference] = useState(DEFAULT_MARKETING_TIME_ZONE);
  const [deviceZone, setDeviceZone] = useState(DEFAULT_MARKETING_TIME_ZONE);
  const [country, setCountry] = useState<MarketingCountryFilter>("all");
  const [view, setView] = useState<MarketingWindowView>("next");
  const [pageView, setPageView] = useState<(typeof PAGE_VIEWS)[number]["value"]>("posting");
  const [openOnly, setOpenOnly] = useState(false);

  useEffect(() => {
    setDeviceZone(Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_MARKETING_TIME_ZONE);
    try {
      const saved = window.localStorage.getItem(TIME_ZONE_PREFERENCE);
      if (saved && TIME_ZONES.some(({ value }) => value === saved)) setZonePreference(saved);
    } catch {
      // Private browsing can restrict storage. The controls still work for this visit.
    }
    const syncClock = () => setNow(Date.now());
    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    document.addEventListener("visibilitychange", syncClock);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", syncClock);
    };
  }, []);

  function changeTimeZone(next: string) {
    setZonePreference(next);
    try {
      window.localStorage.setItem(TIME_ZONE_PREFERENCE, next);
    } catch {
      // Keep the selected value in memory when storage is unavailable.
    }
  }

  const timeZone = zonePreference === "device" ? deviceZone : zonePreference;
  const minute = Math.floor(now / 60_000) * 60_000;
  const { schedule, localClock, localActivity } = useMemo(() => {
    const markets = pageView === "posting" ? MARKETING_COUNTRIES : [];
    const schedule = markets.filter((market) => country === "all" || market.code === country)
      .map((market) => {
        const window = getMarketingPostingWindow(minute, market.timeZone, view);
        return {
          ...market,
          ...window,
          activity: getMarketingActivity(minute, market.timeZone),
          currentTime: new Intl.DateTimeFormat("en-US", { timeZone: market.timeZone, hour: "numeric", minute: "2-digit" }).format(minute),
          detail: [market.reference, view === "next" ? (window.kind === "evening" ? "Evening" : "Daily peak") : null].filter(Boolean).join(" · "),
          audienceWindow: formatWindow(minute, window.startsAt, window.endsAt, market.timeZone),
          localWindow: formatWindow(minute, window.startsAt, window.endsAt, timeZone),
        };
      })
      .sort(compareMarketingWindows);
    const localClock = new Intl.DateTimeFormat("en-US", {
      timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    }).format(minute);
    return { schedule, localClock, localActivity: getMarketingActivity(minute, timeZone) };
  }, [country, minute, pageView, timeZone, view]);

  const openWindows = schedule.filter((market) => market.active);
  const nextWindow = schedule.find((market) => !market.active);
  const simultaneousOpenings = nextWindow ? schedule.filter(({ startsAt }) => startsAt === nextWindow.startsAt).length - 1 : 0;
  const visibleSchedule = openOnly ? openWindows : schedule;
  const currentInstant = new Date(minute).toISOString();
  const countryControl = (
    <div className="marketing-time__country">
      <label id="marketing-country-label" htmlFor="marketing-country">Country</label>
      <Select id="marketing-country" aria-labelledby="marketing-country-label" className="marketing-time__select" value={country} onChange={(event) => setCountry(event.currentTarget.value as MarketingCountryFilter)}>
        <option value="all">All countries</option>
        {MARKETING_COUNTRIES.map(({ code, country }) => <option key={code} value={code}>{country}</option>)}
      </Select>
    </div>
  );

  return (
    <div className="admin-mobile-route marketing-time">
      <header className="marketing-time__header">
        <div>
          <h2 className="marketing-time__title">Marketing Time</h2>
          <p className="marketing-time__local-clock" data-activity={localActivity}>
            <time dateTime={currentInstant}>{localClock}</time>
            {localActivity === "sleep" ? <span className="marketing-time__activity-label">{ACTIVITY_LABELS.sleep}</span> : null}
          </p>
        </div>
        <div className="marketing-time__settings">
          <label id="marketing-local-zone-label" htmlFor="marketing-local-zone">Your time zone</label>
          <Select id="marketing-local-zone" aria-labelledby="marketing-local-zone-label" className="marketing-time__select" value={zonePreference} onChange={(event) => changeTimeZone(event.currentTarget.value)}>
            {TIME_ZONES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
      </header>

      <div className="marketing-time__window-filter marketing-time__page-filter" role="group" aria-label="Marketing Time view">
        {PAGE_VIEWS.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={pageView === value} onClick={() => setPageView(value)}>{label}</button>
        ))}
      </div>

      {pageView === "campaigns" ? (
        <MarketingCampaignCalendar now={minute} timeZone={timeZone} country={country} countryControl={countryControl} />
      ) : (
        <>
          <section className="neo-workspace__panel marketing-time__schedule" aria-labelledby="marketing-time-schedule-title">
            <header className="marketing-time__schedule-header">
              <div className="marketing-time__schedule-title">
                <h3 id="marketing-time-schedule-title">Posting windows</h3>
              </div>
              {countryControl}
            </header>
            <div className="marketing-time__window-filter" role="group" aria-label="Posting window">
              {WINDOW_VIEWS.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>
              ))}
            </div>
            <div className="marketing-time__availability">
              <label className="marketing-time__open-filter">
                <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.currentTarget.checked)} />
                <span>Open now only ({openWindows.length})</span>
              </label>
              {nextWindow ? (
                <p className="marketing-time__next-up">
                  <strong>Next to open</strong> {nextWindow.country}{simultaneousOpenings > 0 ? ` +${simultaneousOpenings} at the same time` : ""}{" "}
                  <span>in {formatMarketingCountdown(nextWindow.startsAt - now)}</span>
                </p>
              ) : null}
            </div>
            <div className="marketing-time__columns" aria-hidden="true">
              <span>Country and local activity</span><span>Your posting time</span><span>Country’s posting time</span><span>Posting status</span>
            </div>
            {visibleSchedule.length === 0 ? (
              <p className="marketing-time__empty" role="status">No posting windows are open for this selection. Turn off “Open now only” to see the next windows.</p>
            ) : null}
            <ul className="marketing-time__list" role="list">
              {visibleSchedule.map((market) => (
                <li className="marketing-time__row" key={market.code} data-active={market.active} data-window={market.kind} data-activity={market.activity}>
                  <div className="marketing-time__market">
                    <h4><img src={`/images/marketing-flags/${market.code}.png`} alt="" width={23} height={16} />{market.country}</h4>
                    {market.detail ? <p>{market.detail}</p> : null}
                    <div className="marketing-time__activity-now">
                      <time dateTime={currentInstant} aria-label={`Current time in ${market.country}, ${market.currentTime}`}>{market.currentTime} now</time>
                      <span className="marketing-time__activity-label">{ACTIVITY_LABELS[market.activity]}</span>
                    </div>
                  </div>
                  <div className="marketing-time__converted-time">
                    <span className="marketing-time__field-label">Your posting time</span>
                    <p>{market.localWindow.hours}</p>
                    <span className="marketing-time__window-date" title={market.localWindow.exactDates}>{market.localWindow.label}</span>
                  </div>
                  <div className="marketing-time__audience-time">
                    <span className="marketing-time__field-label">Country’s posting time</span>
                    <p>{market.audienceWindow.hours}</p>
                    <span className="marketing-time__window-date">{market.audienceWindow.exactDates}</span>
                  </div>
                  <div className="marketing-time__row-countdown">
                    <span className="marketing-time__posting-status">{market.active ? "Open now" : "Opens in"}</span>
                    <strong role="timer" aria-label={`${market.country} ${market.active ? "time until window closes" : "time until window opens"}`}>
                      {market.active ? "Closes in " : ""}{formatMarketingCountdown((market.active ? market.endsAt : market.startsAt) - now)}
                    </strong>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="marketing-time__routine" aria-label="Country activity hours">
              <div><dt>Office hours</dt><dd>{OFFICE_HOURS_LABEL} weekdays</dd></div>
              <div><dt>Sleeping hours</dt><dd>{SLEEP_HOURS_LABEL} daily</dd></div>
            </dl>
          </section>

          <p className="marketing-time__source">
            Office hours apply Monday through Friday. Office and sleep hours are planning estimates in each country’s reference time. The U.S., Canada, and Australia use Eastern time. Daily peaks use the <a href={FACEBOOK_TIMING_SOURCE} target="_blank" rel="noreferrer">Buffer Facebook benchmark</a>. Use <a href={FACEBOOK_GROUP_INSIGHTS} target="_blank" rel="noreferrer">Meta Group Insights</a> to check when your members are active.
          </p>
        </>
      )}
    </div>
  );
}
