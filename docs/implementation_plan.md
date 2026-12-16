# PDS Insight — implementation plan

## Repository and evidence status

- The existing data-source and metrics specifications were preserved. The
  reviewed DFPD May 2026 bulletin remains the only inspected edition; its
  reporting-year labels conflict, “Distribution” is undefined, and reuse terms
  are unverified.
- The source URL was retrieved again on 2026-12-10 over HTTPS with HTTP 200.
  The PDF was 4,792,746 bytes / 37 pages and its SHA-256 was
  `78d1826eb3443bfaf908f91b56f028ed3c6cef92abbf19761748c698086a4409`.
- A source-specific parser now extracts the State/UT table from printed page 15
  and the earlier-year all-scheme summary from printed page 14 into ignored
  local staging. Both remain manual-review artifacts; the annual summary's
  period labels and coverage are unresolved. No cross-edition series or
  machine-readable alternative has been verified.
- The repository had no established application stack or commit history.
  `origin/main` is unavailable; no second repository was initialized.
- Python 3.12, `pdftotext`, and `pdfinfo` are available for the source parser.
  Node.js/npm are unavailable in the current environment, as are Docker,
  `psql`, and `pg_isready`; current JavaScript build and database testing are
  therefore blocked here.

## Architecture

- Next.js App Router, TypeScript, React, Tailwind CSS, and Recharts.
- An explicitly labelled three-row demo excerpt plus a development-only
  local-review mode that reads ignored staging files; it is production-blocked
  and has no observation API or export access.
- PostgreSQL schema and transactional migration runner for future reviewed
  records. Database mode filters to validated/provisional observations and
  keeps the UI from combining periods in a single demo table.
- Python standard-library retrieval/staging restricted to HTTPS PDFs in
  DFPD's official bulletin directory. It enforces redirect checks and a
  20 MiB limit, captures provenance, extracts text, and parses two reviewed
  page layouts into ignored local staging with manual-review flags.
- CSV download is gated by both database mode and explicit reuse-permission
  configuration. No DFPD request, RTI submission, deployment, commit, or push
  has been made.

## Work plan and acceptance status

1. **Scaffold and configuration — complete.** Next.js/TypeScript application,
   lockfile, environment example, ignore rules, Dockerfile, Compose database,
   and CI workflow are present.
2. **Data contract and source sample — complete for demo scope.** Typed
   observations preserve source values, unit, period label, page references,
   edition, URL, and validation flags. Three visually checked rows are
   included; a full dataset is not claimed.
3. **Ingestion and persistence — partial.** The DFPD PDF staging command
   retrieved the configured bulletin and generated a report with checksum,
   HTTP/PDF metadata, text-extraction information, and review warnings.
   Source-specific extraction now guards both page titles, units, row counts,
   printed labels and field widths. Independent numeric rekeying, reviewed
   record import, and live database migration validation remain unimplemented
   or blocked.
4. **API and analytics — complete for the five read-only database
   endpoints.** `/api/v1/health`, `/api/v1/summary`, `/api/v1/periods`,
   `/api/v1/quality`, and `/api/v1/observations` return live Neon data behind
   Zod response schemas. Observations support `edition`, `window`, `state`,
   `measure`, `category`, `scheme`, `sort` (`state`, `edition`, `measure`,
   `category`, `quantity`), `order` (`asc`, `desc`), and `limit`/`offset` with
   a `total`, and invalid filters return a typed 400. `/quality` carries the measure-level
   distribution flag, material within-edition issues, and cross-edition
   issues. Verified on 2026-12-16 against 5 editions and 3,960 observations.
   Metric safeguards and CSV formula-injection handling are tested. Exports
   remain gated.
5. **Application views — complete for database mode.** Overview summarises
   the five editions and the distribution flag. Explorer filters edition,
   window, measure, and category, with search, accessible sorting, all 36
   State/UT rows plus the printed total, and missing cells shown as an em dash
   with the tooltip “not reported in source”. Compare editions shows only
   monthly allocation and offtake as published per edition, with the
   cross-edition badge and the offtake-to-allocation ratio plus its caveat.
   Data quality exposes the measure-level distribution flag, material cases,
   and missing cells; Methodology states the severity, status, and wording
   rules. The footer carries source attribution and the reuse request. No
   distribution series, merged cross-edition series, map, or export is shown.
6. **Verification and handoff — complete for available tools.** Lint,
   TypeScript, unit tests, Python tests, production dependency audit,
   production build, lockfile dry run, and Playwright E2E have passed. Database
   checks are blocked by missing local services. CI and deployment preparation
   are documented; no public release is authorized or performed.

## Current validation results

- Read-only API smoke checks on 2026-12-16 returned: health
  `editions=5, observations=3960`; summary `validated=3958, provisional=2`;
  periods `5` editions with month/cumulative windows on printed pages 15/16;
  quality `distribution active, 117 matches / 325 mismatches / 2 not
  comparable`; observations pagination `total=3960` and filtered pages with
  `total` preserved. Invalid `limit`/`window` values returned HTTP 400 with
  code `INVALID_FILTERS`.
- On 2026-12-16, lint, TypeScript, 40 Vitest tests, 6 Node import tests, the
  production build, and 8 Playwright tests against the PostgreSQL-mode app all
  passed. The E2E checks cover overview, explorer search/sort, the 36 rows plus
  total, the missing-cell em dash and tooltip, compare badges, the ratio
  caveat, data quality, methodology, and API
  validation/export gating.
- Previous baseline runs passed lint, TypeScript, unit, build, and E2E checks;
  they predate the current local-history chart changes and do not validate them.
- `python3 -m unittest discover -s tests_python -v` — 12 tests passed,
  including source-page extraction checks for both inspected tables.
- Current TypeScript editor diagnostics reported no errors in edited files.
- Current npm lint/typecheck/build/E2E runs are blocked because Node.js/npm are
  unavailable in this environment.
- PostgreSQL migration/integration tests — unavailable because Docker and
  PostgreSQL tools are not installed.

ESLint 9.39.5 is pinned because the installed Next.js React/accessibility
plugins declare compatibility through ESLint 9. npm marks that version line as
no longer supported; revisit the pin when those plugins declare ESLint 10
support rather than accepting peer overrides today.

The production historical series remains blocked until DFPD resolves the
source periods, “Distribution” definition, publication-update history, and reuse terms.
