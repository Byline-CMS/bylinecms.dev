---
title: "Testing"
path: "testing"
summary: "Two suites, two commands: pnpm test (unit, no database) and pnpm test:integration (real PostgreSQL and MySQL). Isolation, safety guards, and how to run a single test file."
---

# Testing

Companions:
- [Development environment and example application](./01-getting-started/03-development-environment.md) — the local database and application setup the integration suite builds on.
- [Markdown Export](./05-reading-and-delivery/04-markdown-export.md) — the serialization contracts covered by unit tests and the routes that require manual verification.

Two test suites, two commands:

- **`pnpm test`** — unit tests across every package. Pure CPU, no database needed.
  The `@byline/storage-s3` suite additionally runs live conformance against an
  S3-compatible server when `BYLINE_S3_TEST_ENDPOINT` is set, as it is in CI,
  and skips that part locally.
- **`pnpm test:integration`** — database-backed storage, client, search, analytics,
  and CLI provisioning tests. Adapter and client suites use dedicated
  `byline_test` PostgreSQL and MySQL databases; CLI tests create their own
  temporary databases.

CI runs both in the same job against PostgreSQL and MySQL service containers. The root integration command initializes core on the dedicated MySQL test database before the independent search and analytics suites can create their tables. It checks the `_test` suffix and preserves existing migration history.

## TL;DR

```sh
# One-time per machine
cp packages/db-postgres/.env.example      packages/db-postgres/.env       # dev DB
cp packages/db-postgres/.env.test.example packages/db-postgres/.env.test  # test DB
cp packages/client/.env.test.example      packages/client/.env.test       # client integration tests
cp packages/cli/.env.test.example         packages/cli/.env.test          # CLI provisioning tests
cp packages/search-postgres/.env.test.example packages/search-postgres/.env.test
cp packages/analytics-postgres/.env.test.example packages/analytics-postgres/.env.test
cp packages/db-mysql/.env.example         packages/db-mysql/.env          # MySQL dev DB
cp packages/db-mysql/.env.test.example    packages/db-mysql/.env.test     # MySQL test DB
cp packages/search-mysql/.env.test.example packages/search-mysql/.env.test
cp packages/analytics-mysql/.env.test.example packages/analytics-mysql/.env.test
cd postgres && ./postgres.sh up -d  # start the container
cd ../mysql && ./mysql.sh up -d      # start MySQL
cd ..
pnpm db:init:test        # drop and recreate the PostgreSQL byline_test database (one-time)
pnpm db:init:test:mysql  # drop and recreate the MySQL test database (one-time)

# Every test run
pnpm test              # unit suites — no DB
pnpm test:integration  # integration suites — requires byline_test
```

Storage and client integration runners migrate their test database on startup
and reset its data between files. Search and analytics suites apply their own
numbered migrations and clean up their fixtures. CLI provisioning tests use
the admin connection URLs in `packages/cli/.env.test` to create and drop
temporary `byline_cli_*_test` databases and roles on the local database servers.

## What runs where

| Package | `pnpm test` (unit) | `pnpm test:integration` (DB-backed) |
|---|---|---|
| `@byline/core` | ✅ vitest `--mode=node` | — |
| `@byline/auth` | ✅ vitest `--mode=node` | — |
| `@byline/admin` | ✅ vitest `--mode=jsdom`, then `--mode=node` | — |
| `@byline/ai` | ✅ vitest `--mode=node` | — |
| `@byline/cli` | ✅ vitest `--passWithNoTests` | ✅ PostgreSQL and MySQL provisioning |
| `@byline/host-tanstack-start` | ✅ vitest `--mode=jsdom`, then `--mode=node` | — |
| `@byline/richtext-lexical` | ✅ vitest `--mode=jsdom`, then `--mode=node` | — |
| `@byline/i18n` | ✅ vitest `--mode=node` | — |
| `@byline/ui` | ✅ `node --test` source and CSS guards | — |
| `@byline/client` | ✅ vitest `--mode=node` (`*.test.node.ts`) | ✅ vitest `--mode=integration` (`*.integration.test.ts`) |
| `@byline/db-postgres` | ✅ vitest `--mode=node` | ✅ adapter tests and shared storage conformance |
| `@byline/db-mysql` | ✅ vitest `--mode=node` | ✅ adapter tests and shared storage conformance against MySQL |
| `@byline/storage-local` | ✅ vitest `--mode=node` | — |
| `@byline/storage-s3` | ✅ vitest `--mode=node`; live S3 conformance when `BYLINE_S3_TEST_ENDPOINT` is set | — |
| `@byline/extraction-conformance` | ✅ vitest `--mode=node` | — |
| `@byline/search-analysis` | ✅ vitest `--mode=node` | — |
| `@byline/search-postgres` | ✅ vitest `--mode=node` | ✅ shared search conformance against PostgreSQL |
| `@byline/search-mysql` | ✅ vitest `--mode=node` | ✅ shared search conformance against MySQL |
| `@byline/analytics` | ✅ vitest `--mode=node` | — |
| `@byline/analytics-agent` | ✅ size and privacy contract tests | — |
| `@byline/analytics-postgres` | ✅ bundled migration drift tests | ✅ shared analytics conformance against PostgreSQL |
| `@byline/analytics-mysql` | ✅ bundled migration drift tests | ✅ shared analytics conformance against MySQL |
| `@byline/webapp` | ✅ vitest `--mode=jsdom`, then `--mode=node` | — |

