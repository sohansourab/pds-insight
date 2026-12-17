# PDS Insight — architecture

This document describes the implemented data flow, database shape, data modes,
and request controls. It reflects the code in `scripts/`, `db/migrations/`,
`src/lib/`, and `src/app/` as of 2026-12-17.

## System diagram

```mermaid
flowchart LR
  A["DFPD Foodgrains Bulletin PDFs<br/>5 editions, pinned SHA-256"] --> B["ingest_bulletin.py<br/>host/redirect checks, 20 MiB limit,<br/>size + SHA-256 verification"]
  B --> C["data/raw<br/>PDF + retrieval report"]
  C --> D["extract_state_tables.py<br/>Poppler pdftotext/pdfinfo"]
  D --> E["data/staging/extractions<br/>monthly + cumulative JSON"]
  E --> F["import_data.mjs<br/>schema checks, reconciliation,<br/>idempotent import"]
  F --> G[("PostgreSQL<br/>observations + issues")]
  G --> H["Next.js server components<br/>src/lib/postgres-ui.ts"]
  G --> I["/api/v1 read-only JSON<br/>rate limited"]
  H --> J["Browser UI<br/>overview, explorer, compare,<br/>data quality, methodology"]
  I --> J
```

The pipeline is deliberately split into four commands so each step can be
inspected independently. No step redistributes source PDFs: `data/` is
git-ignored, and CI downloads pinned bulletins into a cache keyed by their
SHA-256 values.

A separate read-only check, `scripts/check_bulletins.py`, runs weekly and on
manual dispatch through `.github/workflows/check-bulletins.yml`. It re-downloads
each pinned PDF and verifies exact bytes and SHA-256, then fetches the DFPD
Food Grain Bulletin listing to detect changed URLs, missing pinned editions, or
newer unconfigured editions. It touches no database, performs no import, uses
no secrets, and fails clearly on any mismatch or new edition. Network errors
retry up to three times; byte-count and SHA-256 mismatches are never retried.

## Folder map

| Path | Purpose |
|---|---|
| `config/editions.json` | Pinned edition metadata: source URL, SHA-256, byte count, table pages, expected rows and units. |
| `db/migrations/` | Transactional SQL migrations applied by `scripts/migrate.mjs`. |
| `scripts/ingest_bulletin.py` | Retrieves or reuses a pinned PDF, verifies size and hash, writes a retrieval report. |
| `scripts/check_bulletins.py` | Re-downloads pinned PDFs to verify size/hash and checks the DFPD listing for URL changes or new editions without importing. |
| `scripts/extract_state_tables.py` | Extracts the monthly and cumulative State/UT tables to staging JSON. |
| `scripts/import_data.mjs` | Validates staging, computes reconciliation issues, writes PostgreSQL rows idempotently. |
| `scripts/import_logic.mjs` | Pure helpers for thousandths comparison, rounding severity, and observation keys. |
| `scripts/poppler.py` | Resolves Poppler `pdftotext`/`pdfinfo` and rejects Xpdf. |
| `scripts/env_file.py` | Loads repository-root `.env` values for the Python CLI scripts without overriding the environment. |
| `scripts/run-python.mjs` | Runs Python scripts/modules with the first working interpreter (`PYTHON`, `python3`, `python`, `py -3`). |
| `scripts/python_command.mjs` | Pure interpreter resolution helpers used by the runner and Node tests. |
| `scripts/migrate.mjs` | Applies SQL migrations and records applied names. |
| `scripts/smoke_check.mjs` | Post-deploy smoke check for pages, APIs, counts, demo strings, and security headers. |
| `scripts/ci/assert-import.mjs` | Asserts edition, observation, geography, null, and issue counts in CI. |
| `src/instrumentation.ts` | Runs startup environment validation (Zod) and exits with code 1 on failure. |
| `src/app/` | App Router pages and `/api/v1` route handlers. |
| `src/lib/` | Data access, validation, PostgreSQL queries, API schemas, rate limiting, and metric helpers. |
| `src/components/` | Tables, notices, and application shell. |
| `tests/e2e/` | Playwright specs that run against the PostgreSQL-mode app. |
| `tests_node/` | Node test runner checks for import, reconciliation, Python interpreter resolution, and the smoke check. |
| `tests_python/` | Python unit tests for retrieval, bulletin checking, extraction, Poppler resolution, and `.env` loading. |

## Data flow

1. **Ingest.** `ingest_bulletin.py` accepts only HTTPS PDFs under the official
   DFPD bulletin upload directory. Redirects are re-checked, responses are
   capped at 20 MiB, and the downloaded bytes must match the configured byte
   count and SHA-256 before a file is staged. A cached PDF under `data/raw` is
   re-verified the same way. Network failures retry up to three times; a hash
   or size mismatch is never retried.
2. **Extract.** `extract_state_tables.py` renders the configured
   monthly and cumulative pages with Poppler, checks the table title, unit,
   row count, row labels, and numeric field widths, and writes JSON under
   `data/staging/extractions/`. Blank source cells stay blank.
3. **Import.** `import_data.mjs` loads the staging JSON, computes within- and
   cross-edition checks, and writes normalized records to PostgreSQL. The
   import is idempotent: re-running it against the same source versions
   produces the same counts and checksums (asserted in CI).
4. **Serve.** Server components in `src/lib/postgres-ui.ts` read through a
   shared `pg` pool. `/api/v1` handlers validate filters with Zod, return typed
   JSON errors, and apply the rate limit described below. The pool reads
   `DATABASE_URL_POOLED` first and falls back to `DATABASE_URL`, with `max: 5`,
   `connectionTimeoutMillis: 3_000`, `idleTimeoutMillis: 10_000`, and
   `allowExitOnIdle: true`.

