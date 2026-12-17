# PDS Insight — implementation plan

## Repository and evidence status

- The repository is a Git repository whose `origin` remote is
  `https://github.com/sohansourab/pds-insight.git`; `main` is the working
  branch and GitHub Actions runs on pushes and pull requests to `main`.
- Five DFPD Foodgrains Bulletin editions (May–September 2026) are pinned in
  `config/editions.json` with source URL, SHA-256, byte count, table pages,
  expected rows, and unit. The PDFs and extracted staging files are git-ignored.
- The complete pipeline is implemented and runs end to end:
  `data:ingest` verifies each pinned PDF's byte count and SHA-256,
  `data:extract` parses the monthly and cumulative State/UT tables with
  Poppler, and `data:import` applies reconciliation checks and imports the
  observations idempotently into PostgreSQL.
- The imported dataset has 5 editions, 3,960 observations (3,958 validated,
  2 provisional, 0 quarantined), 36 State/UT geographies, and 862 recorded
  validation issues.
- October 2026 is treated as a Draft and quarantined from reads; no October
  observations are imported.
- Reuse permission from DFPD has not been confirmed; export is disabled.
- Known source limitations remain unresolved: the bulletin's reporting-year
  labels conflict across editions, and the State/UT “Distribution” definition
  is not defined by the source. Distribution does not reconcile across
  editions (quality API: 117 matches, 325 mismatches, 2 not comparable of 444
  comparisons), so the UI presents no distribution series or chart.

## Architecture

- Next.js 16 App Router, TypeScript, React 19, Tailwind CSS, and `pg`. No chart
  library is rendered in the UI; pages use tables and CSS summaries.
- PostgreSQL schema with transactional SQL migrations, a read-only API, and
  database-backed server components. The UI reads only validated and
  provisional observations and keeps editions and windows separate.
- Six read-only `GET /api/v1` routes: `health`, `summary`, `periods`,
  `quality`, `observations`, and `export`. Export is disabled unless both
  `PDS_ALLOW_EXPORT` and `PDS_REUSE_PERMISSION_CONFIRMED` are `true` in
  PostgreSQL mode.
- API hardening: Zod filter validation with typed error responses, an in-memory
  rate limit of 60 requests per 60 seconds per client IP, per-request nonce
  CSP for rendered pages, a static CSP for API responses, HSTS, and the other
  security headers in `next.config.ts`.
- Python standard-library retrieval and extraction restricted to HTTPS PDFs in
  DFPD's official bulletin directory, with redirect checks, a 20 MiB limit,
  provenance capture, Poppler requirement (Xpdf rejected), and manual-review
  flags.
- Node and Python scripts share repository-root `.env` settings; existing
  environment variables take precedence. The npm Python entry points resolve
  an interpreter through `PYTHON` (if set), `python3`, `python`, or `py -3`.

## Work plan and acceptance status

1. **Scaffold and configuration — complete.** Next.js/TypeScript application,
   lockfile, environment example, ignore rules, Dockerfile, Compose database,
   and CI workflow are present.
2. **Data contract and source sample — complete.** Typed observations preserve
   source values, unit, period label, page references, edition, URL, and
   validation flags. The database covers all five pinned editions.
3. **Ingestion, extraction, and persistence — complete for the five pinned
   editions.** Ingest retrieves and verifies the configured PDFs, extraction
   guards page titles, units, row counts, printed labels, and field widths,
   and import runs within-edition, cross-edition, and missing-cell checks
   idempotently. Staging files and PDFs remain git-ignored.
4. **API and analytics — complete for the six read-only routes.** `/health`,
   `/summary`, `/periods`, `/quality`, `/observations`, and the disabled
   `/export` are implemented behind Zod schemas. Observations support
   `edition`, `window`, `state`, `measure`, `category`, `scheme`, `sort`
   (`state`, `edition`, `measure`, `category`, `quantity`), `order`
   (`asc`, `desc`), and `limit`/`offset` with a `total`; invalid filters return
   a typed 400. `/quality` reports the measure-level distribution flag,
   material within-edition issues, and cross-edition issues. `/health` is
   PostgreSQL-mode only: it returns ready with edition/observation counts when
   the observations table is readable (counts can be 0 on an empty migrated
   database), `503 NOT_READY` when the table is missing, and `403
   MODE_FORBIDDEN` in other data modes.
5. **Application views — complete for database mode.** Overview summarises the
   five editions and the distribution flag. Explorer filters edition, window,
   measure, and category, with search, accessible sorting, all 36 State/UT
   rows plus the printed total, and missing cells shown as an em dash with the
   tooltip “not reported in source”. Compare editions shows only monthly
   allocation and offtake as published per edition, with the cross-edition
   badge and the offtake-to-allocation ratio plus its caveat. Data quality
   exposes the measure-level distribution flag, material cases, and missing
   cells; Methodology states the severity, status, and wording rules. The
   footer carries source attribution and the neutral notice “Reuse permission
   from DFPD has not been confirmed; export is disabled.” No distribution
   series, merged cross-edition series, map, or enabled export is shown.
6. **Verification and handoff — complete for available tools.** Lint,
   TypeScript, unit tests, Node tests, Python tests, production build,
   database migrations, ingest, extraction, idempotent import, and Playwright
   E2E have passed. CI defines four jobs: `quality`, `integration`, `e2e`, and
   `audit`.

## Current validation results

Verified locally on 2026-12-17 with Node.js 22.20.0, Python 3.14.11, and
PostgreSQL 18.7 against a fresh clone:

- `npm ci` — 461 packages installed, 0 vulnerabilities.
- `npm run db:migrate` — applied the four SQL migrations.
- `npm run data:ingest -- --all-configured` — downloaded and verified all five
  pinned PDFs (byte count and SHA-256).
- `npm run data:extract` — extracted the monthly and cumulative tables for all
  five editions into ignored staging.
- `npm run data:import` — imported 5 editions, 36 geographies, 3,960
  observations, and 862 validation issues.
- Read-only API smoke checks returned: health
  `editions=5, observations=3960`; summary `validated=3958, provisional=2,
  quarantined=0, total=3960`; export `403 EXPORT_DISABLED`. Response headers
  included HSTS and the API CSP. On a migrated but empty database health
  returned `200` with counts `0/0`; without the schema it returned
  `503 NOT_READY`; in `demo` mode it returned `403 MODE_FORBIDDEN`.
- `npm run lint` — passed.
- `npm run typecheck` — passed.
- `npm test` — 83 Vitest tests and 11 Node tests passed.
- `npm run test:python` — 33 Python tests passed, no skips.
- `npm run build` — production standalone build succeeded.
- `npm run e2e` — all 11 Playwright tests passed against the production build,
  covering overview, explorer search/sort, the 36 rows plus total, the
  missing-cell em dash and tooltip, compare badges, the ratio caveat, data
  quality, methodology, API validation/export gating, rate limiting, and
  CSP/header checks.

Not verified in this environment: Docker image build, hosted Vercel/Neon
deployment, backup/restore, and provider-level rate limiting. A CI run on
`origin/main` including the latest local commits has not been confirmed.

ESLint 9.39.5 is pinned because the installed Next.js React/accessibility
plugins declare compatibility through ESLint 9. npm marks that version line as
no longer supported; revisit the pin when those plugins declare ESLint 10
support rather than accepting peer overrides today.

The production historical series remains blocked until DFPD resolves the
source periods, “Distribution” definition, publication-update history, and
reuse terms.
