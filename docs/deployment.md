# Deployment preparation

**Status: not deployed.** The repository contains the implemented application,
the pinned data pipeline, and CI checks. No hosted deployment has been
performed. A local production build was smoke-checked against the configured
Neon database through its pooled connection string on 2026-12-17; Vercel
hosting, Docker image build, backups, and provider-level limits have not been
validated on a live target.

## Current state

- Five DFPD Foodgrains Bulletin editions (May–September 2026) are pinned in
  `config/editions.json`. The import pipeline is implemented and runs as
  `data:ingest` (download, byte-count and SHA-256 verification) →
  `data:extract` (Poppler table extraction) → `data:import` (reconciliation
  checks and idempotent PostgreSQL import).
- The pinned dataset contains 5 editions and 3,960 observations (3,958
  validated, 2 provisional, 0 quarantined) across 36 State/UT geographies.
- Six read-only `GET /api/v1` routes are implemented: `health`, `summary`,
  `periods`, `quality`, `observations`, and `export`. Export is disabled:
  `PDS_ALLOW_EXPORT` and `PDS_REUSE_PERMISSION_CONFIRMED` default to `false`,
  and `GET /api/v1/export` returns `403 EXPORT_DISABLED`.
- Rate limiting (60 requests per 60 seconds per client IP, in memory per
  server instance), per-request nonce CSP for pages, static CSP for API
  responses, HSTS, and the other security headers are implemented.
- CI (`.github/workflows/ci.yml`) has four jobs: `quality`, `integration`,
  `e2e`, and `audit`. The `integration` job starts a disposable PostgreSQL 17
  service and runs migrate → ingest → extract → import → count assertions → a
  second import that must not change the snapshot. The `e2e` job rebuilds the
  dataset, builds the production app, and runs Playwright. CI does not deploy
  and does not access production secrets.
- A separate scheduled workflow (`.github/workflows/check-bulletins.yml`) runs
  weekly and on manual dispatch. It re-downloads each pinned PDF and verifies
  its exact byte count and SHA-256, then checks the DFPD Food Grain Bulletin
  listing for changed URLs, missing pinned editions, or newer unconfigured
  editions. It uses only `contents: read`, no secrets, no database, and no
  import. Network errors retry up to three times; byte/hash mismatches fail
  immediately and are never retried.

## Known limitations before public release

- Reuse permission from DFPD has not been confirmed; export is disabled. Keep
  both export flags `false`.
- Bulletin reporting-year labels conflict across editions, and the State/UT
  “Distribution” definition remains unresolved. Distribution does not reconcile
  across editions (the quality API reports 117 matches, 325 mismatches, and 2
  not comparable out of 444 comparisons), so the UI shows no distribution
  series or chart.
- Only May–September 2026 editions are pinned and imported. October 2026 is
  treated as a Draft and quarantined from reads; 0 quarantined observations are
  imported.
- Docker build, hosted PostgreSQL, restore, and hosted runtime behaviour must
  be tested in the target environment. The integration and e2e CI jobs use a
  disposable local PostgreSQL service with `sslmode=disable`; real deployments
  must use `sslmode=verify-full`.

## Runtime requirements

- The production server needs Node.js 22.x and PostgreSQL only. `next build`
  is plain `next build`; the app imports no Python, Poppler, or
  ingest/extract/import code and spawns no child process at runtime.
  `data:ingest` and `data:extract` (plus `test:python`) are the only steps that
  need Python 3.12+ and Poppler. Do not add Python or Poppler to the Vercel
  build.
- `next.config.ts` enables `output: "standalone"` only when `VERCEL` is unset.
  Docker and local production runs use `.next/standalone/server.js`; Vercel
  builds use Vercel's own output. A normal build emits `.next/standalone`;
  `VERCEL=1 npm run build` succeeds without it.
- `DATABASE_URL_POOLED` is preferred at runtime when set
  (`DATABASE_URL_POOLED || DATABASE_URL`). The shared `pg` pool is configured
  for serverless use: `max: 5`, `connectionTimeoutMillis: 3_000`,
  `idleTimeoutMillis: 10_000`, and `allowExitOnIdle: true`.
- A local `next build` copies a repository-root `.env` into
  `.next/standalone/.env`; `.dockerignore` excludes `.env` from the Docker
  build context. Do not distribute `.next/standalone` artifacts; supply
  secrets through the runtime environment or secret manager.

## Environment

Use Node.js 22.x and provide:

