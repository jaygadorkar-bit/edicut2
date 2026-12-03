import { useState } from "react";
import { Form, Link } from "react-router";
import { Select } from "../Select";
import {
  Bot,
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  FileSearch,
  Globe2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  GEO_AI_CRAWLERS,
  buildRobotsTxtWithGeo,
  evaluateGeoPageCitability,
  getDefaultGeoSettings,
  matchTargetPromptsToPages,
  type GeoAiCrawlerId,
  type GeoCrawlerPolicies,
  type GeoSettings,
} from "../../lib/geo";
import type { GeoTechnicalAuditResult } from "../../lib/geo-audit.server";
import { createSiteStructuredData, serializeJsonLd } from "../../lib/seo";
import type { SeoPageRecord } from "./SeoManagerPanel";

const cardClass = "neo-workspace__panel rounded-[20px] p-4 sm:p-5";
const fieldClass =
  "mt-1.5 min-h-11 w-full rounded-xl border border-[#d9e2eb] bg-white px-3 py-2.5 text-sm text-[#172838] outline-none transition focus-visible:border-[#7161df] focus-visible:ring-2 focus-visible:ring-[#7161df]/20 disabled:cursor-not-allowed disabled:bg-[#f3f6f9]";
const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#be1935] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#a9152d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#be1935] disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d9e2eb] bg-white px-3.5 py-2 text-sm font-bold text-[#34495d] transition hover:bg-[#f5f7fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7161df] disabled:cursor-not-allowed disabled:opacity-60";

const crawlerProbeLabels = {
  html: "HTML response",
  challenge: "Cloudflare challenge",
  "non-html": "Unexpected content type",
  "http-error": "Unexpected HTTP status",
  unreachable: "No response",
};

export type SeoGeoSectionProps = {
  pages: SeoPageRecord[];
  selectedPageId: string;
  onSelectPageId: (pageId: string) => void;
  geoSettings?: GeoSettings;
  geoAudit?: GeoTechnicalAuditResult | null;
  allowIndexing: boolean;
  isSubmitting: boolean;
};

function safeInternalPath(value: string) {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";
}

function resolvePageInputs(page: SeoPageRecord) {
  return {
    path: page.path,
    label: page.label,
    title: page.overrides.title ?? page.defaults.title,
    description: page.overrides.description ?? page.defaults.description,
    canonicalUrl: page.overrides.canonicalUrl ?? page.defaults.canonicalUrl,
    indexable: page.overrides.indexable ?? page.defaults.indexable,
    focusKeyword: page.overrides.focusKeyword ?? page.defaults.focusKeyword ?? "",
  };
}

