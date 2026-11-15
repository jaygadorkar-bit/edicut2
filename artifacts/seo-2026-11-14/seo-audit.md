# EdiCut organic search audit and action plan

**Prepared:** 2026-11-14  
**Scope:** English-language public pages for a video-editing service serving creators.  
**Evidence:** repository routes, public-page/service/blog/package source data, plus the Google Search Console observations supplied for this audit.  
**Limit:** This is a content and discovery review, not a guarantee of rankings, traffic, sales, or indexation. Search Console data is a dated snapshot, not a live ranking check.

## Executive assessment

EdiCut has a useful base for organic search: five service detail pages, six editorial articles with declared primary topics, configurable package pages, a service directory, a FAQ, and crawl controls that generate `robots.txt` and a sitemap. The content can serve distinct intents when each URL stays focused: discover services, evaluate one specific format, compare package scope, research hiring, or get editing advice.

The main content risk is overlap among broad YouTube editor/service pages. The other substantial constraint is evidence: the current portfolio consists of credited references, not EdiCut-produced case studies. Do not imply that reference work was performed by EdiCut or fabricate client results, reviews, staff credentials, or outcomes. The strongest long-term improvement is to publish permissioned first-party examples and verifiable team/process information as they become available.

The supplied GSC snapshot is brand-dominated. It shows limited nonbrand visibility for service queries at low average positions, but it does not support a claim that the site has no nonbrand impressions, or that any rank is current. The supplied domain-wide index coverage also mixes `edicut.com` with `computer.edicut.com`; it should not be treated as a main-site index count.

## Search Console evidence supplied

### Main-site performance snapshot

GSC view filtered to URLs containing `https://edicut.com/`, selected roughly three months from 2026-09-30 through 2026-11-10:

| Measure | Observed |
| --- | ---: |
| Clicks | 7 |
| Impressions | 1.89K |
| CTR | 0.4% |
| Average position | 6.9 |

The query `edicut` accounted for 4 clicks, 1,679 impressions, and average position 4.0, so this aggregate is mostly branded. Supplied nonbrand examples were:

| Query | Clicks | Impressions | Average position |
| --- | ---: | ---: | ---: |
| short form video editing service | 0 | 39 | 81.9 |
| youtube video editing service | 0 | 6 | 90.3 |
| youtube video editing services | 0 | 4 | 75.3 |
| short form video editor | 0 | 4 | 75.8 |
| podcast video editing service | 0 | 4 | 88.8 |

These are signals for relevance and coverage work, not reliable forecasts: the sample is small, query data is incomplete by design, and average position varies by date, device, location, and result treatment. Use GSC page/query exports over a consistent date window to assess changes.

### Index coverage snapshot

The supplied domain-level GSC report showed 357 indexed and 260 excluded URLs. The property includes `computer.edicut.com`, and a sample of 201 crawled-excluded URLs was dominated by that other host. Those totals cannot be attributed to the public marketing site without a host-filtered URL inspection/export.

For the submitted sitemap filter, the supplied report showed **one** URL in “Crawled – currently not indexed”: `/pricing/creator-plus`, last crawled 2026-09-15; the report was updated 2026-11-09. This does not establish the indexing status of the other sitemap URLs. Recheck the exact URL and inspect its rendered canonical/content before drawing a cause.

### Performance data availability

No Chrome UX Report/Core Web Vitals field data was supplied. PageSpeed Insights API verification was blocked by HTTP 429 quota responses. Therefore this audit makes no field-performance claim; retry later or use Search Console’s Core Web Vitals report and representative mobile/desktop lab runs.

## Current content and architecture