| Variable | Purpose |
|---|---|
| `PDS_DATA_MODE` | `postgres` (default), `demo`, or development-only `local-review`. |
| `DATABASE_URL` | PostgreSQL connection string; required when `DATABASE_URL_POOLED` is unset. Used by migrations and imports. |
| `DATABASE_URL_POOLED` | Optional pooled connection string; preferred at runtime when set. |
| `PDS_ALLOW_EXPORT` | Must remain `false` unless export is explicitly approved. |
| `PDS_REUSE_PERMISSION_CONFIRMED` | Must remain `false` until reuse terms are confirmed. |
| `POSTGRES_PASSWORD` | Local Compose database password; never use a development value in production. |

Environment variables are validated by a Zod schema at server startup. At
Node.js startup, `src/instrumentation.ts` writes a clear
`Invalid environment configuration: <VARIABLE>: <message>` line to stderr
(variable names and fixed messages only, never values) and exits with code 1
before serving requests. For deployment, `DATABASE_URL` and
`DATABASE_URL_POOLED` must include `sslmode=verify-full` so the database
connection verifies the server certificate and hostname (Neon connection
strings must end with `?sslmode=verify-full`). Local Docker development may
omit it.

Store production values only in the hosting provider's secret manager. Do not
include credentials in source files, images, CI variables committed to the
repository, or screenshots. Require TLS for public traffic and secure database
connections according to the host's PostgreSQL guidance.

## Build and run

Build the container from the repository root:

```sh
docker build -t pds-insight:local .
```

The image uses Next.js standalone output and listens on port 3000. Supply
environment variables at runtime; no secrets are baked into the image. The
container includes no database, so provision PostgreSQL separately, apply
migrations, and configure the runtime connection before selecting database
mode.

