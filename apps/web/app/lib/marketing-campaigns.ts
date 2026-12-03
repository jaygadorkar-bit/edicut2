import type { MARKETING_COUNTRIES } from "./marketing-time";

export type MarketingCountryFilter = "all" | typeof MARKETING_COUNTRIES[number]["code"];
type CountryCode = Exclude<MarketingCountryFilter, "all">;
const DAY = 86_400_000;

type CampaignDefinition = {
  id: string;
  name: string;
  date: (year: number) => number;
  audience: "all" | readonly CountryCode[];
  kind: "event" | "idea";
  prepDays: number;
  offer: string;
  post: string;
};

export type MarketingCampaign = Omit<CampaignDefinition, "date" | "prepDays"> & {
  date: number;
  prepDate: number;
  daysUntil: number;
};

const annualDate = (month: number, day: number) => (year: number) => Date.UTC(year, month - 1, day);

function nthWeekday(year: number, month: number, weekday: number, occurrence: number) {
  const first = Date.UTC(year, month - 1, 1);
  const offset = (weekday - new Date(first).getUTCDay() + 7) % 7;
  return first + (offset + 7 * (occurrence - 1)) * DAY;
}

// Gregorian Easter calculation documented by the U.S. Naval Observatory.
function westernEaster(year: number) {
  const century = Math.trunc(year / 100);
  const cycle = year % 19;
  const adjustment = Math.trunc((century - 17) / 25);
  const moon = (century - Math.trunc(century / 4) - Math.trunc((century - adjustment) / 3) + 19 * cycle + 15) % 30;
  const correction = Math.trunc(moon / 28) * (1 - Math.trunc(moon / 28) * Math.trunc(29 / (moon + 1)) * Math.trunc((21 - cycle) / 11));
  const correctedMoon = moon - correction;
  const weekday = (year + Math.trunc(year / 4) + correctedMoon + 2 - century + Math.trunc(century / 4)) % 7;
  const offset = correctedMoon - weekday;
  const month = 3 + Math.trunc((offset + 40) / 44);
  return Date.UTC(year, month - 1, offset + 28 - 31 * Math.trunc(month / 4));
}

const thanksgiving = (year: number) => nthWeekday(year, 11, 4, 4);