- `apps/web/app/routes.ts` defines public marketing routes and dynamic service, package, and blog routes.
- `apps/web/app/lib/public-pages.ts` lists 21 fixed public paths (home, hire page, services directory and five service pages, pricing, portfolio, FAQ, contact, privacy, terms, blog and six articles). The sitemap adds six public package URLs, for **27 known paths** at the current catalog size.
- `apps/web/app/lib/services.ts` has five purpose-specific pages: YouTube editing, podcast video editing, short-form editing, gaming editing, and YouTube thumbnail design. They contain audience, scope, preparation, process, questions, and related-service references.
- `apps/web/app/lib/blog.ts` has six articles with explicit `primaryKeyword`, unique title/description data, FAQs, and contextual links. Existing topics include choosing a YouTube editing service, a brief checklist, Shorts repurposing, EdiCut’s service proposition, audience retention, and video podcast editing.
- `apps/web/app/lib/subscriptions.ts` currently names six catalog packages: Essential, Pro, Max, Short-form Video, Creator Video, and Feature Video. Public display is configurable; prices and potentially other package details should stay dynamic and must not be copied into static SEO text.
- The portfolio states that displayed examples are credited references. Recent content work makes the provenance clear, points to service details, and adds links from each service page to relevant existing guides. The `/services` directory and `/contact` copy also now have distinct roles; `/why-hire-us` retains hire/comparison intent.
- `apps/web/app/routes/sitemap.ts` builds sitemap URLs from the fixed public list plus currently public packages and filters configured nonindexable pages, canonicals, and redirect sources. `robots.txt` and sitemap availability depend on environment/indexing settings.

### Content strengths

- Format-specific service pages are more useful than a thin keyword doorway: they explain preparation, expected deliverables, and review stages.
- Articles address practical creator questions and link readers to relevant commercial pages.
- The portfolio copy avoids passing third-party reference work off as in-house work.
- Package data is dynamic, which avoids stale hardcoded prices.

### Main content opportunities

1. Build distinct first-party evidence when available: permissioned before/after or source-to-final examples, the brief and constraints, the EdiCut contribution, and an accurate outcome only when documented. Until then, keep references labeled as references.
2. Keep the YouTube service page transactional, `/why-hire-us` about hiring/studio comparison, `/services` a format directory, and blog articles informational. Avoid repeating a generic “hire a YouTube editor” pitch on every page.
3. Add useful cross-links in both directions: articles to the service matching the article’s subject, and service pages to relevant guides. The current scoped changes cover service-to-guide and portfolio-to-service links; next verify the blog index/cards and article CTAs link back to matching services.
4. Ensure every package URL has genuinely distinct visible scope (audience, capacity/deliverables, and what affects fit) using the configured data. Do not generate six pages that differ only by package name or price. Assess `/pricing/creator-plus` for indexability after verifying canonical, rendered content, and internal links.
5. Keep internal anchors descriptive and natural. Service directory cards, related services, pricing links, and contact links should help visitors understand the destination, without repetitive exact-match anchors everywhere.

## Prioritized follow-up

### P0 — Confirm crawl and canonical signals

- **Owner:** engineering. Verify final deployment output for 200 status, canonical URLs, indexability, sitemap inclusion, and robots policy on all 27 paths. Confirm environment settings permit indexing on production only.
- **Current implementation:** sitemap/robots routes and page-level SEO helpers exist. The sitemap logic filters configured canonical overrides and redirect sources. A separate technical pass is addressing trailing-slash redirects and error headers.
- **Measure:** all expected canonical public URLs return the intended status; sitemap contains only intended canonical/indexable URLs; no redirect chains; production `robots.txt` references the correct sitemap. Recheck the `/pricing/creator-plus` inspection explicitly.

### P1 — Strengthen evidence and service intent

- **Owner:** marketing/editorial + service owner. Publish first-party examples only with permission and clear attribution. Add editor/team biography details only after fact-checking. Add content that helps a creator choose the service or package, rather than unsupported claims of performance.
- **Measure:** maintain an inventory of verified examples and permissions; track which format pages gain relevant nonbrand impressions and qualified contact visits in GSC/analytics. Do not set a rank guarantee.

### P1 — Improve page-to-page relevance

- **Owner:** content/engineering. Review the 27-row map in `keyword-map.csv`. Confirm the blog index and article templates link to relevant service pages; confirm relevant services link to guides. Keep service detail pages aligned to one format and route broad queries to `/services` or `/`.
- **Measure:** crawl the public site and check each important page has at least one relevant incoming internal link and one clear next step; verify no broken internal links and no accidental duplicate title/H1 patterns.

### P2 — Package page quality and index decision

- **Owner:** product marketing. Review all six live package pages using current configured content. Improve unique explanation of fit and scope where actual data supports it. For any page too similar or too sparse, improve it or intentionally set it nonindexable through existing SEO controls; do not depend on price changes as unique content.
- **Measure:** review indexed status and impressions for each package path separately after content/canonical verification. In particular, compare `/pricing/creator-plus` URL Inspection before and after meaningful content/internal-link changes.