## Database overview

The schema has eight application tables plus `schema_migrations`:

| Table | Role |
|---|---|
| `source_publications` | Canonical publication identity (publisher, title, canonical URL, source kind). |
| `source_versions` | One row per edition/hash, with retrieval and revision metadata. |
| `ingestion_runs` | Import attempt status, extractor version, and the stored reconciliation report. |
| `geographies` | Country/State/UT labels and optional source codes. |
| `schemes` | Scheme labels (`NFSA` in the imported editions). |
| `commodities` | Commodity labels; the imported bulletin rows do not split grain at this level. |
| `observations` | One row per edition, window, geography, scheme, measure, category, and source row; quantities remain decimal strings converted to `NUMERIC(18,3)`. |
| `validation_issues` | Within-edition, cross-edition, and missing-cell checks with severity class and context. |

Key constraints:

- `observations.original_value` is nullable; a blank source cell is stored as
  `NULL` and is never coerced to zero.
- The natural key includes `window_type` and `source_row_number`, so the same
  State/UT can appear once per monthly and cumulative table.
- `source_versions` is unique on publication, edition label, and SHA-256;
  `ingestion_runs` is unique per source version, which makes repeat imports
  idempotent.
- Distribution rows cannot use the `TIDE_OVER` category.

## Data modes

| Mode | Behaviour |
|---|---|
| `postgres` (default) | Reads the migrated database. APIs and the UI expose only `validated` and `provisional` observations. Requires `DATABASE_URL` or `DATABASE_URL_POOLED`. |
| `demo` | Serves a three-row May 2026 review excerpt from `src/lib/demo-data.ts`. No database required. APIs and export are disabled. |
| `local-review` | Legacy development-only mode that reads the ignored May 2026 staging JSON. Rejected when `NODE_ENV=production`; its observation API and export are disabled. |

The application validates `PDS_DATA_MODE`, `PDS_ALLOW_EXPORT`, and
`PDS_REUSE_PERMISSION_CONFIRMED` at startup through
`src/lib/env.ts`. Invalid or missing values make `src/instrumentation.ts` print
a clear error naming the variable (never its value) and exit with code 1
before serving requests.

`scripts/migrate.mjs` and `scripts/import_data.mjs` read repository-root
`.env` through `process.loadEnvFile`; the Python CLI scripts call
`scripts/env_file.py` with the same precedence: variables already present in
the process environment win over `.env`. The npm `data:ingest`,
`data:extract`, and `test:python` entries run through `scripts/run-python.mjs`,
which resolves `PYTHON`, then `python3`, `python`, and `py -3`.

## HTTP security headers

- `next.config.ts` sets HSTS (`max-age=63072000; includeSubDomains; preload`),
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive
  `Permissions-Policy` on all routes.
- `/api/:path*` responses use a static CSP:
  `default-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
- Rendered pages get a per-request nonce CSP from `src/proxy.ts`
  (`script-src 'self' 'nonce-…' 'strict-dynamic'`). Inline styles remain
  allowed because the UI and Next.js use style attributes, which nonces do not
  cover. Development adds `'unsafe-eval'` and `ws: wss:` for the dev server.
- `allowedDevOrigins` in `next.config.ts` permits `127.0.0.1` in development so
  the local Playwright run can load dev resources; it has no effect on
  production builds.

## Rate limiting

All `/api/v1` handlers call `enforceRateLimit` in `src/lib/rate-limit.ts`:

- 60 requests per 60-second sliding window per client IP.
- The client IP is the first valid `x-forwarded-for` token; otherwise all
  callers share an `unknown` bucket.
- Rejected requests return HTTP 429 with
  `{"error":"Too many requests. Try again later.","code":"RATE_LIMITED"}` and
  a `Retry-After` header in seconds.
- State is in-memory and per server instance. It resets on restart/cold start
  and is not shared across instances, so a hosted deployment also needs a
  provider-level limit. `x-forwarded-for` must come from a trusted proxy for
  the per-IP behaviour to be meaningful.

## API error model

API handlers return `{ "error": string, "code": string, "issues"?: unknown }`.
Codes are `INVALID_FILTERS` (400), `MODE_FORBIDDEN` (403),
`EXPORT_DISABLED` / `EXPORT_NOT_ALLOWED` (403), `EXPORT_TOO_LARGE` (413),
`RATE_LIMITED` (429), `NOT_READY` (503), and `INTERNAL_ERROR` (500).
`/api/v1/health` wraps the same conditions as
`{"status":"not-ready", ...}`. In PostgreSQL mode it returns `200` with edition
and observation counts when the `observations` table is readable (counts can
be `0` on a migrated but empty database), `503 NOT_READY` when the table is
missing, and `403 MODE_FORBIDDEN` in other data modes.

## Runtime packaging

`next.config.ts` sets `output: "standalone"` only when `VERCEL` is unset, so
Docker and local `npm start` use `.next/standalone/server.js` while Vercel
builds use its own output. The runtime imports no Python or Poppler scripts
and runs no ingest/extract/import code. A local build copies a root `.env` into
`.next/standalone/.env`; `.dockerignore` excludes `.env` from the Docker build
context.

## Related documents

- [Data source specification](./data_source_spec.md)
- [Metrics specification](./metrics_spec.md)
- [Implementation plan](./implementation_plan.md)
- [Deployment notes](./deployment.md)