Only integration-mode suites write to the test databases. Unit suites do not
require a database server.

`pnpm test` (root) runs `turbo run test`. `pnpm test:integration` (root) first
runs `turbo run test:prepare --filter=@byline/db-mysql`, which installs core on
the MySQL test database, and then `turbo run test:integration --concurrency=1`.
The concurrency flag serialises suites that share a database so their cleanup
cannot erase another suite's fixtures mid-run.

## Development and test databases

| Database name | Used by | Lifecycle |
|---|---|---|
| `byline_dev` | `pnpm dev` (webapp, admin UI) | Created once, lives as long as you want, manual seed |
| `byline_test` | `pnpm test:integration` | Created once, wiped by the test runner between test files |

The local PostgreSQL and MySQL containers each use this logical split. Search,
analytics, client, and storage suites target their engine's `byline_test` database.
CLI provisioning uses separate temporary databases as described above.

## Safety guards

Two layers prevent tests from pointing at the wrong database:

1. **Script-level** — both database adapters' init scripts refuse database
   names that do not end in `_dev` or `_test`.
2. **Runtime** — integration bootstraps parse their connection string and throw
   unless the target database name ends in `_test`.

## Isolation strategy

The PostgreSQL storage and client suites share this isolation strategy:

- Vitest `globalSetup` calls the PostgreSQL adapter's core installer before loading tests. A repeat run verifies the recorded checkpoint. An old unjournaled disposable test database needs an explicit rebuild with `pnpm db:init:test`.
- Before each file, `setupFiles` truncates the core data tables listed in the adapter manifest with `RESTART IDENTITY`. Core, host and provider migration histories survive cleanup. A foreign key from an unrelated table blocks truncation so cleanup cannot cascade into host data.
- **No transaction-per-test** — the storage code opens its own transactions; wrapping tests in one would break the lifecycle paths under test.

MySQL global setup calls its adapter installer on a designated `_test` database. To rebuild an old disposable test database explicitly, run `pnpm db:init:test:mysql`. Per-file cleanup truncates the baseline's core tables on one connection. The core journal and unrelated tables survive.

`@byline/client`, `@byline/db-postgres`, and `@byline/db-mysql` use the same vitest config shape in integration mode (`globalSetup`, `setupFiles`, `fileParallelism: false`, `maxWorkers: 1`, and `isolate: false`), so files run serially in one worker in each of those packages.

## CI

`.github/workflows/ci.yml` runs on every pull request, on direct pushes to `develop`, and on manual dispatch (`gh workflow run ci.yml --ref <branch-or-tag>`). Pushes to `main` do not trigger it, because `main` only receives fast-forwards of commits that already ran on `develop`. The workflow runs these jobs:

- **lint-and-typecheck** — `pnpm install --frozen-lockfile` → `pnpm byline:generate:check` → `pnpm docs:check` → `pnpm lint` → `pnpm typecheck` → `pnpm knip` → `pnpm knip:exports` → `pnpm test:scripts`.
- **unit-tests** — builds the workspace packages, checks the UI CSS build and CLI
  templates and package artifact, then runs `pnpm test` with the S3-compatible
  object store and the webapp’s sign-in transport and built-server status checks.
- **integration** — runs two jobs in parallel with the unit tests. Each job builds
  the packages, starts its own PostgreSQL 18 and MySQL 8.0 containers and runs
  database suites serially. The UTC job runs `pnpm test:integration` and the
  CLI’s `check:storage-release`. The Kathmandu job runs both full storage and
  analytics adapter suites with `TZ=Asia/Kathmandu` to check date handling,
  authentication expiry, scheduling and analytics day boundaries.