### P2 — Earn relevant authority

- **Owner:** business/editorial. Pursue genuine creator, production, and software-community mentions through useful expert contributions and partner resources. Avoid paid-link schemes, bulk directory submissions, or manufactured testimonials.
- **Measure:** log referring domains and referral visits, review link relevance and landing pages quarterly, and disavow nothing without a reviewed reason.

### P3 — Performance and experience baseline

- **Owner:** engineering. Retry PageSpeed after API quota reset and inspect CrUX/Search Console field data when available. Check representative mobile/desktop routes including home, one service, pricing, and one long article.
- **Measure:** record lab metrics and field status by URL group; prioritize reproducible layout shift, slow hero rendering, or interaction issues. No performance defect is confirmed by the evidence in this report.

## 30 / 60 / 90 day operating plan

| Timing | Work | Review signal |
| --- | --- | --- |
| Days 0–30 | Complete the P0 technical verification; capture a GSC baseline by URL and nonbrand query for the fixed 3-month window; inspect all package pages; repair any broken internal links found. | Canonical/indexability/sitemap checklist; `/pricing/creator-plus` URL Inspection; export baseline clicks, impressions, CTR, and position by page/query. |
| Days 31–60 | Refine the pages with clear impressions but weak query relevance/CTR; add or improve package differentiation only from current facts; publish one permissioned first-party example if evidence and approval exist. | Compare page/query exports against baseline with the same date window; inspect whether queries match page intent; monitor qualified contact starts, not just traffic. |
| Days 61–90 | Review which service/article clusters earn relevant impressions; improve internal links and content gaps; pursue a small number of relevant editorial/partner mentions; repeat technical and mobile checks. | Report changes by page and query with dates, device/country filters, and sample size. Separate branded from nonbrand and avoid causal claims without evidence. |

The timeline is an operating cadence, not a promise that rankings or leads will improve within 90 days.

## Keyword map and ownership

The complete 27-path, page-by-page map is in [`keyword-map.csv`](keyword-map.csv). Keyword phrases are intent assignments based on the actual route and current content, not search-volume claims. The supplied GSC nonbrand queries support monitoring editing-service terms but are too sparse to establish demand estimates. Avoid creating additional near-duplicate pages solely to target singular/plural or word-order variants.

## Work status for handoff

### Content changes completed in this workstream

- Service directory positioning, contact-page intent, and portfolio title/provenance were clarified.
- The portfolio now links to the five service details.
- Each of the five service pages now links to relevant guides drawn from the six existing articles.
- Existing first-party evidence limitations are stated accurately; no results, customer reviews, or credentials were invented.

### Completed release and validation

The SEO changes are deployed to https://edicut.com. Shared page metadata, public organization/site identity, all-package Service/Offer/Breadcrumb/VideoObject data, preview permissions, internal links, slash redirects, and HTML 404 headers are implemented. The package player and video schema use the same asset configuration. Monthly capacity copy now follows the existing capacity model, including the owner's confirmed Pro estimate of 8–12 videos per month, instead of the stale saved four-video feature. Prices were preserved.

The final full suite passed 1,585 tests (24 skipped), workspace type checks passed, and the production build validated all 27 prerendered pages. The final live crawl checked all 27 sitemap pages and 12 assets with zero findings within its scope, resolving the four baseline URL/header findings. Database health is connected. Production version `f0ea6dc5-41c0-4906-bb43-855a4fa857aa` receives 100% of traffic.

Google Search Console's live inspection of `/pricing/creator-plus` reported that the URL is available to Google, can be indexed, and has one valid breadcrumb item and one valid video item. Google accepted the indexing request into its priority crawl queue. This is a crawl request, not confirmation of indexing or any ranking. The existing sitemap submission was already successful with 27 discovered URLs; it was preserved.

See `release.md` for changed files, commands, evidence, and remaining limitations; `live-audit.json` contains the final automated results and `keyword-map.csv` covers all 27 pages. The first-party proof/authority and performance measurement recommendations above remain open business and monitoring work. No first-page ranking outcome is claimed.
