import { useMemo, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { Select } from "../Select";
import { getMarketingCampaignCalendar, type MarketingCampaign, type MarketingCountryFilter } from "../../lib/marketing-campaigns";
import { MARKETING_COUNTRIES, getMarketingCalendarDay } from "../../lib/marketing-time";
import "../../styles/admin-marketing-campaigns.css";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const fullDateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "long" });

function dateValue(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function audienceLabel(audience: MarketingCampaign["audience"]) {
  if (audience === "all") return "All countries";
  return MARKETING_COUNTRIES.filter(({ code }) => audience.includes(code)).map(({ country }) => country).join(", ");
}

export function MarketingCampaignCalendar({ now, timeZone, country, countryControl }: {
  now: number;
  timeZone: string;
  country: MarketingCountryFilter;
  countryControl: ReactNode;
}) {
  const [monthFilter, setMonthFilter] = useState("all");
  const [copyFeedback, setCopyFeedback] = useState<{ id: string; date: number; error: boolean } | null>(null);
  const today = getMarketingCalendarDay(now, timeZone);
  const months = useMemo(() => getMarketingCampaignCalendar(today, country), [today, country]);
  const monthsWithCampaigns = months.filter(({ events }) => events.length > 0);
  const selectedMonth = monthsWithCampaigns.find(({ start }) => String(start) === monthFilter);
  const visibleMonths = selectedMonth ? [selectedMonth] : monthsWithCampaigns;

  async function copyBrief(event: MarketingCampaign) {
    try {
      await navigator.clipboard.writeText([
        event.name,
        `${event.kind === "idea" ? "Suggested campaign date" : "Event date"} — ${fullDateLabel.format(event.date)}`,
        `Start prep — ${fullDateLabel.format(event.prepDate)}`,
        `Audience — ${country === "all" ? audienceLabel(event.audience) : audienceLabel([country])}`,
        `Offer idea — ${event.offer}`,
        `Post starter — ${event.post}`,
      ].join("\n\n"));
      setCopyFeedback({ id: event.id, date: event.date, error: false });
    } catch {
      setCopyFeedback({ id: event.id, date: event.date, error: true });
    }
  }

  return (
    <section className="neo-workspace__panel marketing-campaigns" aria-labelledby="marketing-campaigns-title">
      <header className="marketing-campaigns__header">
        <div>
          <h3 id="marketing-campaigns-title">Campaign calendar</h3>
          <p>Offer ideas and prep dates for the next 12 months.</p>
        </div>
        <div className="marketing-campaigns__filters">
          {countryControl}
          <div className="marketing-time__country">
            <label id="marketing-campaign-month-label" htmlFor="marketing-campaign-month">Month</label>
            <Select id="marketing-campaign-month" aria-labelledby="marketing-campaign-month-label" className="marketing-time__select" value={selectedMonth ? monthFilter : "all"} onChange={(event) => setMonthFilter(event.currentTarget.value)}>
              <option value="all">Next 12 months</option>
              {monthsWithCampaigns.map(({ start }) => <option key={start} value={start}>{monthLabel.format(start)}</option>)}
            </Select>
          </div>
        </div>
      </header>

      {visibleMonths.map(({ start, events }) => (
        <section className="marketing-campaigns__month" key={start} aria-label={monthLabel.format(start)}>
          <h4>{monthLabel.format(start)}</h4>
          <ul className="marketing-campaigns__events" role="list">
            {events.map((event) => (
              <li className="marketing-campaigns__event" key={event.id}>
                <div className="marketing-campaigns__date">
                  <time dateTime={dateValue(event.date)}>{dateLabel.format(event.date)}</time>
                  <span>{event.kind === "idea" ? "Suggested date" : event.daysUntil === 0 ? "Today" : `In ${event.daysUntil} ${event.daysUntil === 1 ? "day" : "days"}`}</span>
                </div>
                <div className="marketing-campaigns__brief">
                  <h5>{event.name}</h5>
                  <p className="marketing-campaigns__meta">
                    {audienceLabel(event.audience)} · Prep from <time dateTime={dateValue(event.prepDate)}>{dateLabel.format(event.prepDate)}</time>
                  </p>
                  <p className="marketing-campaigns__offer">{event.offer}</p>
                  <details className="marketing-campaigns__post">
                    <summary>Post starter</summary>
                    <p>{event.post}</p>
                  </details>
                </div>
                <div className="marketing-campaigns__action">
                  <button type="button" className="marketing-campaigns__copy" aria-label={`Copy campaign brief for ${event.name}`} onClick={() => void copyBrief(event)}>
                    <Copy size={15} aria-hidden="true" /> Copy brief
                  </button>
                  {copyFeedback?.id === event.id && copyFeedback.date === event.date ? (
                    <p role="status" className="marketing-campaigns__feedback">{copyFeedback.error ? "Clipboard unavailable. Select and copy the brief text." : "Brief copied."}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
