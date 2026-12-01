# Production deployment — 2026-11-15

Deployed all current application changes from main (base commit 43d4f5d) to https://edicut.com and https://www.edicut.com.

- Cloudflare account: f2c46bb116722bcb7dc4be44e500154b
- Profile: edicut-production; Worker: edicut-web; environment: production
- Final version: 26d19711-eba6-4fac-a488-d9d1f8974670, verified at 100% traffic
- Pre-release version: 3a5db105-bb05-49fc-84ae-3483a2437fef

## Changes

Removed channel-name labels from homepage and full portfolio cards in apps/web/app/components/site/Marketing.tsx. Preserved reference attribution and image text alternatives. Added a collapsible directory in apps/web/app/routes/portfolio.tsx linking all 39 video detail pages, including categories initially hidden behind tabs. Corrected the monthly pricing catalog classification and added video-page schema requirements in apps/web/scripts/audit-public-seo.mjs.

Included the pending portfolio media, video pages, styles, route registration, metadata, sitemap, and corresponding tests in these files:

- apps/web/app/lib/portfolio-cloudinary-assets.ts
- apps/web/app/lib/portfolio-demo.ts
- apps/web/app/lib/portfolio-loop.test.ts
- apps/web/app/lib/portfolio.server.ts
- apps/web/app/lib/portfolio.server.test.ts
- apps/web/app/lib/portfolio-video-seo.ts
- apps/web/app/lib/portfolio-video-seo.test.ts
- apps/web/app/lib/seo-admin.server.ts
- apps/web/app/lib/seo-admin.server.test.ts
- apps/web/app/lib/seo-audit.server.ts
- apps/web/app/lib/seo-audit.server.test.ts
- apps/web/app/lib/seo.ts
- apps/web/app/lib/seo.test.ts
- apps/web/app/routes.ts
- apps/web/app/routes/portfolio-video.tsx
- apps/web/app/routes/sitemap.ts
- apps/web/app/routes/sitemap.test.ts
- apps/web/app/styles/portfolio-video.css

## Validation

- pnpm test: 1,607 passed; 24 skipped. Full suite ran before the final presentation and directory edits.
- Focused Vitest portfolio/video/sitemap suite: 23 passed after removing labels.
- Workspace type checks passed using direct pnpm exec commands for shared, db, node-api, and web, plus React Router type generation. Web type checking repeated after final route changes.
- Shared and database TypeScript builds passed; node apps/web/scripts/build-cloudflare.mjs passed; prerendered SEO validation passed for 29 public pages.
- node --check and ESLint passed for the modified audit script; git diff --check passed.
- Wrangler dry run and deployment passed with the verified production profile.
- Final live SEO audit: 68/68 pages, 12 assets, zero issues.
- All 39 Cloudinary video URLs and 39 thumbnail URLs returned HTTP 200 with appropriate media types.
- Apex and www health returned HTTP 200 and database connected; www canonical redirect verified.
- Homepage and portfolio main content matched the final build by SHA-256. Full-document byte comparison is inappropriate because production injects runtime reCAPTCHA and API configuration outside main content.
- Video sitemap contains all 39 video entries; portfolio HTML contains 39 unique video-detail links.
- Live browser confirmed the channel labels were absent; screenshot: deploy-2026-11-15-portfolio.jpg.

Evidence: deploy-2026-11-15-{live-audit,media,smoke}.json and deploy-2026-11-15-*.log in this directory.

## Limits and follow-up

No known deployment blocker remains. Authenticated customer/admin workflows, payment transactions, and responsive browser resizing were not exercised in production. No database migrations, production data changes, secret updates, Git commits, or pushes were performed. Source changes remain in the working tree.

The installed pnpm 12.18.0 launcher is broken on this machine. Validation used the existing pnpm 10.29.2 with package-manager auto-switching disabled for the command session, and direct package execution to avoid broken nested launchers; no dependencies or project package-manager settings were changed. Repair the machine's pnpm launcher before future normal scripted builds. Monitor normal production error logs after release.