export function SeoGeoSection({
  pages,
  selectedPageId,
  onSelectPageId,
  geoSettings,
  geoAudit,
  allowIndexing,
  isSubmitting,
}: SeoGeoSectionProps) {
  const activeSettings = geoSettings ?? getDefaultGeoSettings();
  const [crawlers, setCrawlers] = useState<GeoCrawlerPolicies>(activeSettings.crawlers);
  const [includeLlmsInRobots, setIncludeLlmsInRobots] = useState<boolean>(
    activeSettings.includeLlmsDirectiveInRobots,
  );
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const [brandSummary, setBrandSummary] = useState(activeSettings.entity.brandSummary);
  const [keyFactsText, setKeyFactsText] = useState(activeSettings.entity.keyFacts.join("\n"));
  const [knowsAboutText, setKnowsAboutText] = useState(activeSettings.entity.knowsAbout.join(", "));
  const [areaServed, setAreaServed] = useState(activeSettings.entity.areaServed);
  const [sameAsText, setSameAsText] = useState(activeSettings.entity.sameAs.join("\n"));
  const [targetPromptsText, setTargetPromptsText] = useState(activeSettings.entity.targetPrompts.join("\n"));

  const resolvedPages = pages.map(resolvePageInputs);
  const strategicPages = resolvedPages.filter(
    (item) =>
      !item.path.startsWith("/portfolio/video/") &&
      item.path !== "/privacy" &&
      item.path !== "/terms",
  );
  const scoredPages = strategicPages.length > 0 ? strategicPages : resolvedPages;
  const selectedRawPage = pages.find((item) => item.id === selectedPageId) ?? pages[0];
  const selectedPage = selectedRawPage ? resolvePageInputs(selectedRawPage) : undefined;

  const pageCitability = selectedPage ? evaluateGeoPageCitability(selectedPage) : null;
  const citabilityScores = scoredPages.map((item) => evaluateGeoPageCitability(item));
  const avgCitabilityScore = citabilityScores.length
    ? Math.round(citabilityScores.reduce((sum, item) => sum + item.score, 0) / citabilityScores.length)
    : 0;
  const richSchemaCount = citabilityScores.filter((item) => item.expectedSchemas.length >= 4).length;
  const allowedBotCount = GEO_AI_CRAWLERS.filter((bot) => crawlers[bot.id]).length;

  const parsedPrompts = targetPromptsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const promptCoverage = matchTargetPromptsToPages(parsedPrompts, resolvedPages);
  const strongPromptCount = promptCoverage.filter((item) => item.coverage === "strong").length;

  const previewRobotsTxt = buildRobotsTxtWithGeo({
    crawlingEnabled: allowIndexing,
    maintenanceModeEnabled: false,
    appUrl: "https://edicut.com",
    geoSettings: {
      crawlers,
      entity: activeSettings.entity,
      includeLlmsDirectiveInRobots: includeLlmsInRobots,
    },
  });

  const liveOrgJsonLd = serializeJsonLd(
    createSiteStructuredData("https://edicut.com", {
      brandSummary,
      knowsAbout: knowsAboutText
        .split(/[,\n]+/)
        .map((item) => item.trim())
        .filter(Boolean),
      areaServed,
      sameAs: sameAsText
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean),
    }),
  );

  const applyCrawlerPreset = (preset: "allow-all" | "search-only" | "block-all") => {
    const next = { ...crawlers };
    for (const bot of GEO_AI_CRAWLERS) {
      if (preset === "allow-all") next[bot.id] = true;
      else if (preset === "block-all") next[bot.id] = false;
      else next[bot.id] = bot.category === "search" || bot.category === "assistant";
    }
    setCrawlers(next);
  };

  const toggleCrawler = (id: GeoAiCrawlerId, checked: boolean) => {
    setCrawlers((current) => ({ ...current, [id]: checked }));
  };

  const handleCopy = async (label: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel((current) => (current === label ? null : current)), 2_000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <section className="space-y-5" aria-label="GEO Generative Engine Optimization">
      {/* Top KPI strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="neo-workspace__stat-card rounded-[17px] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="neo-workspace__eyebrow">GEO readiness</p>
              <p className="neo-workspace__stat-value mt-2">
                {geoAudit ? `${geoAudit.overallScore}/100` : `${avgCitabilityScore}/100`}
              </p>
            </div>
            <span className="neo-icon-badge neo-workspace__stat-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
              <Sparkles size={18} />
            </span>
          </div>
          <p className="neo-workspace__stat-hint mt-3">
            {geoAudit ? "Live 4-pillar GEO audit score" : "Catalog metadata citability average"}
          </p>
        </article>

        <article className="neo-workspace__stat-card rounded-[17px] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="neo-workspace__eyebrow">AI crawlers allowed</p>
              <p className="neo-workspace__stat-value mt-2">
                {allowedBotCount} / {GEO_AI_CRAWLERS.length}
              </p>
            </div>
            <span className="neo-icon-badge neo-workspace__stat-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
              <Bot size={18} />
            </span>
          </div>
          <p className="neo-workspace__stat-hint mt-3">
            {allowIndexing ? "Enforced in /robots.txt" : "Sitewide indexing currently disabled"}
          </p>
        </article>

        <article className="neo-workspace__stat-card rounded-[17px] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="neo-workspace__eyebrow">Rich entity pages</p>
              <p className="neo-workspace__stat-value mt-2">
                {richSchemaCount} / {scoredPages.length}
              </p>
            </div>
            <span className="neo-icon-badge neo-workspace__stat-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
              <ShieldCheck size={18} />
            </span>
          </div>
          <p className="neo-workspace__stat-hint mt-3">Pages publishing multi-entity Schema.org JSON-LD</p>
        </article>

        <article className="neo-workspace__stat-card rounded-[17px] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="neo-workspace__eyebrow">Prompt coverage</p>
              <p className="neo-workspace__stat-value mt-2">
                {strongPromptCount} / {promptCoverage.length}
              </p>
            </div>
            <span className="neo-icon-badge neo-workspace__stat-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" aria-hidden="true">
              <FileSearch size={18} />
            </span>
          </div>
          <p className="neo-workspace__stat-hint mt-3">Target AI prompts with strong page alignment</p>
        </article>
      </div>

      {/* Live GEO Audit Control & Results */}
      <section className={cardClass} aria-labelledby="geo-live-audit-title">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <div className="flex items-center gap-2">
              <Globe2 size={18} className="text-[#6557d8]" aria-hidden="true" />
              <h2 id="geo-live-audit-title" className="text-lg font-black text-[#172838]">
                Generative Engine Optimization (GEO) Live Audit
              </h2>
            </div>
            <p className="mt-1 text-sm leading-6 text-[#687583]">
              Inspect how ChatGPT Search, Perplexity, Claude, and Google Gemini read EdiCut’s live{" "}
              <code>/robots.txt</code>, <code>/llms.txt</code>, <code>/llms-full.txt</code>, Schema.org JSON-LD graphs, and answer-ready headings.
            </p>
          </div>
          <Form method="post">
            <input type="hidden" name="intent" value="run-geo-audit" />
            <button type="submit" className={primaryButtonClass} disabled={isSubmitting}>
              <RefreshCw size={15} aria-hidden="true" />
              {isSubmitting ? "Scanning…" : "Run live GEO audit"}
            </button>
          </Form>
        </div>

        {geoAudit ? (
          <div className="mt-5 space-y-5 border-t border-[#e8edf2] pt-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(
                [
                  { label: "AI Discovery (llms.txt)", value: geoAudit.pillars.aiDiscovery },
                  { label: "Search Bot Access (robots.txt)", value: geoAudit.pillars.botAccess },
                  { label: "Structured Entities (JSON-LD)", value: geoAudit.pillars.structuredData },
                  { label: "Answer Citability", value: geoAudit.pillars.citability },
                ] as const
              ).map((pillar) => (
                <div key={pillar.label} className="rounded-xl bg-[#f6f8fa] p-3.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#34495d]">
                    <span>{pillar.label}</span>
                    <span>{pillar.value}%</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#e2e8ef]">
                    <div
                      className={`h-full rounded-full ${
                        pillar.value >= 80 ? "bg-emerald-600" : pillar.value >= 55 ? "bg-amber-500" : "bg-red-600"
                      }`}
                      style={{ width: `${pillar.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-[#e5ebf1] bg-white p-4">
                <h3 className="text-sm font-black text-[#172838]">Live AI discovery endpoints</h3>
                <dl className="mt-3 space-y-2 text-xs text-[#34495d]">
                  <div className="flex justify-between gap-2">
                    <dt className="font-bold">/llms.txt</dt>
                    <dd>
                      HTTP {geoAudit.llmsTxt.status ?? "—"} · {geoAudit.llmsTxt.bytes.toLocaleString()} bytes ·{" "}
                      {geoAudit.llmsTxt.headingCount} sections · {geoAudit.llmsTxt.linkCount} links
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="font-bold">/llms-full.txt</dt>
                    <dd>
                      HTTP {geoAudit.llmsFullTxt.status ?? "—"} · {geoAudit.llmsFullTxt.bytes.toLocaleString()} bytes ·{" "}
                      {geoAudit.llmsFullTxt.headingCount} sections · {geoAudit.llmsFullTxt.linkCount} links
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-[#e5ebf1] bg-white p-4">
                <h3 className="text-sm font-black text-[#172838]">Homepage robots.txt permissions</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {geoAudit.crawlerAccess.map((bot) => (
                    <span
                      key={bot.id}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                        bot.ruleSource === "unreachable" ? "bg-[#f5f7fa] text-[#34495d]"
                          : bot.allowed ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
                      }`}
                    >
                      {bot.id}: {bot.ruleSource === "unreachable" ? "Unknown" : bot.allowed ? "Allowed" : "Blocked"}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#e5ebf1] bg-white p-4 lg:col-span-2">
                <h3 className="text-sm font-black text-[#172838]">Search crawler HTTP checks</h3>
                <p className="mt-1 text-xs leading-5 text-[#34495d]">
                  Simulated requests to <code className="break-all">{geoAudit.crawlerProbe.path}</code> use crawler user-agent strings. Actual providers may receive different responses based on their IP addresses.
                </p>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  {geoAudit.crawlerProbe.results.map((probe) => (
                    <div key={probe.id} className="flex flex-wrap items-baseline justify-between gap-x-2 rounded-lg bg-[#f5f7fa] px-3 py-2">
                      <dt className="break-all font-mono font-bold text-[#24384b]">{probe.id}</dt>
                      <dd className={probe.outcome === "html" ? "text-emerald-800" : "text-red-800"}>
                        {probe.status === null ? "" : `HTTP ${probe.status} · `}{crawlerProbeLabels[probe.outcome]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {geoAudit.pages.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-[#e5ebf1]">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[#e5ebf1] bg-[#f8fafc] uppercase tracking-wide text-[#738190]">
                    <tr>
                      <th className="px-3 py-2.5">Page</th>
                      <th className="px-3 py-2.5">HTTP</th>
                      <th className="px-3 py-2.5">JSON-LD types</th>
                      <th className="px-3 py-2.5">FAQ headings</th>
                      <th className="px-3 py-2.5">Words</th>
                      <th className="px-3 py-2.5 text-right">GEO score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1f5]">
                    {geoAudit.pages.map((row) => (
                      <tr key={row.path}>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#24384b]">{row.path}</td>
                        <td className="px-3 py-2.5">{row.status ?? "—"}</td>
                        <td className="px-3 py-2.5 text-[#5f6f7f]">
                          {row.schemaTypes.length ? row.schemaTypes.join(", ") : "None detected"}
                        </td>
                        <td className="px-3 py-2.5">{row.questionHeadings}</td>
                        <td className="px-3 py-2.5">{row.wordCount}</td>
                        <td className="px-3 py-2.5 text-right font-black text-[#172838]">{row.geoScore}/100</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {geoAudit.findings.length > 0 ? (
              <ul className="divide-y divide-[#e8edf2] rounded-xl border border-[#e5ebf1] bg-white px-4">
                {geoAudit.findings.map((finding) => (
                  <li key={finding.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#24384b]">
                        {finding.title}
                        {finding.pagePath ? <span className="ml-2 font-mono text-xs text-[#687583]">{finding.pagePath}</span> : null}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-[#687583]">{finding.detail}</p>
                      <p className="mt-1 text-xs leading-5 text-[#34495d]">
                        <strong>Recommended:</strong> {finding.recommendation}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                        finding.severity === "error"
                          ? "bg-red-50 text-red-800"
                          : finding.severity === "warning"
                            ? "bg-amber-50 text-amber-900"
                            : "bg-blue-50 text-blue-800"
                      }`}
                    >
                      {finding.severity}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
                All scanned endpoints and pages passed the live GEO readiness checks.
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-[#d3dde7] bg-[#f8fafc] px-4 py-4 text-sm text-[#687583]">
            Click <strong>Run live GEO audit</strong> to fetch the published site’s AI crawler rules, <code>llms.txt</code> endpoints, and Schema.org JSON-LD graphs.
          </p>
        )}
      </section>

      {/* Main 2-column configuration & inspector workspace */}
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,.95fr)]">
        {/* Left Column: Persisted Controls */}
        <div className="space-y-5">
          {/* 1. AI Crawler Access Matrix */}
          <section className={cardClass} aria-labelledby="geo-crawlers-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Bot size={18} className="text-[#be1935]" aria-hidden="true" />
                  <h2 id="geo-crawlers-title" className="text-lg font-black text-[#172838]">
                    AI Crawler Access Matrix
                  </h2>
                </div>
                <p className="mt-1 text-sm text-[#687583]">
                  Set <code>/robots.txt</code> preferences for AI search, user-initiated requests, and training.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCrawlerPreset("allow-all")}
                  className="rounded-lg border border-[#d9e2eb] bg-white px-2.5 py-1.5 text-xs font-bold text-[#34495d] hover:bg-[#f5f7fa]"
                >
                  Allow all
                </button>
                <button
                  type="button"
                  onClick={() => applyCrawlerPreset("search-only")}
                  className="rounded-lg border border-[#d9e2eb] bg-white px-2.5 py-1.5 text-xs font-bold text-[#34495d] hover:bg-[#f5f7fa]"
                >
                  Search &amp; citations only
                </button>
                <button
                  type="button"
                  onClick={() => applyCrawlerPreset("block-all")}
                  className="rounded-lg border border-[#d9e2eb] bg-white px-2.5 py-1.5 text-xs font-bold text-[#34495d] hover:bg-[#f5f7fa]"
                >
                  Block all
                </button>
              </div>
            </div>

            <Form method="post" className="mt-4 space-y-4">
              <input type="hidden" name="intent" value="save-geo-crawlers" />
              <div className="grid gap-2.5 sm:grid-cols-2">
                {GEO_AI_CRAWLERS.map((bot) => (
                  <label
                    key={bot.id}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#e4eaf0] bg-[#f8fafc] p-3 transition hover:border-[#cfd9e4]"
                  >
                    <input
                      type="checkbox"
                      name={`crawler:${bot.id}`}
                      checked={crawlers[bot.id]}
                      onChange={(event) => toggleCrawler(bot.id, event.currentTarget.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#6557d8]"
                      disabled={isSubmitting}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-black text-[#172838]">{bot.label}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-[#5f6f7f] ring-1 ring-[#e2e8ef]">
                          {bot.vendor} · {bot.category}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-4 text-[#687583]">{bot.description}</p>
                    </div>
                  </label>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-[#f6f8fa] p-3 text-sm font-bold text-[#34495d]">
                <input
                  type="checkbox"
                  name="includeLlmsDirectiveInRobots"
                  checked={includeLlmsInRobots}
                  onChange={(event) => setIncludeLlmsInRobots(event.currentTarget.checked)}
                  className="h-4 w-4 accent-[#6557d8]"
                  disabled={isSubmitting}
                />
                <span>
                  Advertise <code>/llms.txt</code> and <code>/llms-full.txt</code> references inside <code>/robots.txt</code>
                </span>
              </label>

              <details className="rounded-xl border border-[#e4eaf0] bg-[#f8fafc] p-3">
                <summary className="cursor-pointer text-xs font-bold text-[#34495d]">
                  Preview generated /robots.txt directives
                </summary>
                <pre className="mt-2.5 max-h-52 overflow-auto rounded-lg bg-[#172838] p-3 font-mono text-[11px] leading-5 text-[#e6edf5]">
                  {previewRobotsTxt}
                </pre>
              </details>

              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className={primaryButtonClass} disabled={isSubmitting}>
                  <Check size={15} aria-hidden="true" />
                  Save AI crawler policy
                </button>
                <a href="/robots.txt" target="_blank" rel="noopener noreferrer" className={secondaryButtonClass}>
                  Open /robots.txt <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
            </Form>
          </section>

          {/* 2. Brand Entity & Answer Capsule Profile */}
          <section className={cardClass} aria-labelledby="geo-entity-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-[#6557d8]" aria-hidden="true" />
                  <h2 id="geo-entity-title" className="text-lg font-black text-[#172838]">
                    Brand Entity &amp; Answer Capsule Profile
                  </h2>
                </div>
                <p className="mt-1 text-sm text-[#687583]">
                  Powers EdiCut’s live <code>Organization</code> JSON-LD graph and <code>/llms.txt</code> summary so AI models quote accurate brand facts.
                </p>
              </div>
            </div>

            <Form method="post" className="mt-4 space-y-4">
              <input type="hidden" name="intent" value="save-geo-entity" />
              <label className="block text-sm font-bold text-[#34495d]">
                Canonical brand summary (Answer Capsule)
                <textarea
                  name="brandSummary"
                  className={fieldClass}
                  rows={3}
                  maxLength={420}
                  value={brandSummary}
                  onChange={(event) => setBrandSummary(event.currentTarget.value)}
                  disabled={isSubmitting}
                />
                <span className="mt-1 block text-xs font-normal text-[#687583]">
                  {brandSummary.length} of 420 characters · Placed at the top of /llms.txt and Schema.org Organization description.
                </span>
              </label>

              <label className="block text-sm font-bold text-[#34495d]">
                Core differentiators &amp; verifiable facts (one per line)
                <textarea
                  name="keyFacts"
                  className={fieldClass}
                  rows={4}
                  value={keyFactsText}
                  onChange={(event) => setKeyFactsText(event.currentTarget.value)}
                  disabled={isSubmitting}
                />
                <span className="mt-1 block text-xs font-normal text-[#687583]">
                  Published as structured Key Facts inside /llms.txt and /llms-full.txt.
                </span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-[#34495d]">
                  Schema.org knowsAbout topics
                  <textarea
                    name="knowsAbout"
                    className={fieldClass}
                    rows={3}
                    value={knowsAboutText}
                    onChange={(event) => setKnowsAboutText(event.currentTarget.value)}
                    disabled={isSubmitting}
                  />
                  <span className="mt-1 block text-xs font-normal text-[#687583]">Comma or newline separated.</span>
                </label>

                <div className="space-y-3">
                  <label className="block text-sm font-bold text-[#34495d]">
                    Service region (areaServed)
                    <input
                      name="areaServed"
                      className={fieldClass}
                      maxLength={100}
                      value={areaServed}
                      onChange={(event) => setAreaServed(event.currentTarget.value)}
                      disabled={isSubmitting}
                    />
                  </label>
                  <label className="block text-sm font-bold text-[#34495d]">
                    Entity verification URLs (sameAs, HTTPS)
                    <textarea
                      name="sameAs"
                      className={fieldClass}
                      rows={3}
                      value={sameAsText}
                      onChange={(event) => setSameAsText(event.currentTarget.value)}
                      disabled={isSubmitting}
                    />
                  </label>
                </div>
              </div>

              <label className="block text-sm font-bold text-[#34495d]">
                Target AI search prompts to monitor (one per line)
                <textarea
                  name="targetPrompts"
                  className={fieldClass}
                  rows={4}
                  value={targetPromptsText}
                  onChange={(event) => setTargetPromptsText(event.currentTarget.value)}
                  disabled={isSubmitting}
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className={primaryButtonClass} disabled={isSubmitting}>
                  <Check size={15} aria-hidden="true" />
                  Save entity &amp; llms.txt profile
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy("jsonld", liveOrgJsonLd)}
                  className={secondaryButtonClass}
                >
                  <Copy size={14} aria-hidden="true" />
                  {copiedLabel === "jsonld" ? "Copied JSON-LD!" : "Copy Organization JSON-LD"}
                </button>
                <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className={secondaryButtonClass}>
                  Open /llms.txt <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
            </Form>
          </section>
        </div>

        {/* Right Column: Inspectors & Prompt Coverage */}
        <div className="space-y-5">
          {/* 1. Per-Page GEO Citability Inspector */}
          <section className={cardClass} aria-labelledby="geo-page-inspector-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSearch size={18} className="text-[#6557d8]" aria-hidden="true" />
                <h2 id="geo-page-inspector-title" className="text-lg font-black text-[#172838]">
                  Page GEO Citability Inspector
                </h2>
              </div>
              {pageCitability ? (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    pageCitability.grade === "strong"
                      ? "bg-emerald-50 text-emerald-800"
                      : pageCitability.grade === "moderate"
                        ? "bg-amber-50 text-amber-900"
                        : "bg-red-50 text-red-800"
                  }`}
                >
                  {pageCitability.score} / 100 · {pageCitability.grade}
                </span>
              ) : null}
            </div>

            {pages.length > 0 && selectedPage && pageCitability ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="geo-page-select" className="block text-xs font-bold uppercase tracking-wide text-[#5f6f7f]">
                    Inspect managed page
                  </label>
                  <Select
                    id="geo-page-select"
                    className={fieldClass}
                    value={selectedRawPage?.id ?? ""}
                    onChange={(event) => onSelectPageId(event.currentTarget.value)}
                  >
                    {pages.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label} · {item.path}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#5f6f7f]">Published Schema.org entities</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {pageCitability.expectedSchemas.map((schema) => (
                      <span
                        key={schema}
                        className="rounded-lg bg-[#eff0ff] px-2.5 py-1 font-mono text-[11px] font-bold text-[#5243c7]"
                      >
                        {schema}
                      </span>
                    ))}
                    <span
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        pageCitability.coveredInLlmsTxt
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {pageCitability.coveredInLlmsTxt ? "In /llms.txt" : "Sitemap only"}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#e2e8ef] bg-[#f8fafc] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#5f6f7f]">AI citation snippet preview</p>
                    <button
                      type="button"
                      onClick={() => handleCopy("citation", pageCitability.citationSnippet)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#5b4bce] hover:underline"
                    >
                      <Copy size={12} aria-hidden="true" />
                      {copiedLabel === "citation" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#24384b]">{pageCitability.citationSnippet}</p>
                </div>

                <ul className="divide-y divide-[#edf1f5]">
                  {pageCitability.checks.map((check) => (
                    <li key={check.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#24384b]">{check.label}</p>
                        <p className="mt-0.5 leading-5 text-[#687583]">{check.detail}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                          check.status === "pass"
                            ? "bg-emerald-50 text-emerald-700"
                            : check.status === "warn"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {check.status}
                      </span>
                    </li>
                  ))}
                </ul>

                {pageCitability.recommendations.length > 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                    <p className="flex items-center gap-1.5 font-bold">
                      <CircleAlert size={14} aria-hidden="true" />
                      GEO improvements for {selectedPage.path}
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-5">
                      {pageCitability.recommendations.map((rec) => (
                        <li key={rec}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#687583]">No managed public pages available to inspect.</p>
            )}
          </section>

          {/* 2. Target AI Prompt Coverage Mapper */}
          <section className={cardClass} aria-labelledby="geo-prompt-coverage-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="geo-prompt-coverage-title" className="text-lg font-black text-[#172838]">
                  Target Prompt Coverage Mapper
                </h2>
                <p className="mt-1 text-sm text-[#687583]">
                  Deterministic mapping of your target buyer prompts against indexable EdiCut pages.
                </p>
              </div>
              <span className="rounded-full bg-[#f1f5f8] px-3 py-1 text-xs font-bold text-[#5f6f7f]">
                {promptCoverage.length} prompts
              </span>
            </div>

            {promptCoverage.length > 0 ? (
              <ul className="mt-4 divide-y divide-[#e8edf2]">
                {promptCoverage.map((item) => (
                  <li key={item.prompt} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#24384b]">“{item.prompt}”</p>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                          item.coverage === "strong"
                            ? "bg-emerald-50 text-emerald-800"
                            : item.coverage === "partial"
                              ? "bg-amber-50 text-amber-900"
                              : "bg-red-50 text-red-800"
                        }`}
                      >
                        {item.coverage}
                      </span>
                    </div>
                    {item.matchedPages.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.matchedPages.map((match) => (
                          <Link
                            key={match.path}
                            to={safeInternalPath(match.path)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#f6f8fa] px-2.5 py-1 font-mono text-[11px] text-[#34495d] hover:bg-[#edf2f7]"
                          >
                            {match.path}
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-[#687583]">
                        No indexable page strongly matches this prompt yet — consider refining page metadata or adding an FAQ/guide.
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-[#687583]">
                Add target prompts in the Brand Entity Profile to map page coverage.
              </p>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