Local schema setup is described in the [README Quick start](../README.md#quick-start).
Run migrations as a controlled release step with a database backup and a
rollback plan. The migration runner records applied migration names and runs
each SQL migration transactionally. A deployment owner must verify the
PostgreSQL major version and test backup/restore before production use.

`GET /api/v1/health` is PostgreSQL-mode only. It returns `200` with
`{"status":"ready","mode":"postgres","counts":{"editions":N,"observations":N}}`
when the `observations` table exists and can be queried. Counts can be `0` on a
migrated but empty database, so “ready” does not certify that data has been
imported, nor does it certify data completeness or service availability. It
returns `503 NOT_READY` when the observations table is missing, and
`403 MODE_FORBIDDEN` outside PostgreSQL mode (`demo` or `local-review`).

All `/api/v1` routes apply an in-memory sliding-window limit of 60 requests per
minute per client IP (`x-forwarded-for`, falling back to a shared bucket). On
serverless platforms the counter is per instance and resets on cold start, so
enforce a distributed provider-level rate limit in addition to this guard (for
example, Vercel Firewall rate limiting).

## Vercel + Neon (manual steps)

These steps have not been performed from this environment; they require
signing in to Vercel and Neon.

### 1. Prepare Neon

1. Create a Neon project/database (for example, the default `neondb`) and a
   role for the application.
2. Copy two connection strings for that database: the **pooled** URL (its host
   contains `-pooler`) and the **direct** URL (no `-pooler` host). Add
   `?sslmode=verify-full` to both if Neon's copied string does not already
   include it.
3. Keep both URLs out of the repository. The pooled URL goes into Vercel's
   environment settings; the direct URL is used only for migrations and imports
   from your machine or a protected operator CI job.

### 2. Migrate and import against the direct URL

Run these from a local clone with `DATABASE_URL` set in your shell to the
**direct** Neon URL (including `sslmode=verify-full`). They need Python 3.12+
and Poppler locally; none of them run during the Vercel build or deploy.

```sh
npm ci
npm run db:migrate
npm run data:ingest -- --all-configured
npm run data:extract
npm run data:import
```

The import is idempotent; re-running it leaves the counts and checksums
unchanged. Never point the Vercel build at the database or add migration/import
commands to its build step: Vercel runs `next build` only.

### 3. Create the Vercel project

1. Push the repository to GitHub (the branch Vercel should deploy must include
   the latest commits).
2. In Vercel: **Add New → Project**, then import the repository.
3. Configure the project:
   - **Framework Preset:** Next.js (auto-detected).
   - **Root Directory:** `./`.
   - **Node.js Version:** 22.x (`engines` requires Node.js `>=22 <23`).
   - **Build Command:** leave the default (`next build`).
   - **Output Directory:** leave the default. Do not set standalone output
     manually; `VERCEL` is set during the build, so `next.config.ts` uses
     Vercel-managed output.
4. Add these environment variables (Production; add the same to Preview only
   if previews should read the database):

| Variable | Value |
|---|---|
| `DATABASE_URL_POOLED` | Neon pooled connection string ending with `sslmode=verify-full` (secret; set in the Vercel dashboard) |
| `PDS_DATA_MODE` | `postgres` |
| `PDS_ALLOW_EXPORT` | `false` |
| `PDS_REUSE_PERMISSION_CONFIRMED` | `false` |

`DATABASE_URL` (direct) is not required in Vercel when `DATABASE_URL_POOLED`
is set; leave it unset unless you want a fallback. Do not add Python or
Poppler settings to Vercel.

5. Deploy the project.

### 4. Post-deploy smoke check

Confirm readiness with the health endpoint:

```sh
curl -fsS https://<your-deployment>/api/v1/health
```

Expected response for the pinned dataset:

```json
{"status":"ready","mode":"postgres","counts":{"editions":5,"observations":3960}}
```

Then run the repository smoke check, which requests every page and `/api/v1`
route, asserts status codes and pinned counts, rejects demo-mode strings, and
checks the per-request nonce CSP, static API CSP, HSTS, and other security
headers. It exits non-zero on any failure:

```sh
node scripts/smoke_check.mjs https://<your-deployment>
```

`/api/v1/export` must return `403 EXPORT_DISABLED`. After deployment, add
Vercel Firewall rate limiting (or another provider-level limit) because the
in-memory application limit is per function instance and resets on cold start.

## CI

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs four jobs on
push and pull request to `main`:

- **quality** — `npm ci`, lint, type check, Vitest and Node tests with
  coverage thresholds, and Python tests with `poppler-utils` installed.
- **integration** — PostgreSQL 17 service, migrations, verified ingest of the
  five pinned editions, extraction, import, count assertions, and a second
  import that must produce an identical snapshot.
- **e2e** — rebuilds the dataset, builds the production app, installs
  Chromium, runs Playwright, and uploads the report on failure.
- **audit** — `npm audit --audit-level=high`.

CI does not deploy or access production secrets.

A separate scheduled workflow
(`.github/workflows/check-bulletins.yml`) runs Mondays at 03:17 UTC and on
manual `workflow_dispatch`. It runs `python3 scripts/check_bulletins.py` with
read-only repository permissions and no secrets, database, or import. The
script re-downloads every pinned PDF, verifies exact bytes and SHA-256, and
posts to the DFPD Food Grain Bulletin listing to detect changed URLs, missing
pinned editions, and newer editions not in `config/editions.json`. A mismatch
or new edition fails the run with a clear message; there is no auto-import. If
`dfpd.gov.in` is unreachable, retryable network errors are attempted three
times and then reported as a failure; byte-count or SHA-256 mismatches are
never retried. As of 2026-12-17, October 2026 is listed by DFPD but is not
pinned, so the job fails reporting that unconfigured edition until it is
reviewed and added to the config.

## Readiness checklist

Before any public release:

- [ ] Obtain authoritative resolution of reporting-year labels, “Distribution”
  semantics, publication-update conventions, and reuse terms; preserve the
  evidence in the source specification.
- [ ] Review the imported five-edition dataset against the source bulletin (or
  verify an authorized machine-readable dataset); retain original files,
  checksums, and version history.
- [ ] Re-review the implemented import checks (duplicate, period, unit,
  geography, and arithmetic) against authoritative source definitions.
- [ ] Validate the PostgreSQL migration, connection security
  (`sslmode=verify-full`), backup, restore, and migration rollback procedure on
  the intended service.
- [ ] Test database-mode UI and APIs against the hosted database; verify that
  filters cannot mix incompatible periods or source versions.
- [ ] Keep export flags disabled unless legal/reuse review explicitly permits
  redistribution.
- [ ] Configure HTTPS, monitoring, log retention, database access controls,
  provider-managed secrets, and operational ownership.
- [ ] Add a provider-level rate limit, and verify the implemented nonce CSP,
  static API CSP, HSTS, and all response headers in the hosted environment.
- [ ] Review accessibility, dependency advisories, resource limits, and
  incident/rollback procedures.
- [ ] Obtain explicit authorization before deployment or paid service setup.
