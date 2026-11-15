# Production release — 13 November 2026

Live: https://edicut.com/pricing/short-form-video-editing

Cloudflare Worker `edicut-web`, production profile `edicut-production`, account `f2c46bb116722bcb7dc4be44e500154b`, branch `main`, workspace base `c022097abd3d0223f7cd5bf766860ee1afec2c67`. The authorized working-tree changes were deployed without committing or discarding unrelated work.

Final production version: `f08051a7-c92d-43fd-88a6-0f71d5cffacd` at 100% traffic, redeployed on the user's follow-up request. The same validated source was rebuilt; no application source files were newer than the passing test run. Prior healthy version: `e5f0b282-8126-4612-812e-fce919364d05`. Initial release version `80899b61-9f12-457c-b327-4c2b53492b9b` was replaced after its health check revealed the Hyperdrive transport problem. Previous pre-release version: `a5f581c6-d83d-438e-8c0a-78999df3984e`.

## Video and player

- Shared player: `apps/web/app/components/site/PackagePromoVideo.tsx`, with coverage in `PackagePromoVideo.test.tsx`; `apps/web/app/routes/package.tsx` uses it for every product package. One source replacement updates all package pages.
- Public media: `apps/web/public/media/short-form-editing-hero-45s-v8-720p.mp4` and `short-form-editing-hero-poster-v8-720p.webp`.
- Standing pottery source from Flow scene `4805e77c-5eae-4b01-a834-a070ef057af5` appears at 3–5.5, 7–9.25, 24.5–27, and 38–41 seconds. The standing handoff removes the chair/table intersection. Browser playback visually confirms the standing pottery scene.
- The master remains exactly 45 seconds, native 1280×720 at 24 fps, stereo 48 kHz AAC, 10,800,163 bytes. Voiceover/music mix, karaoke captions, and four-second logo outro are unchanged from the approved v7 assets, verified by hashes.
- Background/page-return handling pauses playback, restores the saved position after decoder reload, and requires a click to resume audio. Route changes and repeated lifecycle events have regression coverage.
- Editable 720p and 1080p assets, reference images, source clips, audio stems, caption files, outro source, timelines, and renderer are preserved in `artifacts/short-form-editing/edicut-promo-editable-v8/`; all 108 manifest entries validate.

## Database correction

`packages/db/src/client.ts` and `apps/web/app/lib/db.server.ts` now pass the trusted Hyperdrive transport explicitly instead of guessing from the connection hostname. Direct hosted Postgres retains TLS; the existing Hyperdrive origin retains required TLS. Added opaque-host transport and request-cache regression coverage in `packages/db/tests/client.test.ts` and `apps/web/app/lib/db.server.test.ts`.

An isolated remote development preview reproduced `SSL_NOT_SUPPORTED` with the former application options and passed read-only `SELECT 1` with the fixed application client. No database migrations, customer data writes, credential updates, or binding changes were performed. The temporary preview was stopped after diagnosis.

## Validation

- `corepack pnpm test`: 1,571 passed, 24 skipped; 176 files passed, 2 skipped.
- `corepack pnpm typecheck`: all workspace packages passed.
- `corepack pnpm build`: passed before the transport correction; the corrected DB package and full web production build passed afterward.
- `corepack pnpm run build:cloudflare` from `apps/web`: passed, including prerendered SEO checks for 27 public pages.
- `corepack pnpm exec wrangler deploy --dry-run --profile edicut-production`: passed with the verified production bindings.
- `corepack pnpm exec wrangler deploy --profile edicut-production`: succeeded; deployment listing confirms final version at 100% traffic.
- `node artifacts/release-2026-11-13-verify-live.mjs`: passed. All 13 public paths return 200; all six package pages reference the same v8 video/poster; live hashes match local exports. `/health` returns 200 with `database: connected`. `www` redirects to the apex with 308.
- Full media decodes and archive/hash checks passed; see `release-2026-11-13-media-final.json`.

Detailed logs and machine-readable reports are beside this file. Proof image: `release-2026-11-13-live-maker.png`.

The follow-up redeployment reran `build:cloudflare`, `wrangler deploy --profile edicut-production`, the deployment listing, and the live verification script. All passed: 27 prerendered page checks, 13 live paths, six shared package-video references, healthy production database, matching media hashes, and apex redirect. Logs: `release-2026-11-13-redeploy-build.log`, `release-2026-11-13-redeploy.log`, and `release-2026-11-13-redeploy-versions.log`. The live verification JSON was refreshed. No application source edits were needed for the redeployment.

## Limits and follow-up

The native in-app browser reports its documents as visible across tabs, so true OS-level background suspension is covered by lifecycle tests rather than a complete native background/foreground browser simulation. Signed-in customer workflows and payment transactions were not exercised against production. Existing business pricing policies were preserved. No further changes are required for the requested scene inclusion; retain the editable bundle for future revisions.
