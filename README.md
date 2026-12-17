[![CI](https://github.com/sohansourab/pds-insight/actions/workflows/ci.yml/badge.svg)](https://github.com/sohansourab/pds-insight/actions/workflows/ci.yml)

# PDS Insight

As-published DFPD Foodgrains Bulletin allocation, offtake, and distribution
tables for India's Public Distribution System, kept edition by edition.

## What it is — and what it is not

PDS Insight reads five DFPD Foodgrains Bulletin editions (May–September 2026)
from PostgreSQL and displays their State/UT allocation, offtake, and
distribution tables in thousand tons. Every value keeps its source edition,
monthly or cumulative window, page reference, and validation status. Editions,
windows, and measures stay separate.

It is **not** a measure of leakage, fraud, beneficiary receipt, or efficiency.
It shows no trends and no rankings, and it does not merge editions into a
single time series.

## Screenshots

> ![analysis](https://github.com/sohansourab/pds-insight/blob/main/WhatsApp%20Image%202026-12-17%20at%2011.19.04%20AM.jpeg)
> ![demo](https://github.com/sohansourab/pds-insight/blob/main/WhatsApp%20Image%202026-12-17%20at%2011.19.10%20AM.jpeg)

- **Overview** — edition counts, distribution reconciliation warning, and the
  latest import status.
- **Explorer** — 36 State/UT rows plus the printed Total, filters, search, and
  sortable columns.
- **Compare editions** — monthly allocation and offtake side by side, with the
  cross-edition badge and the distribution notice.
- **Data quality** — issue counts by edition, distribution flag, and missing
  cells.
- **Methodology** — definitions, severity classes, and the rules for showing
  unresolved source values.

## Features

- **Overview** — shows 5 editions, 3,960 observations, 36 geographies, and the
  active distribution warning. No distribution series is charted.
- **Explorer** — filters by edition, window, measure, category, and scheme;
  searches State/UT labels; sorts by state, edition, measure, category, or
  quantity with the keyboard. The printed Total row is labelled separately.
- **Compare editions** — shows only monthly allocation and offtake as published
  per edition. It includes the offtake-to-allocation ratio with its caveat, a
  cross-edition badge, and a notice that Distribution is not shown because it
  does not reconcile across editions. No distribution chart is rendered.
- **Data quality** — exposes the measure-level distribution flag, material
  within-edition cases, cross-edition checks, and missing cells. A blank source
  cell is shown as an em dash with the tooltip “not reported in source”.
- **Methodology** — states the measure definitions, integer-thousandths
  thresholds, validation statuses, and the wording rules used by the UI.
- **Read-only API** — six `GET /api/v1` endpoints: health, summary, periods,
  quality, observations, and export. Export is disabled by default.

## Data

### Source and editions

The source is the Department of Food and Public Distribution (DFPD)
**Foodgrains Bulletin**. Five editions are pinned in
[`config/editions.json`](./config/editions.json) and imported:

| Edition | Monthly table | Cumulative table |
|---|---|---|
| May 2026 | printed p. 15 / PDF p. 18 | printed p. 16 / PDF p. 19 |
| June 2026 | printed p. 15 / PDF p. 18 | printed p. 16 / PDF p. 19 |
| July 2026 | printed p. 15 / PDF p. 18 | printed p. 16 / PDF p. 19 |
| August 2026 | printed p. 15 / PDF p. 18 | printed p. 16 / PDF p. 19 |
| September 2026 | printed p. 15 / PDF p. 18 | printed p. 16 / PDF p. 19 |

October 2026 is treated as a Draft and quarantined from reads: no October
observations are imported, and the database reports `quarantined: 0`.

### Pinned files

Each edition entry stores the source URL, SHA-256, byte count, table pages,
expected row count, and unit. Ingestion refuses a PDF whose byte count or
SHA-256 differs from the pinned value. A cached PDF under `data/raw` is
re-verified before reuse. Network failures retry up to three times; a hash or
size mismatch is never retried. The PDFs and extracted values are not committed
to Git, and CI caches only the verified raw PDFs.

### Scheduled bulletin check

[`.github/workflows/check-bulletins.yml`](./.github/workflows/check-bulletins.yml)
runs weekly (Mondays at 03:17 UTC) and on manual `workflow_dispatch`. It has
read-only repository permissions, uses no secrets, and does not touch the
database, import data, or deploy anything. `scripts/check_bulletins.py`
(also available as `npm run data:check`):

- re-downloads every pinned PDF in `config/editions.json` and verifies its
  exact byte count and SHA-256 (`PDS_DATA_DIR` and cached PDFs are not used);
- posts to DFPD's Food Grain Bulletin listing (`SelectCategory=5`,
  `languageId=1`), confirms each pinned edition is still listed at the same
  URL, and reports newer listing editions missing from the config;
- exits non-zero with a clear message on a byte/SHA-256 mismatch, a changed or
  missing pinned listing, an unconfigured edition within or after the pinned
  range, or an unreachable listing.

Network errors retry up to three attempts; byte-count or SHA-256 mismatches fail
immediately and are never retried. On 2026-12-17 the listing returned 142
entries and showed October 2026 (uploaded 13 Nov 2026) as newer than the pinned
May-September 2026 set, so the check reports October 2026 as not in config and
fails until an edition is reviewed and pinned.

### Units, windows, and blanks

- All quantities are **thousand tons**, exactly as printed.
- **Month** means “for the month of …”; **cumulative** means “up to the month
  of …” within the bulletin's fiscal-year labelling.
- A blank source cell is stored as `NULL`, never zero, and is shown as an em
  dash. Two September 2026 Odisha distribution cells (AAY and PHH, monthly
  table) are blank and therefore provisional.

### Reconciliation checks

Checks compare integer thousandths without changing source values. A difference
is classified as `rounding` when `2 × |difference| ≤` the number of rounded
quantities in the comparison; otherwise it is `material`. The inclusive
thresholds are:

| Check | Comparison | Rounded quantities | Threshold |
|---|---|---|---|
| (a) | Printed Total vs the sum of the 36 State/UT rows | 37 | ±0.0185 |
| (b) | Printed row components vs the printed row Total | 4 | ±0.002 |
| (c) | Cumulative(N) − cumulative(N−1) vs monthly(N) | 3 | ±0.0015 |

Material within-edition differences and missing cells make an observation
provisional. Rounding differences do not. Cross-edition checks are
status-neutral.

## Known data limitations

- **Distribution does not reconcile across editions.** The quality API reports
  117 matching, 325 mismatching, and 2 not-comparable distribution comparisons
  out of 444. The UI therefore never presents a distribution series or chart.
- **The bulletin's internal year labels conflict.** All 3,960 imported rows
  carry `reportingPeriodStatus: "conflicting"`. The fiscal-year and period
  labels have not been confirmed by DFPD.
- **August 2026 cumulative and monthly tables differ.** Check (c) records 91
  material and 49 rounding differences for August. The same pattern appears in
  other editions; these are reported as arithmetic differences, not as evidence
  of error or wrongdoing.
- **September 2026 Odisha has two blank distribution cells.** The monthly AAY
  and PHH cells are blank; the row remains visible with em dashes and is
  provisional.
- **No merged historical series.** Editions and windows are not combined into a
  comparable series, and no trend line is drawn.

## Architecture

```text
DFPD PDFs (pinned SHA-256)
  -> scripts/ingest_bulletin.py        verify size + hash, cache data/raw
  -> scripts/extract_state_tables.py
                                       Poppler text -> data/staging/extractions
  -> scripts/import_data.mjs           checks + reconciliation -> PostgreSQL
  -> Next.js server components         src/lib/postgres-ui.ts
  -> /api/v1 JSON                      Zod-validated, rate limited
  -> Browser UI                        overview, explorer, compare, quality
```

Folder map:

| Path | Contents |
|---|---|
| `config/` | Pinned edition metadata. |
| `scripts/` | Ingest, extract, import, migrate, and CI assertion scripts. |
| `db/migrations/` | Transactional PostgreSQL migrations. |
| `src/app/` | App Router pages and `/api/v1` route handlers. |
| `src/lib/` | Data access, schemas, rate limiting, and metric helpers. |
| `src/components/` | Tables, notices, and the application shell. |
| `tests/e2e/`, `tests_node/`, `tests_python/` | End-to-end, Node, and Python tests. |

See [`docs/architecture.md`](./docs/architecture.md) for the database overview,
data modes, security headers, and rate-limit behaviour.

## Tech stack

Versions are read from `package.json`:

| Layer | Technology |
|---|---|
| Runtime | Node.js `>=22 <23` |
| Framework | Next.js 16.5.1 (App Router; standalone for Docker/local, Vercel-managed output on Vercel) |
| UI | React 19.3.1, React DOM 19.3.1, Tailwind CSS 4.3.5 |
| Language | TypeScript 6.0.3 |
| Validation | Zod 4.6.7 |
| Database | PostgreSQL 17 (CI service and Compose), `pg` 8.23.1 |
| Tests | Vitest 5.1.2, `@vitest/coverage-v8` 5.1.2, Playwright 1.65.2 |
| Lint | ESLint 9.39.5 with `eslint-config-next` 16.5.1 |
| Data scripts | Python 3.12+ standard library, Poppler `pdftotext`/`pdfinfo` |

No chart library is used. The UI renders tables and CSS-styled summaries.

## Quick start

Prerequisites:

- Node.js 22.x and npm.
- Python 3.12+. The npm scripts resolve an interpreter via `PYTHON` (if set),
  `python3`, `python`, or `py -3`, so a Windows install without a `python3`
  command also works.
- Poppler's `pdftotext` and `pdfinfo`. Xpdf tools with the same names are
  rejected. Leave `POPPLER_BIN` unset or commented out when Poppler is first on
  `PATH`; otherwise set it to the Poppler `bin` directory in your shell or in
  `.env`.
- An empty PostgreSQL database (17 or later) and its connection string.
- Git.

### Windows PowerShell

```powershell
git clone https://github.com/sohansourab/pds-insight.git
cd pds-insight
Copy-Item .env.example .env
# Edit .env: replace the DATABASE_URL placeholders with your connection string.
npm ci
npm run db:migrate
npm run data:ingest -- --all-configured
npm run data:extract
npm run data:import
npm run dev
```

Open <http://localhost:3000>.

If your local PostgreSQL does not use TLS, append `?sslmode=disable` to
`DATABASE_URL` in `.env` for local development only. Do not use
`sslmode=disable` for a hosted database.

To override a variable for one command in PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://user:password@localhost:5432/pds_insight?sslmode=disable"
npm run db:migrate
```

### macOS and Linux

The commands are the same after cloning; only the copy and environment syntax
differ:

```sh
git clone https://github.com/sohansourab/pds-insight.git
cd pds-insight
cp .env.example .env
# Edit .env: replace the DATABASE_URL placeholders.
npm ci
npm run db:migrate
npm run data:ingest -- --all-configured
npm run data:extract
npm run data:import
npm run dev
```

For a one-command override:

```sh
DATABASE_URL="postgresql://user:password@localhost:5432/pds_insight?sslmode=disable" npm run db:migrate
```

The first ingest downloads about 24 MB of PDFs. Re-running it re-verifies and
reuses the cached files. The import is idempotent; a second run leaves the
counts and checksums unchanged.

The migration, import, and Python scripts read repository-root `.env`; a
variable already set in your shell takes precedence over `.env`.

### Legacy local-review mode

`PDS_DATA_MODE=local-review` is a development-only legacy mode that reads the
ignored May 2026 staging JSON. It is rejected when `NODE_ENV=production`, and
its observation API and export are disabled. It is not part of the quick start.

## Environment variables

| Name | Required | Example placeholder | Description |
|---|---|---|---|
| `DATABASE_URL` | Yes in `postgres` mode | `postgresql://pds_user:replace-me@localhost:5432/pds_insight` | Connection string used by migrations and import; fallback runtime connection when `DATABASE_URL_POOLED` is unset. |
| `DATABASE_URL_POOLED` | No | `postgresql://pds_user:replace-me@pooler.example.com:5432/pds_insight` | Preferred runtime connection when set (API and server components). |
| `PDS_DATA_MODE` | No (default `postgres`) | `postgres` | `postgres`, `demo`, or legacy `local-review`. |
| `PDS_ALLOW_EXPORT` | No (default `false`) | `false` | Must remain `false` until reuse permission is confirmed. |
| `PDS_REUSE_PERMISSION_CONFIRMED` | No (default `false`) | `false` | Second gate for the export endpoint. |
| `PDS_DATA_DIR` | No (default `./data`) | `./data` | Raw PDFs, retrieval reports, and staging extracts. |
| `PDS_BULLETIN_EDITION` | No (default `May 2026`) | `May 2026` | Edition for single-edition ingest. Ignored by `--all-configured`. |
| `PDS_BULLETIN_URL` | No | `https://dfpd.gov.in/...pdf` | URL for single-edition ingest. Ignored by `--all-configured`. |
| `POPPLER_BIN` | No | `/path/to/poppler/bin` | Poppler `bin` directory when its tools are not first on `PATH`. Leave unset/commented to use `PATH`. |
| `PYTHON` | Only to override | `py -3` | Python command the npm scripts run instead of trying `python3`, `python`, then `py -3`. |
| `POSTGRES_PASSWORD` | Only for Compose | `replace-me` | Password for the local Compose database. |

Note: for deployment, append `?sslmode=verify-full` to both database URLs so
the certificate and hostname are verified. The CI service container uses
`sslmode=disable` only because it is disposable and local.

## Scripts reference

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Next.js development server. |
| `npm run build` | Build production output (standalone unless `VERCEL` is set). |
| `npm run start` | Prepare and start the standalone server after a build. |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | Run `tsc --noEmit`. |
| `npm test` | Run Vitest and the Node tests. |
| `npm run test:coverage` | Run the same tests with V8 coverage thresholds. |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run test:python` | Run the Python unit tests. |
| `npm run e2e` | Run Playwright against the configured PostgreSQL data. |
| `npm run db:migrate` | Apply pending SQL migrations. |
| `npm run data:check` | Re-download pinned PDFs (size + SHA-256) and check the DFPD listing for URL changes or new editions; no database or import. |
| `npm run data:ingest` | Retrieve and verify bulletins; `-- --all-configured` uses all pinned editions. |
| `npm run data:extract` | Extract the configured monthly and cumulative tables. |
| `npm run data:import` | Import staging JSON into PostgreSQL. |
| `node scripts/run-python.mjs scripts/check_bulletins.py` | Run the bulletin availability check with the resolved Python interpreter. |
| `node scripts/run-python.mjs scripts/ingest_bulletin.py [--all-configured]` | Run ingest with the resolved Python interpreter. |
| `node scripts/run-python.mjs scripts/extract_state_tables.py` | Run extraction with the resolved Python interpreter. |
| `node scripts/python_command.mjs` | Resolver module for `PYTHON`, `python3`, `python`, and `py -3`. |
| `scripts/poppler.py` | Resolver module used by both Python scripts. |
| `scripts/env_file.py` | Loads repository-root `.env` values for the Python scripts. |
| `node scripts/migrate.mjs` | Migration runner used by `db:migrate`. |
| `node scripts/import_data.mjs` | Import runner used by `data:import`. |
| `node scripts/import_logic.mjs` | Pure reconciliation helpers imported by tests and the importer. |
| `node scripts/prepare-standalone.mjs` | Copies static assets into the standalone build. |
| `node scripts/smoke_check.mjs <base-url>` | Smoke-check every page and `/api/v1` route: status codes, pinned counts, no demo strings, nonce CSP, static API CSP, HSTS, and other security headers. |
| `node scripts/ci/assert-import.mjs` | Prints and asserts CI import counts. |

## API reference

All endpoints are read-only `GET` requests. Base URL:
`http://localhost:3000/api/v1`.

### `GET /health`

```bash
curl http://localhost:3000/api/v1/health
```

```json
{
  "status": "ready",
  "mode": "postgres",
  "counts": {
    "editions": 5,
    "observations": 3960
  }
}
```

Returns `200` with edition and observation counts when the `observations`
table exists and is readable (counts are `0` on a migrated but empty database).
Returns `503 NOT_READY` when that table is missing and `403 MODE_FORBIDDEN`
outside PostgreSQL mode.

### `GET /summary`

```bash
curl http://localhost:3000/api/v1/summary
```

```json
{
  "mode": "postgres",
  "editionCount": 5,
  "editions": ["May 2026", "June 2026", "July 2026", "August 2026", "September 2026"],
  "states": 36,
  "observationCountsByStatus": {
    "validated": 3958,
    "provisional": 2,
    "quarantined": 0,
    "pending": 0,
    "total": 3960
  },
  "lastIngestion": "2026-12-15T15:22:06.001Z"
}
```

### `GET /periods`

```bash
curl http://localhost:3000/api/v1/periods
```

Trimmed response (one of five editions):

```json
{
  "mode": "postgres",
  "count": 5,
  "periods": [
    {
      "edition": "May 2026",
      "sha256Prefix": "78d1826eb344",
      "sourceUrl": "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf",
      "retrievedAt": "2026-12-15T14:10:32.556Z",
      "windows": [
        {"type": "month", "printedPage": 15, "pdfPage": 18, "observationCount": 396},
        {"type": "cumulative", "printedPage": 16, "pdfPage": 19, "observationCount": 396}
      ]
    }
  ]
}
```

### `GET /quality`

```bash
curl http://localhost:3000/api/v1/quality
```

Trimmed response (one edition and one material issue shown; `crossEditionIssues`
is omitted here):

```json
{
  "mode": "postgres",
  "editions": [
    {
      "edition": "May 2026",
      "issueCount": 64,
      "counts": [
        {"type": "aggregate_total_mismatch", "category": "within_edition", "severity": "rounding", "count": 15},
        {"type": "cumulative_monthly_delta_not_applicable", "category": "cross_edition", "severity": "informational", "count": 1},
        {"type": "row_component_total_mismatch", "category": "within_edition", "severity": "rounding", "count": 48}
      ]
    }
  ],
  "distributionFlag": {
    "active": true,
    "message": "distribution: does not reconcile across editions",
    "matches": 117,
    "mismatches": 325,
    "notComparable": 2,
    "comparisons": 444
  },
  "materialIssues": [
    {
      "edition": "June 2026",
      "issueCode": "cumulative_monthly_delta_mismatch",
      "category": "cross_edition",
      "severityClass": "material",
      "windowType": "month",
      "stateLabel": "Total",
      "sourceRowNumber": null,
      "measure": "distribution",
      "beneficiaryCategory": "TOTAL",
      "column": "distribution.total",
      "printedValue": "3742.452",
      "computedValue": "4831.758",
      "difference": "1089.306",
      "unit": "thousand tons"
    }
  ]
}
```

### `GET /observations`

Query parameters:

| Name | Values | Default |
|---|---|---|
| `edition` | Edition label, e.g. `May 2026` | none |
| `window` | `month` or `cumulative` | none |
| `state` | Case-insensitive State/UT label search | none |
| `measure` | `allocation`, `offtake`, `distribution` | none |
| `category` | `AAY`, `PHH`, `TIDE_OVER`, `TOTAL` | none |
| `scheme` | Scheme label, e.g. `NFSA` | none |
| `sort` | `state`, `edition`, `measure`, `category`, `quantity` | none |
| `order` | `asc` or `desc` | `asc` |
| `limit` | 1–100 | `50` |
| `offset` | 0–100000 | `0` |

```bash
curl "http://localhost:3000/api/v1/observations?window=month&limit=1"
```

```json
{
  "mode": "postgres",
  "total": 1980,
  "count": 1,
  "limit": 1,
  "offset": 0,
  "edition": null,
  "windowType": "month",
  "observations": [
    {
      "id": "320",
      "stateLabel": "A & N Island",
      "normalizedStateKey": "a and n island",
      "stateCode": null,
      "scheme": "NFSA",
      "beneficiaryCategory": "AAY",
      "measure": "allocation",
      "originalQuantity": "0.132",
      "originalUnit": "thousand tons",
      "normalizedQuantity": null,
      "normalizedUnit": null,
      "reportingPeriodLabel": "Offtake and Distribution of foodgrains for 2026-27 as against the allocation for the month of May, 2026 under NFSA",
      "windowType": "month",
      "reportingPeriodStatus": "conflicting",
      "measureDefinitionStatus": "source-defined",
      "sourceEdition": "May 2026",
      "sourceUrl": "https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf",
      "printedPage": 15,
      "pdfPage": 18,
      "sourceRowNumber": "30",
      "validationStatus": "validated",
      "materialIssueCount": 0
    }
  ],
  "printedTotal": null
}
```

When both `edition` and `window` are supplied, `printedTotal` contains the
source-printed Total row for that table.

### `GET /export`

```bash
curl -i http://localhost:3000/api/v1/export
```

```json
{
  "error": "Exports are disabled until reuse permission is confirmed.",
  "code": "EXPORT_DISABLED"
}
```

Status `403` unless `PDS_ALLOW_EXPORT=true` and
`PDS_REUSE_PERMISSION_CONFIRMED=true` in PostgreSQL mode. A CSV response is
returned only then. A `RangeError` while building a large CSV returns
`413 EXPORT_TOO_LARGE`.

### Status codes and error codes

| Status | Code | Meaning |
|---|---|---|
| 200 | — | Success. |
| 400 | `INVALID_FILTERS` | Invalid query parameter or pagination value. |
| 403 | `MODE_FORBIDDEN` | The active data mode does not serve this endpoint. |
| 403 | `EXPORT_DISABLED` | Export flags are not enabled. |
| 403 | `EXPORT_NOT_ALLOWED` | The active mode cannot export. |
| 413 | `EXPORT_TOO_LARGE` | CSV output exceeded an internal range limit. |
| 429 | `RATE_LIMITED` | More than 60 requests in 60 seconds from one IP. |
| 500 | `INTERNAL_ERROR` | Unhandled data access failure. |
| 503 | `NOT_READY` | The configured dataset cannot be read. |

Error responses have the shape
`{"error": "...", "code": "...", "issues": [...]}`; `issues` appears for
validation failures.

### Rate limiting

Each `/api/v1` route allows 60 requests per 60 seconds per client IP. The IP is
the first valid `x-forwarded-for` token, otherwise a shared `unknown` bucket.
A rejected request returns `429`, `Retry-After` in seconds, and:

```json
{"error": "Too many requests. Try again later.", "code": "RATE_LIMITED"}
```

The counter is in memory per server instance and resets on restart. Hosted
deployments also need a provider-level limit.

## Testing

```bash
npm test                  # 83 Vitest tests + 17 Node tests
npm run test:coverage     # same tests with coverage thresholds
npm run test:python       # 50 Python tests, 0 skips with Poppler installed
npx playwright install chromium
npm run e2e               # 11 Playwright tests against PostgreSQL-mode data
```

`npm run e2e` starts the dev server on `127.0.0.1` when none is running (the
dev server allows that origin in `next.config.ts`); CI runs the same tests
against the production build.

Coverage is scoped to `src/lib` with thresholds of 52% statements, 49%
branches, 54% functions, and 53% lines. On a clean checkout the suite measured
54.22% / 52.24% / 55.91% / 54.88%.

CI in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs four jobs:

- **quality** — `npm ci`, lint, typecheck, coverage tests, and Python tests with
  `poppler-utils` installed.
- **integration** — PostgreSQL 17 service, migrations, verified ingest,
  extraction, import of five editions, count assertions, and a second import
  that must produce an identical snapshot.
- **e2e** — rebuilds the dataset, builds the production app, installs Chromium,
  runs Playwright, and uploads the HTML report on failure.
- **audit** — `npm audit --audit-level=high`.

The workflow does not deploy and does not access production secrets.

The separate weekly source check in
[`.github/workflows/check-bulletins.yml`](./.github/workflows/check-bulletins.yml)
re-downloads the pinned PDFs, verifies their byte counts and SHA-256, and checks
the DFPD listing for changed URLs or new unconfigured editions. It uses no
secrets and performs no import or deployment; a new edition such as October 2026
fails the check until it is reviewed and added to `config/editions.json`.

## Deployment

**Status: not deployed.** Intended target: Vercel for the Next.js app and Neon
for PostgreSQL. The production server needs only Node.js 22 and PostgreSQL;
Python and Poppler are used only for ingestion, extraction, and tests, never
during the Vercel build. Migrations and imports run against the **direct** Neon
URL from your machine or CI; the Vercel runtime uses `DATABASE_URL_POOLED`.
Both Neon URLs must include `sslmode=verify-full`.

Manual steps (details and the environment-variable table are in
[`docs/deployment.md`](./docs/deployment.md)):

1. Create the Neon database and copy the pooled and direct URLs.
2. From a local clone with `DATABASE_URL` set to the direct URL, run
   `npm run db:migrate`, `npm run data:ingest -- --all-configured`,
   `npm run data:extract`, and `npm run data:import`.
3. Import the GitHub repository in Vercel, keep the Next.js preset and Node.js
   22.x, and set `DATABASE_URL_POOLED`, `PDS_DATA_MODE=postgres`,
   `PDS_ALLOW_EXPORT=false`, and `PDS_REUSE_PERMISSION_CONFIRMED=false`.
4. Deploy, then check `GET /api/v1/health` and run
   `node scripts/smoke_check.mjs https://<deployment>`.
5. Add provider-level rate limiting (the app limiter is per server instance)
   and verify the security headers.

See [`docs/deployment.md`](./docs/deployment.md) for the current constraints and
readiness checklist.

## Data licensing and attribution

The data comes from the DFPD Foodgrains Bulletin. The NFSA/SCAN
[Copyright Policy](https://nfsa.gov.in/policies/copyright-policy), checked on
2026-12-16, states:

> “Copyright and reuse of material on this portal shall be governed by the
> Department's approved copyright policy and applicable law.”

> “Before reproducing third-party material, obtain permission from the
> respective copyright holder. The final policy text and any reuse licence must
> be approved by the Department.”

In short: government publication does not by itself grant an open-data licence
for bulk extraction or redistribution. **Reuse permission from DFPD has not
been confirmed; export is disabled.** The footer repeats that notice. The
application shows attribution
(“Source: DFPD Foodgrains Bulletin, May–September 2026 editions”) and keeps the
source URL, page, edition, and SHA-256 with the data.

The code license does not cover the DFPD data. See [License](#license).

## Roadmap

- Support older bulletin layouts after their table structure is reviewed.
- Add the final October 2026 edition if DFPD publishes it and its labels are
  verified.
- Enable CSV export only after written reuse permission.
- Add additional official sources only after their terms and field definitions
  are verified.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the short workflow and rules. Do
not commit PDFs, staging extracts, database dumps, credentials, or any `.env`
file.

## Security

Do not include secrets, credentials, connection strings, or personal data in
public issues. See [SECURITY.md](./SECURITY.md) for private reporting steps;
never post vulnerability details or sensitive data in a public issue.

## License

The source code in this repository is licensed under the
[MIT License](./LICENSE), Copyright (c) 2026 Sohan Sourab Koppala. This license
covers the code only. It does not cover the DFPD Foodgrains Bulletin PDFs,
extracted data, or other Department of Food and Public Distribution material,
which remains subject to DFPD's own copyright and reuse terms; see
[Data licensing and attribution](#data-licensing-and-attribution).
