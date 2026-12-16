# Deployment preparation

This repository is prepared for later deployment but has not been deployed.
Do not treat the current application as a complete or production-verified
historical analytics service.

## Current constraints

- Only a three-row May 2026 demo excerpt is available in the UI.
- Bulletin reporting-year labels conflict, and the State/UT “Distribution”
  definition remains unresolved.
- No historical comparable series or verified machine-readable equivalent is
  available in the evidence record.
- Source reuse terms remain unverified. Keep CSV exports disabled.
- PostgreSQL schema creation is implemented, but no validated record-import
  workflow or production dataset is provided.
- Docker, PostgreSQL, migration execution, backups, restore, and hosted runtime
  behavior must be tested in the target environment.

## Environment

Use Node.js 22.x and provide:

| Variable | Purpose |
|---|---|
| `PDS_DATA_MODE` | `postgres` (default), `demo`, or development-only `local-review`. |
| `DATABASE_URL` | PostgreSQL connection string required in `postgres` mode. |
| `DATABASE_URL_POOLED` | Optional pooled connection string; preferred when set. |
| `PDS_ALLOW_EXPORT` | Must remain `false` unless export is explicitly approved. |
| `PDS_REUSE_PERMISSION_CONFIRMED` | Must remain `false` until reuse terms are verified. |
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

Local schema setup is described in the [README](../README.md#postgresql).
Run migrations as a controlled release step with a database backup and a
rollback plan. The migration runner records applied migration names and runs
each SQL migration transactionally. A deployment owner must verify the
PostgreSQL major version and test backup/restore before production use.

`GET /api/v1/health` reports readiness for demo mode or for a database with
the expected observations table. It does not certify data completeness,
security, or service availability.

All `/api/v1` routes apply an in-memory sliding-window limit of 60 requests per
minute per client IP (`x-forwarded-for`, falling back to a shared bucket). On
serverless platforms the counter is per instance and resets on cold start, so
enforce a distributed provider-level rate limit in addition to this guard.

## CI

The GitHub Actions workflow runs dependency audit, lint, type checking, unit
tests, Python tests, a production build, and the Playwright end-to-end suite.
CI does not deploy or access production secrets.

## Readiness checklist

Before any public release:

- [ ] Obtain authoritative resolution of reporting periods, “Distribution”
  semantics, publication-update conventions, and reuse terms; preserve the evidence in
  the source specification.
- [ ] Verify and review a complete source edition or authorized machine-readable
  dataset; retain original files, checksums, and version history.
- [ ] Implement and test a reviewed import process, including duplicate,
  period, unit, geography, and arithmetic checks.
- [ ] Validate the PostgreSQL migration, connection security, backup, restore,
  and migration rollback procedure on the intended service.
- [ ] Test database-mode UI and APIs against representative reviewed records;
  verify that filters cannot mix incompatible periods or source versions.
- [ ] Keep export flags disabled unless legal/reuse review explicitly permits
  redistribution.
- [ ] Configure HTTPS, monitoring, log retention, database access controls,
  provider-managed secrets, and operational ownership.
- [ ] Apply provider-level/API rate limits, define a Content Security Policy,
  and verify all response headers in the hosted environment.
- [ ] Review accessibility, dependency advisories, resource limits, and
  incident/rollback procedures.
- [ ] Obtain explicit authorization before deployment or paid service setup.