const CAMPAIGNS: readonly CampaignDefinition[] = [
  {
    id: "new-year", name: "New Year’s Day", date: annualDate(1, 1), audience: "all", kind: "event", prepDays: 14,
    offer: "Quote a January kickoff bundle with a first YouTube edit and a short-form cut from the same footage.",
    post: "Starting a channel or getting back to weekly uploads? Share your first two video ideas and we’ll map out the edits for January.",
  },
  {
    id: "valentines-day", name: "Valentine’s Day", date: annualDate(2, 14), audience: "all", kind: "event", prepDays: 10,
    offer: "Pitch a customer-story or product-demo Reel package for small brands promoting gifts or experiences.",
    post: "Have customer footage or a gift guide? We can turn it into a short Valentine’s campaign with captions and vertical exports.",
  },
  {
    id: "international-womens-day", name: "International Women’s Day", date: annualDate(3, 8), audience: "all", kind: "event", prepDays: 14,
    offer: "Plan a creator spotlight or interview series with participant permission, clear credit, and captioned clips.",
    post: "Which woman creator has helped you improve your work? Share her channel and a lesson you took from it.",
  },
  {
    id: "mothering-sunday", name: "Mothering Sunday", date: (year) => westernEaster(year) - 21 * DAY, audience: ["gb"], kind: "event", prepDays: 14,
    offer: "Quote a short gift-guide or customer-story video for U.K. brands preparing a Mother’s Day launch.",
    post: "Planning a U.K. Mother’s Day campaign? Send your product shots or interview footage for a main edit and social clips.",
  },
  {
    id: "st-patricks-day", name: "St. Patrick’s Day", date: annualDate(3, 17), audience: ["ie"], kind: "event", prepDays: 10,
    offer: "Offer event recap editing for Irish creators and businesses recording celebrations or interviews.",
    post: "Filming a St. Patrick’s Day event? Ask for a quote to turn your footage into a highlight Reel and a longer recap.",
  },
  {
    id: "easter", name: "Easter Sunday", date: westernEaster, audience: "all", kind: "event", prepDays: 14,
    offer: "Quote a short batch of seasonal product demos, tutorials, or holiday recap edits.",
    post: "Planning Easter content? Send your footage and publishing date so we can scope your main edit and social cutdowns.",
  },
  {
    id: "earth-day", name: "Earth Day", date: annualDate(4, 22), audience: "all", kind: "event", prepDays: 10,
    offer: "Run a repurposing campaign that turns existing recordings into captioned clips someone can publish again.",
    post: "Before you film again, check your archive. Which old video could answer a question your audience still asks today?",
  },
  {
    id: "may-creator-trial", name: "May creator trial", date: annualDate(5, 1), audience: "all", kind: "idea", prepDays: 7,
    offer: "Invite new clients to try one paid edit with agreed scope before committing to a monthly package.",
    post: "Curious what an editor could do with your footage? Start with one video and review the cut before planning a monthly batch.",
  },
  {
    id: "mothers-day", name: "Mother’s Day", date: (year) => nthWeekday(year, 5, 0, 2), audience: ["us", "ca", "au", "nz"], kind: "event", prepDays: 14,
    offer: "Pitch captioned gift-guide clips or an interview-led piece for creators and shops with a Mother’s Day campaign.",
    post: "Putting together a Mother’s Day gift guide or interview? We can edit the main video and quote short cuts for social.",
  },
  {
    id: "june-batch", name: "June content batch", date: annualDate(6, 15), audience: "all", kind: "idea", prepDays: 10,
    offer: "Offer a batch quote for an episode and its short-form clips so publishing stays consistent during a busy month.",
    post: "Got one good recording and a thin posting calendar? Send the recording and we’ll suggest which moments could stand on their own.",
  },
  {
    id: "canada-day", name: "Canada Day", date: annualDate(7, 1), audience: ["ca"], kind: "event", prepDays: 10,
    offer: "Scope a local-business profile or an event highlight package for Canadian creators and community organizers.",
    post: "Recording a Canada Day event or a local business story? Share your rough footage and we’ll quote a short recap.",
  },
  {
    id: "independence-day", name: "U.S. Independence Day", date: annualDate(7, 4), audience: ["us"], kind: "event", prepDays: 14,
    offer: "Offer product-demo or event-highlight edits for U.S. teams planning a Fourth of July release.",
    post: "If your Fourth of July footage needs to become a Reel, ad, or event recap, send your brief and target release date.",
  },
  {
    id: "midyear-reset", name: "Midyear content reset", date: annualDate(7, 15), audience: "all", kind: "idea", prepDays: 7,
    offer: "Ask prospects to bring their best six months of content, then quote edits for the formats they want to repeat.",
    post: "Which upload earned the best comments this year? Let’s use what worked to plan your next batch of videos.",
  },
  {
    id: "singapore-national-day", name: "Singapore National Day", date: annualDate(8, 9), audience: ["sg"], kind: "event", prepDays: 14,
    offer: "Pitch a local-business founder profile or community-event recap for Singapore audiences.",
    post: "Sharing a Singapore business story this National Day? We can shape the interview and event footage into a captioned recap.",
  },
  {
    id: "august-backlog", name: "August footage backlog", date: annualDate(8, 15), audience: "all", kind: "idea", prepDays: 7,
    offer: "Offer a quote to clear a queue of filmed episodes or unfinished shorts, with a shared delivery schedule.",
    post: "How many videos are sitting unedited right now? Tell us what’s filmed and we’ll help prioritize what to publish first.",
  },
  {
    id: "september-publishing", name: "September publishing reset", date: annualDate(9, 1), audience: "all", kind: "idea", prepDays: 14,
    offer: "Pitch a recurring editing package for creators returning to a regular upload schedule, with the first batch scheduled upfront.",
    post: "Getting back to weekly uploads? Share your expected video count and we’ll recommend an editing scope for September.",
  },
  {
    id: "halloween", name: "Halloween", date: annualDate(10, 31), audience: "all", kind: "event", prepDays: 14,
    offer: "Quote a short-form Halloween campaign with a themed product demo, captions, and alternate hooks.",
    post: "Have a Halloween product, tutorial, or event to promote? Send your footage and we can turn it into a short seasonal edit.",
  },
  {
    id: "black-friday", name: "Black Friday", date: (year) => thanksgiving(year) + DAY, audience: "all", kind: "event", prepDays: 21,
    offer: "Quote a Black Friday bundle with a main product demo and short paid-social cuts. If you choose a discount, specify the amount, eligible edits, and offer end date.",
    post: "Selling something on Black Friday? Send your product footage and offer dates so we can quote a main promo and short versions for social.",
  },
  {
    id: "cyber-monday", name: "Cyber Monday", date: (year) => thanksgiving(year) + 4 * DAY, audience: "all", kind: "event", prepDays: 14,
    offer: "Quote a deadline-day cutdown from existing sale footage, with the offer and end date readable on mobile.",
    post: "Need a Cyber Monday reminder from footage you already shot? Send your best clips and exact offer deadline for a short-edit quote.",
  },
  {
    id: "christmas", name: "Christmas Day", date: annualDate(12, 25), audience: "all", kind: "event", prepDays: 14,
    offer: "Quote a December editing batch for gift guides, holiday ads, or year-end recaps. Agree on the footage deadline before promising delivery.",
    post: "Filming a gift guide or a holiday recap? Share your footage deadline and we’ll help plan the edits before Christmas.",
  },
  {
    id: "boxing-day", name: "Boxing Day", date: annualDate(12, 26), audience: ["gb", "ca", "au", "nz"], kind: "event", prepDays: 14,
    offer: "Offer a post-Christmas repurposing package for sale reminders, product clips, or holiday recap footage.",
    post: "Still have unused holiday footage? We can quote short edits for a Boxing Day sale or a post-holiday recap.",
  },
];

export function getMarketingCampaignCalendar(today: number, country: MarketingCountryFilter) {
  const current = new Date(today);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth();
  const end = Date.UTC(year + 1, month, current.getUTCDate());
  const starts = Array.from({ length: 14 }, (_, offset) => Date.UTC(year, month + offset, 1));
  const events = [year, year + 1].flatMap((eventYear) => CAMPAIGNS.flatMap((campaign) => {
    if (country !== "all" && campaign.audience !== "all" && !campaign.audience.includes(country)) return [];
    const { date: getDate, prepDays, ...info } = campaign;
    const date = getDate(eventYear);
    if (date < today || date >= end) return [];
    return [{ ...info, date, prepDate: date - prepDays * DAY, daysUntil: (date - today) / DAY }];
  })).sort((left, right) => left.date - right.date);

  return starts.filter((start) => start < end).map((start, index) => ({
    start,
    events: events.filter((event) => event.date >= start && event.date < starts[index + 1]),
  }));
}