- **postgres-cutover-floor** — runs the CLI's PostgreSQL coexistence,
  inspection, operations, online-migration, and startup integration tests
  against PostgreSQL 15, the oldest server major the storage commands support.
- **mysql-core-storage** — runs the CLI's MySQL format, install, adoption, and
  upgrade integration tests against a matrix of MySQL 8.0.16, 8.0.46, 8.4.13,
  and 9.7.1.

A pushed release commit (`chore(release): X.Y.Z`) runs the full workflow like any other `develop` push. Tag pushes (`git push --tags`) and `gh release create` do not trigger runs.

The workflow's `concurrency` group cancels superseded runs on the same ref, so quick fix-up pushes don't queue behind older builds. A pushed release commit is the exception: it gets its own group keyed by commit SHA and is never cancelled, because the release process gates npm publication on that exact run.

When branch protection is enabled in repo settings, CI becomes a hard gate with no workflow change required.

## Running a single test

The database-backed packages use vitest, so the invocation is the same shape:

```sh
# Run each example independently from the repository root.

# @byline/client
cd packages/client && pnpm vitest run --mode=integration tests/integration/client-read.integration.test.ts

# @byline/db-postgres
cd packages/db-postgres && pnpm vitest run --mode=integration tests/conformance.integration.test.ts

# @byline/search-postgres
cd packages/search-postgres && pnpm vitest run --mode=integration tests/conformance.integration.test.ts

# @byline/search-mysql
cd packages/search-mysql && pnpm vitest run --mode=integration tests/conformance.integration.test.ts

# @byline/analytics-postgres
cd packages/analytics-postgres && pnpm vitest run --mode=integration tests/conformance.integration.test.ts

# @byline/analytics-mysql
cd packages/analytics-mysql && pnpm vitest run --mode=integration tests/conformance.integration.test.ts
```

The storage conformance entry point runs `@byline/db-conformance` against the
database adapter. The search entry point runs
`@byline/search-conformance` against the real PostgreSQL or MySQL index, including
matching semantics, multilingual parser survival, lifecycle operations,
relative weighting, and analyzer-fingerprint enforcement. The analytics entry
point runs `@byline/analytics-conformance` against a real SQL store, including
concurrent migration startup, daily visitor boundaries, capped rollups,
raw-plus-rollup stitching, maintenance rebuilds, and retention. Narrow any
aggregate file to one case or suite with `-t`:

```sh
pnpm vitest run --mode=integration -t "tampered"
```

Watch mode (re-runs on file change) is a per-package script; run it from inside the package:

```sh
cd packages/core && pnpm test:watch
```

## Browser verification

Byline has no automated browser suite. The Playwright editor smoke suite and the
agent-surface route specifications were removed, and no replacement harness has
been adopted. Do not add Playwright specifications or report a browser
command as passing evidence for a change.

Verify browser behaviour by hand against a running development server, and record
what you exercised and what you observed. Boot the server with the development
Postgres up and `byline_dev` migrated and seeded:

```sh
(cd postgres && ./postgres.sh up -d)
(cd apps/webapp && pnpm tsx byline/seed.ts)
pnpm --filter @byline/webapp dev
```

Two behaviours are worth knowing before you interact with the admin document
editor. Interactions that land before React hydrates set native input values
without reaching the form context, so the dirty-gated Save button never enables,
and a submit before hydration falls back to the native form post. Wait for
hydration before you click. Documents you create during a check persist in the
long-lived development database, so name them so you can find and remove them
afterwards.

`apps/webapp/tests/manual/` holds hand-written manual scripts for flows that
repay a repeatable checklist, such as repeating-field identity across reorder and
upload. Copy a script to a new file with a fresh timestamp suffix, record the
branch and commit under test, and preserve the completed result log.

The public agent-facing routes — `sitemap.xml`, the `.md` document
representations, and `llms.txt` — no longer have route-level coverage. The
serialization format they expose is still pinned by unit tests in
`packages/core` (`document-to-markdown.test.node.ts`) and
`packages/richtext-lexical`, and the `Accept: text/markdown` negotiation rule is
pinned by `apps/webapp/src/lib/markdown-negotiation.test.ts`. What is unpinned is
the route layer on top: locale prefixing, caching headers, and the redirect
itself. Check those by hand when you change them.
