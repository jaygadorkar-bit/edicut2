# Deployment Guide

Last updated: 2026-12-04

## Release from GitHub Actions

Open **Actions → Release EdiCut → Run workflow** on `main`. Choose the scope for the release.

| Scope | What runs |
| --- | --- |
| `web` (default) | Tests, web type check, production build, Wrangler dry run, Worker deploy, and live site checks. |
| `databases` | Tests, local migration checks, and production migrations for Drizzle, Supabase CLI, and Cloudflare D1. The pipeline checks the live app after applying them. |
| `all` | Both sets of checks. The pipeline applies database migrations before deploying the validated web build. |

The workflow runs only when dispatched. Production releases share one concurrency group, and a queued release stops if `main` advances before the deployment job starts. The app and database migration checks use the pnpm version pinned in `package.json`.

Database validation replays the Drizzle journal on disposable PostgreSQL and the Supabase CLI journal on a fresh local Supabase stack. The local Supabase job loads the two legacy marketing table definitions from Drizzle before applying the recorded Supabase migrations. The release uses the existing production journals.

### One-time GitHub setup

1. In **Settings → Environments**, create `production` and restrict deployments to `main`. Add required reviewers if you want a second approval before the job receives production credentials. [GitHub environment settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
2. Add `CLOUDFLARE_API_TOKEN` as an environment secret. The dedicated **EdiCut GitHub Actions Production** token has Account Settings Read, Workers Scripts Read and Write, D1 Metadata Read, D1 Read, and D1 Write on the EdiCut account. It has Zone Read and Workers Routes Read and Write on `edicut.com`. Use the same scopes when rotating it. [Cloudflare Workers CI credentials](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
3. Add `SUPABASE_DATABASE_URL` for database and combined releases. Use the production project's percent-encoded Supavisor **session** connection string on port `5432` with `?sslmode=require`. The direct port `5432` connection also works when the runner can reach it. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
4. For web and combined releases, add `NODE_API_BASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as environment variables and `SUPABASE_SERVICE_ROLE_KEY` as an environment secret. Use the public Node API address from the existing production build configuration. The protected build reads live pricing and site settings and generates a temporary session key for prerendering. It runs before any production migrations or Worker deploy.

The running Worker uses its Cloudflare-managed settings. The workflow uses the checked-in Wrangler configs and checks the existing Worker, D1 database, and Supabase target before the corresponding writes. The Wrangler profile instructions below apply to local releases.

### Run and audit a release

1. Confirm that `main` contains the intended release commit in `jaygadorkar-bit/edicut2`. Check the active `edicut-web` version in Cloudflare so you have a rollback reference.
2. Dispatch the workflow from GitHub Actions or run the commands below. Select `web`, `databases`, or `all` explicitly. Use `all` when the application depends on a pending database migration.

   ```bash
   gh workflow run release.yml --repo jaygadorkar-bit/edicut2 --ref main -f target=all
   gh run list --repo jaygadorkar-bit/edicut2 --workflow release.yml --branch main --limit 5
   gh run watch <run-id> --repo jaygadorkar-bit/edicut2 --exit-status
   ```

3. Check the run's commit, database migration output, Worker version ID, and smoke-test result. Confirm the homepage, pricing page, and `/health` on `https://edicut.com`. The health response should report `ok: true` and `database: connected`. For a database release, confirm that the applied migrations match the preview.
4. If a job fails, use `gh run view <run-id> --repo jaygadorkar-bit/edicut2 --log-failed`. Fix the cause and dispatch a new release from `main` when the fix changes a tracked file. For a transient failure on the same commit, use **Re-run failed jobs** if that commit is still at the tip of `main`.

The Drizzle preflight requires the production journal to match the checkout. It recognizes the audited historical checksum for `0027_affiliate_program` only while the tracked SQL keeps its verified checksum. The December 4 audit compared all five affiliate tables with a fresh replay. Their columns, constraints, indexes, row-level security, and grants matched. Four `CHECK` expressions used equivalent PostgreSQL cast formatting.

### Resuming or rolling back a release

- GitHub shows the result of each release step. A failed migration stops the Worker deploy. Providers track applied migrations in their own journals, so retrying after fixing the cause skips completed migrations.
- The three migration commands run separately. If one fails, earlier successful migrations remain applied. Keep database changes compatible with the Worker currently serving traffic, especially during database-only releases.
- For an urgent web rollback, use the last healthy Worker version from Cloudflare's Deployments history. Database recovery requires a corrective migration or a separately planned restore. The pipeline leaves the migration journals in place.

## Prerequisites

- Node.js 20+ and pnpm installed
- GitHub CLI authenticated for `jaygadorkar-bit/edicut2`
- Cloudflare account with Wrangler authentication (`CLOUDFLARE_API_TOKEN` is preferred)
- A hosted Supabase project and its project ref
- Cloudinary cloud name, API key, and API secret

## Current Production Targets

| Provider | Target | Latest result |
| --- | --- | --- |
| GitHub | `https://github.com/jaygadorkar-bit/edicut2` | Dispatch **Release EdiCut** from `main` after the intended changes are in the repository. |
| Cloudflare Workers | `edicut-web` on `https://edicut.com` and `https://www.edicut.com` | Version `535a595f-66f3-438c-bd15-31c8330a18ba` is serving 100% of traffic after the 2026-12-04 release. The app uses `SUPABASE_HYPERDRIVE` and `CHAT_D1`. |
| Supabase | Auth + PostgreSQL project `uebqtbydqkdpicdskoej` | Hosted `Edicut` project in South Asia (Mumbai); PostgreSQL is the live app database, accessed by Hyperdrive in production and `SUPABASE_DATABASE_URL` locally. |
| Cloudflare D1 | `edicut-chat-production` (`248da0e0-8360-4d6d-9d06-83e1504f332f`) | Chat/ticket data remains in D1; database ID and audited row counts match the pre-cutover state. |
| Cloudinary | Managed image delivery and server-signed uploads | Worker secrets configured |

## GitHub Actions release on 2026-12-04

- The combined release from commit `df1b056` completed successfully. It published Worker version `535a595f-66f3-438c-bd15-31c8330a18ba`. The previous version was `9777b1d8-f8da-4c96-9f0e-8e465fc9842c`. [GitHub Actions run](https://github.com/jaygadorkar-bit/edicut2/actions/runs/47277153216)
- Drizzle applied `0038_admin_sent_emails` and verified that its journal was current. The Supabase CLI and D1 journals were already current. A production schema check confirmed row-level security, the expected indexes, and restricted grants on `admin_sent_emails`.
- Validation included a clean Worker build, SEO checks for 37 prerendered pages, a Wrangler dry run, database schema lint, 20 pgTAP tests, and Realtime isolation. After the release, the homepage, pricing, portfolio, Why Hire Us, robots, sitemap, and `/health` returned HTTP 200. `www` returned a 308 redirect to `edicut.com`.

## Web release — 2026-10-22

- Verified account `f2c46bb116722bcb7dc4be44e500154b`, Worker `edicut-web`,
  production routes, `APP_URL=https://edicut.com`, and the `edicut-production`
  profile bound to `E:\development\Edicut`. Built from the current authorized
  working tree on `main` (base commit `711ce1f`); no Git commit or push was made.
- Released `35ff4752-260a-465e-b5b7-6f9c3db2e08a` at 100% traffic. Previous
  production version: `57b30999-9b76-4922-8eaf-3f549d98bcd7`.
- Checks passed: web typecheck, 73 focused tests in 9 files, the Cloudflare
  production build, SEO validation for 25 prerendered public pages, and Wrangler
  deployment dry run. Published with
  `pnpm --filter @edicut/web exec wrangler deploy --profile edicut-production`.
- Live verification passed 24 checks: public pages including all four articles
  and affiliate signup; healthy database connection; sitemap and robots; canonical
  www redirect; and SHA-256 equality with the build for four SVG covers, four WebP
  previews, homepage narration, and affiliate narration. The signup page did not
  show its setup-unavailable notice. Anonymous read-only checks used an explicit
  `EdiCutReleaseCheck/1.0` user agent; the default Python agent was blocked by
  Cloudflare's browser integrity check (1010), and no security setting was changed.
- Live browser checks confirmed current artwork, one H1, self-canonical and
  index/follow metadata, aligned desktop card footers, no desktop/phone overflow,
  and actual playback of the custom article's 37.64-second homepage film. No
  console errors or warnings were reported for that article.
- Evidence: `artifacts/web-live-{verification,browser-verification,film-verification}-2026-10-22.json`,
  `artifacts/web-live-{typecheck,build,dry-run,deploy,deployments}-2026-10-22.log`,
  and live desktop/phone screenshots. The repeatable read-only release probe is
  `artifacts/verify-web-release-2026-10-22.py`.
- No database migrations, secret updates, payment transactions, or customer/admin
  mutations were performed for this web deployment. Authenticated business flows
  were not exercised against production. Monitor normal application error and
  threat logs after release; the previous version ID is recorded above for rollback.

## Web release — 2026-11-02

- Verified the `edicut-production` profile, account `f2c46bb116722bcb7dc4be44e500154b`,
  Worker `edicut-web`, production routes, and `APP_URL=https://edicut.com`. Built
  from the current working tree on `main`; no Git commit or push was made.
- Released `884a2429-8c7e-49c8-9407-f91a7fce1bc7` at 100% traffic. Previous
  production version: `35ff4752-260a-465e-b5b7-6f9c3db2e08a`.
- Checks passed: Material Symbols regression test, full workspace typecheck,
  Cloudflare production build with SEO validation for 27 prerendered public pages,
  Wrangler dry run, live homepage load in Codex Browser, and `/health` (HTTP 200,
  `database: connected`). The protected Update page redirected to sign-in without
  a production session; the corrected sidebar icon was visually verified on the
  authenticated local admin page.
- The release includes the missing `system_update_alt` font subset entry and the
  React Router v8 `bin.cjs` path in the Cloudflare build script, alongside the
  current workspace changes.
- No database migrations, production data mutations, or secret changes were made.

### Current PostgreSQL cutover verification

On 2026-10-15, a read-only comparison found all 24 Neon source tables in
Supabase. All 67 source rows matched by business key and value at the
application's millisecond timestamp precision; the `site_settings` keys and
values match even though three unreferenced surrogate IDs differ. Supabase has
68 rows because it also contains the `search_crawling_enabled` setting. The live
Worker uses the Supabase Hyperdrive binding, and no Neon `DATABASE_URL` secret is
configured. The Neon URL remains in the ignored local `.env.cloudflare` file for
comparison; do not route production back to it without reconciling newer writes.

The D1 audit returned the same counts as the pre-cutover check (3 admin users,
15 users, 2 rooms, 9 messages, 2 read cursors, 15 client-access rows, and no
tickets). Cloudflare reported `changed_db: false` and `rows_written: 0` for that
audit.

The Drizzle ledger contains 21 applied schema migrations and the Supabase CLI
ledger contains 7 applied Data API migrations. All 24 public tables have RLS
enabled. The `anon` and `authenticated` roles have no public-table grants;
`service_role` has access only to `site_settings`, which the server uses for
settings reads and upserts. A live REST smoke test confirmed server access to
settings and rejected browser-role access. The ACL migration changed no rows.
The `/health` route now runs a read-only `SELECT 1` through the same database resolver
used by the application, returns HTTP 503 without exposing connection details on failure,
and reported `database: connected` on both the live Worker and local site after deployment.

## Preflight

Run these before deployment:

```bash
pnpm typecheck
pnpm build
```

Run these commands against the current checkout before any new deployment.

## GitHub Upload

```bash
git status -sb
git add <changed-files>
git commit -m "Update authentication and deployment"
git push origin main
```

Do not commit local secret files such as `.env`, `.env.local`, `.env.cloudflare`, `.cf-deploy-secrets.json`, `secrets.json`, or `.dev.vars`.

## Deploy to Supabase

The application schema and journal are owned by `@edicut/db` and
`packages/db/drizzle`. Apply those changes with
`pnpm --filter @edicut/db db:migrate` after confirming `SUPABASE_DATABASE_URL`
points to the intended database. The Supabase CLI migration folder contains
the separate Data API security migrations. The guarded script checks that
`SUPABASE_DATABASE_URL` identifies `SUPABASE_PROJECT_REF`, then pushes only
those migrations without requiring a linked CLI profile:

```bash
pnpm supabase:push
```

Do not use `supabase db push` to apply the Drizzle application schema. The two
migration journals track different responsibilities.

Do not commit Supabase access tokens or service-role keys. The `SUPABASE_SERVICE_ROLE_KEY` is a Cloudflare Worker secret only.

## Wrangler Authentication

Wrangler needs to authenticate with your Cloudflare account before deploying. Use one of the methods below:

### EdiCut default profile

For this repository, always use the `edicut-production` profile for deployments. The profile is
bound to `E:\development\Edicut`, and the `@edicut/web` deploy script passes
`--profile edicut-production` automatically:

```powershell
pnpm --filter @edicut/web run deploy
```

Do not use a bare `wrangler deploy` command for EdiCut; it can select a different account when
multiple Cloudflare credentials are present on the machine.

### Option 1: OAuth Login (Interactive)

```bash
pnpm exec wrangler login
```

This opens a browser window for you to sign in to your Cloudflare account and grant Wrangler access.

### Recommended: Named OAuth Profiles

Wrangler supports encrypted named profiles for people who work across multiple Cloudflare
accounts. The `edicut-production` profile is already created and bound to this repository:

```powershell
cd apps/web
pnpm exec wrangler auth list
pnpm exec wrangler whoami
```

The normal deploy command automatically uses the profile bound to `E:\development\Edicut`:

```powershell
cd ../..
pnpm --filter @edicut/web run deploy
```

For another Cloudflare account, create a profile once and bind it to that project's directory:

```powershell
cd apps/web
pnpm exec wrangler auth create client-production
pnpm exec wrangler auth activate client-production E:\development\client-project
```

Wrangler stores each profile in its encrypted local credential store. You should only need to
authorize a profile again if Cloudflare revokes or expires its OAuth grant, or if you delete the
profile. Use `pnpm exec wrangler auth list` to see profile-to-directory bindings and
`pnpm exec wrangler auth deactivate <directory>` to remove one.

### Option 2: API Key Authentication (Non-Interactive)

Set the environment variables from `.env` before running deploy commands:

**Windows (cmd.exe):**
```cmd
set CLOUDFLARE_EMAIL=your-email@example.com
set CLOUDFLARE_API_KEY=your-api-key-here
pnpm --filter @edicut/web run deploy
```

**Windows (PowerShell):**
```powershell
$env:CLOUDFLARE_EMAIL="your-email@example.com"
$env:CLOUDFLARE_API_KEY="your-api-key-here"
pnpm --filter @edicut/web run deploy
```

**Linux / macOS:**
```bash
export CLOUDFLARE_EMAIL=your-email@example.com
export CLOUDFLARE_API_KEY=your-api-key-here
pnpm --filter @edicut/web run deploy
```

> **Note:** Use the bound named OAuth profile for local EdiCut deployments. Use
> `CLOUDFLARE_API_TOKEN` (fine-grained token) only for CI or other non-interactive environments;
> keep tokens outside the repository.

## Update Wrangler

Wrangler may show an update prompt like `(update available 4.86.0)` during deployment. To update:

```bash
pnpm update wrangler --filter @edicut/web
```

Or install the latest version globally via pnpm:

```bash
pnpm add -D wrangler@latest --filter @edicut/web
```

## Deploy to Cloudflare Workers

```bash
# 1. Build shared packages and web app
pnpm --filter @edicut/web build

# 2. Configure runtime secrets once
pnpm exec wrangler secret put SUPABASE_URL --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put SUPABASE_PUBLISHABLE_KEY --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_CLOUD_NAME --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_API_KEY --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_API_SECRET --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_VIDEO_CLOUD_NAME --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_VIDEO_API_KEY --config apps/web/wrangler.jsonc
pnpm exec wrangler secret put CLOUDINARY_VIDEO_API_SECRET --config apps/web/wrangler.jsonc

# 3. Deploy to Cloudflare Workers
pnpm --filter @edicut/web run deploy
```

The Worker is connected to both production routes in the Cloudflare zone:
`edicut.com/*` and `www.edicut.com/*`.

Latest production result:

- Worker: `edicut-web`
- URLs: `https://edicut.com`, `https://www.edicut.com`
- Deployed: 2026-10-08
- Version ID: `4f018a5c-9bb6-4ce8-b8f1-357e1a1aa9db`
- Previous production version: `60030587-b0cd-41f1-8ead-e8d2cad1d1b2`
- Health checks: apex `/health` returned HTTP 200; `www` redirected to the apex and returned HTTP 200
- Optimized scene: `/artwork/why-hire-us/creator-recording-scene-b93b36d3.svg` returned HTTP 200 as `image/svg+xml` (73,768 bytes), with SHA-256 matching the local release asset
- Live desktop and mobile checks: the red play icon loops before the first press, the button remains fixed, and pressing Intro stops the icon animation; pausing does not restart it and reloading resets the prompt
- Validation: web type check, production build, 11 timeline/static-asset tests, and Wrangler deployment dry run passed; live browser checks found no console errors or horizontal overflow
- Combined audio asset: `/audio/why-hire-us/edicut-why-hire-us-mix-f3907247.wav` returned HTTP 200 as `audio/wav` (3,613,484 bytes)

## Chat navigation and assignment update — 2026-10-09

- Production Worker: `edicut-web`, account `f2c46bb116722bcb7dc4be44e500154b`, profile `edicut-production`, branch `main`.
- Released version: `a5f33454-9391-47a9-bfa2-15c2f9cb0499`, serving 100% of traffic. Previous version: `32f800c0-fd9c-44ab-beaf-ee94429d2dc2`.
- Changes: manager changes atomically add named system activity; conversation cards show separate manager details and previews; Tickets uses the correct font icon; Chat/Tickets have separate red unread message counts across desktop, collapsed, and mobile navigation.
- Files changed for this update: `apps/web/app/components/{AdminPanelShell,ChatWorkspace,WorkspaceShell,WorkspaceShell.test}.tsx`; `apps/web/app/lib/{chat.server,material-symbols,material-symbols.test,use-chat-unread-counts}.ts`; `apps/web/app/routes/api-chat.ts`; `apps/web/app/styles/chat.css`; `apps/web/vite.config.ts`; `scripts/verify-chat-unread.mjs`; `docs/{dashboard-chat,deployment}.md`.
- Checks: `pnpm test` (715 tests / 76 files passed); `pnpm --filter @edicut/web typecheck`; `pnpm --filter @edicut/web build`; `node scripts/verify-{chat-unread,chat-live,support-tickets,chat-storage}.mjs` (103 isolated HTTP/database checks); `node scripts/verify-chat-worker.mjs` (local production socket runtime); `node --check scripts/verify-chat-unread.mjs`; `pnpm exec eslint scripts/verify-chat-unread.mjs`; `git diff --check`; Wrangler deployment dry run. TypeScript has no configured ESLint rule set; type checking and tests provide its automated validation.
- Browser checks: desktop and 319px mobile conversation cards, correct Tickets icon, positive red counts, project count clearing independently of tickets, collapsed navigation, and no mobile horizontal overflow. A transient hot-reload navigation error disappeared after reload; subsequent navigation worked normally.
- Live checks: apex and canonical `www` health HTTP 200; anonymous unread requests return 401 with `no-store`; four chat/ticket pages redirect to sign-in; deployed WorkspaceShell JavaScript, chat JavaScript, and chat CSS SHA-256 match the release files; the live font subset includes `confirmation_number`.
- Database migration check: no pending migrations; no production database changes made for this update. All assignment and ticket mutations during validation used the disposable database on port 55439. Its server and container were stopped; its synthetic browser cookie was removed.
- Behaviour limits: activity notices record new assignment changes, without inventing historical assignment dates. Existing assigned managers remain visible in the card and chat heading. Counts update with live chat refreshes and reads; pages outside Chat/Tickets refresh every 30 seconds and on focus/visibility/online events. Visual counts cap at 99+, with full accessible counts. Production assignment mutations were not performed during verification.
- Follow-up: refresh an already-open browser tab to load the release; the next manager assignment adds a saved notice automatically.

## D1 chat cutover — 2026-10-09

- Verified account `f2c46bb116722bcb7dc4be44e500154b`, Worker `edicut-web`, profile `edicut-production`, branch `main`.
- Released version `6af5e385-8afc-49fc-b36c-291368f28c68`. Native `CHAT_D1` points to `edicut-chat-production` (`248da0e0-8360-4d6d-9d06-83e1504f332f`); backend is `d1`, maintenance is `false`.
- Created staging and production chat databases and applied D1 migrations 0001–0003. Forty exported records passed all 17 remote parity checks, including checksums, foreign keys, derived searches and ticket sequence. Source snapshot stability was checked while writes were paused. Source Neon chat records were retained.
- At the initial D1 cutover, Neon supplied current roles and paid eligibility while D1 stored messages, room assignments, reads and tickets. After the 2026-10-15 database cutover, Supabase PostgreSQL supplies those current permissions through Hyperdrive; D1 still stores chat and ticket data.
- Request optimization combines room/history/badge data, removes duplicate badge requests/sockets, debounces refresh bursts, and uses 10-minute connected recovery / 60-second disconnected recovery. Heartbeats do not query the database.
- Main files: `apps/web/app/lib/{chat-store,chat-authority,chat-d1,chat-d1-remote,chat-cleanup,chat-realtime}.server.ts`, `chat-live.ts`, `ChatWorkspace.tsx`, chat/ticket loaders and API; `wrangler.jsonc`; `docker-compose.yml`; `packages/db/d1/chat`; migration/verification scripts. Full runbook: [chat-d1-migration.md](chat-d1-migration.md).
- Validation: `pnpm test` (734 tests / 79 files); web typecheck and production build; 78 D1 adapter checks locally and 78 on verified remote staging; 41 actual API checks using disposable PostgreSQL/local D1; 15 local schema checks; 17 production parity checks; existing isolated HTTP/socket suites; JavaScript ESLint; `git diff --check`; Wrangler dry run and deployment.
- Live authenticated native D1 rooms, sync/history, unread and tickets returned 200 with `no-store`. Imported conversation history is readable. Apex, canonical www and localhost3002 health returned 200. Management credential was absent from 152 release files and from Worker bindings.
- The user-authorized full-access credential is stored only in ignored local `.env` as `CLOUDFLARE_MASTER_API_TOKEN`; the old token remains. The CLI wrapper and local development REST bridge consume it server-side. Production receives no management token.
- Rollback: baseline PostgreSQL release was `a5f33454-9391-47a9-bfa2-15c2f9cb0499`; maintenance versions were `87d41a60-e21a-4c53-b6b5-c8b0c8d6fbc4` (PostgreSQL) and `8d46325d-25a9-4e58-86ac-bd2b4a0660ec` (D1). Those older Worker versions expect Neon. A rollback must first pause writes and reconcile D1 changes with the current Supabase database, then use an explicitly verified compatible database target; reverting Worker code alone can omit newer data.
- Remaining follow-up: monitor D1, Worker and Supabase usage, define backup retention, and set a retention date for the read-only Neon snapshot. No production traffic load test or customer mutation/provider-upload probe was performed; mutation/storage behavior used isolated fixtures and mocked storage.

## Project group conversation card — 2026-10-09

- Production version: `e86ebf6b-909f-4a2a-84f2-dede0f58e7bc`, D1 backend and migration mode off.
- Project group cards now show the group name, a one-line latest-message preview with Messenger-style sent/seen ticks for the current user's own message, and the admin team plus assigned manager. Ticket cards keep their ticket details.
- Receipt status checks the latest message's composite read cursor against current active group participants in either PostgreSQL or D1.
- Validation: 734 Vitest tests / 79 files, 80 D1 adapter checks locally and 80 on staging, 20 isolated PostgreSQL assignment/unread checks, web typecheck/build, authenticated production room list, `/health` on apex and www, and live chat JS/CSS hashes.
- Production Worker settings and D1 ID match the verified account. The master management token is absent from Worker bindings.

## Legacy Node API

`apps/node-api` remains available for local compatibility and development. It
is not part of the production Cloudflare/Supabase deployment path.

## Verify Deployment

After a successful deployment, visit `https://edicut.com` to confirm the changes are live. The deploy output shows:

- Assets uploaded (new or modified files)
- Worker bindings
- Worker routes (`edicut.com`, `www.edicut.com`)
- Current Version ID (for rollback reference)

Also verify:

```bash
curl https://edicut.com/health
```
