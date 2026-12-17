# Contributing

Keep changes small and preserve source values, units, windows, page references,
validation statuses, and source attribution. Do not alter pinned values in
`config/editions.json` to make a check pass; a new or changed DFPD edition needs
review first. Do not enable export unless reuse permission has been confirmed.

Never commit PDFs, staging extracts, database dumps, credentials, or any `.env`
file. Report security issues privately as described in [SECURITY.md](./SECURITY.md),
never in a public issue.

Before opening a pull request, run:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run test:python
npm run e2e
```

Also run `npm run data:check` when changing the bulletin config or retrieval
scripts; it requires network access to `dfpd.gov.in` and fails on any pinned
byte/SHA-256 mismatch or unconfigured newer edition.
