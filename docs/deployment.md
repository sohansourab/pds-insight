# Deployment preparation

**Status: not deployed.** The repository contains the implemented application,
the pinned data pipeline, and CI checks. No deployment has been performed, and
hosted environment behaviour (Vercel, Neon, TLS termination, backups, and
provider-level limits) has not been validated on a live target.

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

## Environment

Use Node.js 22.x and provide:

| Variable | Purpose |
|---|---|
| `PDS_DATA_MODE` | `postgres` (default), `demo`, or development-only `local-review`. |
| `DATABASE_URL` | PostgreSQL connection string required in `postgres` mode. |
| `DATABASE_URL_POOLED` | Optional pooled connection string; preferred when set. |
| `PDS_ALLOW_EXPORT` | Must remain `false` unless export is explicitly approved. |
| `PDS_REUSE_PERMISSION_CONFIRMED` | Must remain `false` until reuse terms are confirmed. |
| `POSTGRES_PASSWORD` | Local Compose database password; never use a development value in production. |

Environment variables are validated by a Zod schema at server startup; startup
fails with an error naming the invalid variable without printing its value.
For deployment, `DATABASE_URL` and `DATABASE_URL_POOLED` must include
`sslmode=verify-full` so the database connection verifies the server
certificate and hostname (for example, Neon connection strings should end with
`?sslmode=verify-full`). Local Docker development may omit it.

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
enforce a distributed provider-level rate limit in addition to this guard.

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
