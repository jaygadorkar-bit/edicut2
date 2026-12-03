export const DEFAULT_MARKETING_TIME_ZONE = "Asia/Dhaka";
export const FACEBOOK_TIMING_SOURCE = "https://buffer.com/resources/best-time-to-post-on-facebook/";
export const FACEBOOK_GROUP_INSIGHTS = "https://www.facebook.com/business/learn/lessons/create-a-group";
export const MARKETING_ROUTINE_HOURS = {
  office: { start: 9, end: 17 },
  sleep: { start: 23, end: 7 },
} as const;

// Eastern time is the planning reference for countries with multiple main time zones.
export const MARKETING_COUNTRIES = [
  { country: "United Kingdom", code: "gb", timeZone: "Europe/London", reference: null },
  { country: "United States", code: "us", timeZone: "America/New_York", reference: "Eastern time" },
  { country: "Australia", code: "au", timeZone: "Australia/Sydney", reference: "Eastern time" },
  { country: "Canada", code: "ca", timeZone: "America/Toronto", reference: "Eastern time" },
  { country: "Ireland", code: "ie", timeZone: "Europe/Dublin", reference: null },
  { country: "New Zealand", code: "nz", timeZone: "Pacific/Auckland", reference: null },
  { country: "Singapore", code: "sg", timeZone: "Asia/Singapore", reference: null },
  { country: "Malta", code: "mt", timeZone: "Europe/Malta", reference: null },
] as const;

// Buffer's top Facebook posting hour for each day, Sunday first, in audience time.
const DAILY_PEAK_HOURS = [10, 21, 8, 8, 9, 8, 22] as const;
const EVENING_START_HOUR = 19;
const EVENING_END_HOUR = 21;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const calendarFormatters = new Map<string, Intl.DateTimeFormat>();
const windowDayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

function readLocalCalendar(timestamp: number, timeZone: string) {
  let formatter = calendarFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", hourCycle: "h23",
    });
    calendarFormatters.set(timeZone, formatter);
  }
  const values = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute);
}

// A calendar date represented as UTC midnight so day arithmetic stays independent of DST.
export function getMarketingCalendarDay(now: number, timeZone: string) {
  return Math.floor(readLocalCalendar(now, timeZone) / DAY) * DAY;
}

export function formatMarketingWindowDates(now: number, startsAt: number, endsAt: number, timeZone: string) {
  const today = getMarketingCalendarDay(now, timeZone);
  const first = getMarketingCalendarDay(startsAt, timeZone);
  const last = getMarketingCalendarDay(endsAt, timeZone);
  const spansDays = first !== last;

  function relativeDay(day: number) {
    if (day === today) return "Today";
    if (day === today + DAY) return "Tomorrow";
    if (day === today - DAY) return "Yesterday";
    return windowDayFormatter.format(day);
  }

  return {
    label: spansDays ? `${relativeDay(first)} to ${relativeDay(last)}` : relativeDay(first),
    exactDates: spansDays ? `${windowDayFormatter.format(first)} to ${windowDayFormatter.format(last)}` : windowDayFormatter.format(first),
    spansDays,
  };
}

export type MarketingActivity = "office" | "sleep" | "off-hours";

export function getMarketingActivity(now: number, timeZone: string): MarketingActivity {
  const local = new Date(readLocalCalendar(now, timeZone));
  const hour = local.getUTCHours();
  const weekday = local.getUTCDay();
  const { office, sleep } = MARKETING_ROUTINE_HOURS;

  if (hour >= sleep.start || hour < sleep.end) return "sleep";
  if (weekday >= 1 && weekday <= 5 && hour >= office.start && hour < office.end) return "office";
  return "off-hours";
}

function resolveLocalHour(wallTime: number, timeZone: string) {
  const firstGuess = wallTime - (readLocalCalendar(wallTime, timeZone) - wallTime);
  // Recheck the offset at the actual market hour in case the first guess crosses a DST change.
  return wallTime - (readLocalCalendar(firstGuess, timeZone) - firstGuess);
}

export type MarketingWindowKind = "peak" | "evening";
export type MarketingWindowView = "next" | MarketingWindowKind;

export type MarketingPostingWindow = {
  kind: MarketingWindowKind;
  startsAt: number;
  endsAt: number;
  active: boolean;
  day: number;
};

function getDailyWindow(now: number, today: number, timeZone: string, kind: MarketingWindowKind): MarketingPostingWindow {
  function windowOn(date: number) {
    const day = new Date(date).getUTCDay();
    const hour = kind === "evening" ? EVENING_START_HOUR : DAILY_PEAK_HOURS[day];
    const endHour = kind === "evening" ? EVENING_END_HOUR : hour + 1;
    const startsAt = resolveLocalHour(date + hour * HOUR, timeZone);
    const endsAt = resolveLocalHour(date + endHour * HOUR, timeZone);
    return { kind, startsAt, endsAt, active: now >= startsAt && now < endsAt, day };
  }

  const current = windowOn(today);
  return now < current.endsAt ? current : windowOn(today + DAY);
}

export function compareMarketingWindows(left: MarketingPostingWindow, right: MarketingPostingWindow) {
  if (left.active !== right.active) return left.active ? -1 : 1;
  return left.active ? left.endsAt - right.endsAt : left.startsAt - right.startsAt;
}

export function getMarketingPostingWindow(now: number, timeZone: string, view: MarketingWindowView = "next"): MarketingPostingWindow {
  const today = getMarketingCalendarDay(now, timeZone);
  if (view !== "next") return getDailyWindow(now, today, timeZone, view);

  const peak = getDailyWindow(now, today, timeZone, "peak");
  const evening = getDailyWindow(now, today, timeZone, "evening");
  return compareMarketingWindows(peak, evening) <= 0 ? peak : evening;
}

export function formatMarketingCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  if (seconds < 60) return `${seconds}s`;

  const totalMinutes = Math.ceil(seconds / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(" ");
}
