# PDS Insight

Evidence-first analysis of foodgrain allocation, offtake, and distribution
reported for India's Public Distribution System.

## Current evidence status

The default mode reads the five imported DFPD Foodgrains Bulletin editions
(May–September 2026) from PostgreSQL and displays their State/UT rows as
published. Report labels conflict across editions, the State/UT
“Distribution” measure is operationally undefined and does not reconcile
across editions, and reuse permission is unresolved. Accordingly, the app
never presents a distribution series or a merged cross-edition time series,
and CSV exports stay disabled. Set `PDS_DATA_MODE=demo` for the three-row
review excerpt or `PDS_DATA_MODE=local-review` for the development-only
staging extract.

The current data-source and metric evidence is documented in
[`docs/data_source_spec.md`](./docs/data_source_spec.md) and
[`docs/metrics_spec.md`](./docs/metrics_spec.md).

## Local development

Requirements: Node.js 22.x and npm. Python 3.12 and Poppler's `pdftotext` and
`pdfinfo` commands are needed for bulletin staging/extraction and the Python
tests. Git for Windows ships Xpdf under the same command names; set
`POPPLER_BIN` to the Poppler `bin` directory when Poppler is not first on
`PATH`. The scripts reject non-Poppler tools.

```sh
npm ci
npm run dev
```

Open <http://localhost:3000>. The default database mode needs `DATABASE_URL`
(or `DATABASE_URL_POOLED`) in `.env`. Demo mode does not require PostgreSQL:
start with `PDS_DATA_MODE=demo`.

To smoke-test the standalone production output locally:

```sh
npm run build
npm run start
```

Quality checks:

```sh
npm run lint
npm run typecheck
npm test
npm run test:python
npm run build
```

Playwright checks can be run with `npm run e2e` after installing its Chromium
browser with `npx playwright install chromium`.

## Source staging

The ingestion command accepts only HTTPS PDF URLs under the official DFPD
Foodgrains Bulletin upload directory. It enforces redirect-host/path checks,
a 20 MiB limit, records HTTP metadata and a SHA-256 checksum, extracts PDF text
for review, and creates a timestamped JSON report. It does not create numeric
records.

```sh
PDS_BULLETIN_URL='https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf' \
PDS_BULLETIN_EDITION='May 2026' \
npm run data:ingest
```

The raw PDF and review artifacts are written beneath `data/`, which is ignored
by Git. Five editions are pinned in `config/editions.json` and imported with
`npm run data:import`; October 2026 is quarantined. Do not treat successful
retrieval or extraction as permission to redistribute the source. When a
pinned PDF already exists under `data/raw` and matches its configured SHA-256,
ingestion reuses it without a network request. Network failures are retried up
to three times; a hash or byte-count mismatch fails immediately and is never
retried.

The source-specific May 2026 parser is restricted to the reviewed PDF checksum
and PDF pages 17–18 (printed pages 14–15). It preserves source decimal strings,
checks the 36 State/UT labels and 11 numeric fields per row, extracts four
source-reported prior-year rows from the all-scheme summary, records printed
totals, and reports arithmetic differences without changing values or applying
a tolerance:

```sh
python3 scripts/extract_may_2026_state_table.py
```

The output is written to ignored `data/staging/`; the extractor refuses to
overwrite a different existing result. This is a local review artifact, not a
validated dataset: values have not been independently rekeyed, period labels
conflict, the Distribution definition and reuse terms are unresolved, and
manual review remains required. The staging extract preserves printed totals
only for review and does not establish that the printed periods are comparable.

To display the staged rows in the local development UI, bind it to loopback:

```sh
PDS_DATA_MODE=local-review npm run dev -- --hostname 127.0.0.1
```

Local-review mode is rejected when `NODE_ENV=production`. Its observation API
and exports are disabled; the standard demo remains the default. Do not expose
the development server to a network or treat the local UI as permission to
redistribute source values.

## PostgreSQL

Docker Compose starts PostgreSQL only; the Next.js app runs on the host:

```sh
cp .env.example .env
# Replace POSTGRES_PASSWORD with a unique local password.
docker compose up -d db
```

Set `DATABASE_URL` to the local database connection string and run (in
deployment, append `?sslmode=verify-full` to `DATABASE_URL` and
`DATABASE_URL_POOLED`):

```sh
PDS_DATA_MODE=postgres DATABASE_URL='postgresql://pds_user:YOUR_PASSWORD@localhost:5432/pds_insight' npm run db:migrate
PDS_DATA_MODE=postgres DATABASE_URL='postgresql://pds_user:YOUR_PASSWORD@localhost:5432/pds_insight' npm run dev
```

The migration creates the schema. Five DFPD bulletin editions (May–September
2026) are imported by `npm run data:import` with edition hashes pinned in
`config/editions.json`; the import is idempotent and stores 3,960 observations.
October 2026 remains quarantined and is excluded from reads. Database reads
expose only validated and provisional observations; the database-mode UI keeps
editions, windows, and measures separate and never presents a distribution
series.

Exports require `PDS_ALLOW_EXPORT=true`,
`PDS_REUSE_PERMISSION_CONFIRMED=true`, and PostgreSQL mode. Keep both flags
disabled until source reuse terms have been confirmed by an authorized human.

## Project documentation

- [`docs/data_source_spec.md`](./docs/data_source_spec.md): verified source
  evidence, unresolved questions, official contact research, and a
  human-review-only request draft.
- [`docs/metrics_spec.md`](./docs/metrics_spec.md): metric definitions and
  safeguards; no metrics are computed for the disputed source period.
- [`docs/implementation_plan.md`](./docs/implementation_plan.md): current
  implementation and verification status.
- [`docs/deployment.md`](./docs/deployment.md): deployment preparation and
  production-readiness gates.

No external request, deployment, commit, or push is performed by this project
setup.
