# EdiCut SEO release — 14 November 2026

Live: https://edicut.com

The release covers all 27 canonical public pages in the current sitemap, targeting global English-speaking creators. Account, checkout, admin, authentication, and form-only utility routes retain their existing noindex policy. The separately hosted `computer.edicut.com` was inspected only in the domain-level Search Console examples and was not changed.

## Changes

| Area | Files | Result |
| --- | --- | --- |
| Shared metadata and identity | `apps/web/app/lib/seo.ts`, `seo.test.ts`, `apps/web/app/root.tsx` | Canonical-aligned WebPage/CollectionPage/ContactPage/AboutPage entities, supported large-image/video preview directives, and consistent Organization/WebSite identity on indexable public pages. Known official profiles and the existing brand logo identify the organization. Private, staging, error, and canonical-alias pages do not gain public page entities. |
| Packages | `apps/web/app/lib/package-seo.ts`, `package-seo.test.ts`, `apps/web/app/routes/package.tsx` | Unique scope-aware snippets, descriptive headings, dynamically priced Service/Offer data, accurate monthly price units, breadcrumbs, and the actual shared promo video. No invented reviews or availability. |
| Shared video configuration | `apps/web/app/lib/package-promo.ts`, `apps/web/app/components/site/PackagePromoVideo.tsx` | One source of truth for player and VideoObject URLs, poster, duration, and original upload date. Existing native 720p footage, voiceover, music, captions, and outro are unchanged. |
| Monthly capacity consistency | `apps/web/app/lib/pricing.server.ts`, `pricing.server.test.ts` | Superseded saved video quotas are replaced with the same estimates shown by the capacity facts and metadata. Pro now consistently displays 8–12 estimated videos/month, as confirmed by the owner. Regression coverage verifies repeated normalization and preservation of saved prices and custom feature text. |
| Public content and links | `apps/web/app/routes/services.tsx`, `service.tsx`, `contact.tsx`, `portfolio.tsx` | Distinct directory/contact/reference intent; clear provenance for third-party reference examples; links from the portfolio to five service pages and from service pages to relevant existing guides. Related-guide summaries load on the server so service pages do not import full article bodies into their client bundle. |
| Canonical redirects and errors | `apps/web/workers/site-redirects.ts`, `site-redirects.test.ts`, `security-headers.ts`, `security-headers.test.ts` | Public GET/HEAD slash aliases redirect with 308 and retain queries. API/private/file/POST handling is preserved. HTML 404 responses use noindex and no-store headers. |
| Ongoing verification | `apps/web/scripts/validate-prerendered-seo.mjs`, `audit-public-seo.mjs`, `apps/web/package.json` | Build checks validate schema, canonical/title alignment, metadata uniqueness, crawlable incoming links, and package/player consistency. The live audit crawls the actual sitemap with bounded requests and checks pages, content links, assets, redirects, 404s, and sign-in exclusion. |

Earlier unrelated working-tree edits were preserved. No new database migration, credential change, or manual pricing data update was performed.

## Verification

- `corepack pnpm test`: **1,585 passed, 24 skipped**; 177 test files passed, two skipped.
- `corepack pnpm typecheck`: all workspace checks passed.
- Focused capacity/checkout/package SEO regression run: **77 passed**.
- `corepack pnpm run build:cloudflare` from `apps/web`: passed, including enhanced SEO checks for **27** prerendered public pages.
- `wrangler deploy --dry-run --profile edicut-production`: passed with the existing production configuration.
- `wrangler deploy --profile edicut-production`: succeeded. Verified account `f2c46bb116722bcb7dc4be44e500154b`, Worker `edicut-web`, production routes `edicut.com/*` and `www.edicut.com/*`, branch `main`, base commit `c022097abd3d0223f7cd5bf766860ee1afec2c67`.
- Final production version: **`f0ea6dc5-41c0-4906-bb43-855a4fa857aa`**, 100% traffic. Initial SEO version was `e205126d-6487-491f-8789-77fd7eb8ac66`; prior release was `f08051a7-c92d-43fd-88a6-0f71d5cffacd`.
- `corepack pnpm --filter @edicut/web seo:audit`: **27/27 pages, 12 assets, zero findings** in the automated audit's scope. The baseline had four slash/error-header findings, now resolved.
- `/health`: HTTP 200, database connected. Live Pro HTML contains the 8–12 estimate and no stale “4 videos monthly” feature. Browser verification confirms the corrected heading, canonical, six expected schema types, and no captured console errors.
- Local mobile review at 390px covered contact, portfolio, and Pro page typography and the related-guide navigation. Temporary viewport overrides were reset.
- Google Search Console's live Pro inspection reported **URL available to Google**, **page can be indexed**, **one valid breadcrumb**, and **one valid video**. Its indexing request was accepted into the priority crawl queue. The existing sitemap already reported Success and 27 discovered pages.
- The keyword map was validated as 27 rows with six CSV columns per row.

## Evidence and reuse

- `live-audit.before.json`, `baseline.log`: pre-release comparison.
- `live-audit.json`, `release-check.json`: final production checks.
- `google-indexing-requested.jpg`: Google crawl request confirmation; `pro-package-live.jpg`: final visible Pro copy.
- `seo-audit.md`: findings, dated Search Console baseline, and 30/60/90-day priorities.
- `keyword-map.csv`: page-by-page primary intent and supporting terms.
- Detailed build, type-check, test, dry-run, deployment, and version logs are in the parent artifacts directory with the prefix `seo-2026-11-14-`.

To rerun the current-site audit from the repository root:

```powershell
corepack pnpm --filter @edicut/web seo:audit
```

## Remaining limits and next priorities

Google's live availability and valid markup do not establish that a URL is indexed, eligible for every search feature, or ranking on page one. The promo is supplementary to a pricing page; valid video data does not guarantee a video search appearance. The Pro request is queued for Google to process. See [Google Search Essentials](https://developers.google.com/search/docs/essentials) and [video indexing guidance](https://developers.google.com/search/docs/appearance/video).

The observed query sample is mostly branded; generic service phrases had low average positions. The next substantive work is permissioned EdiCut-produced examples, documented case studies, verifiable team information, and relevant earned mentions/links. The current portfolio correctly labels credited references. Adding real evidence requires the business owner's actual material, not fabricated claims.

Core Web Vitals could not be established from field data, and the official PageSpeed API returned HTTP 429 for its shared quota. No performance score is claimed. Retry a representative mobile/desktop performance audit when that external limit permits, and review Search Console data over consistent date windows as outlined in the audit. Signed-in customer and payment workflows were not exercised against production.
