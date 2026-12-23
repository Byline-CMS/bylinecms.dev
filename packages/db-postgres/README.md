# @byline/db-postgres

PostgreSQL adapter for Byline CMS — Drizzle schema, migrations, and the storage /
queries / commands implementation behind `IDbAdapter`. It is the default
database adapter that `@byline/cli` selects, alongside `@byline/db-mysql`. The
subpath `@byline/db-postgres/admin` ships the PostgreSQL-backed admin-store
repositories that plug into `@byline/admin`.

Both adapters implement the same `IDbAdapter` contract and pass the same shared
`@byline/db-conformance` behavioural suite. See
[Core Document Storage](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/03-architecture/01-document-storage.md)
for the storage model both adapters implement.

This package is part of [Byline CMS](https://github.com/Byline-CMS/bylinecms.dev)
— a developer-friendly, open-source headless CMS with versioning, editorial
workflow, and content translation as first-class concerns.

## Install

For a new Byline installation, let the CLI select the package, environment
variable, baseline, and server configuration together. PostgreSQL is the default
database:

```sh
npx @byline/cli@latest init
```

The generated application uses `@byline/db-postgres`,
`@byline/db-postgres/admin`, and `BYLINE_DB_POSTGRES_CONNECTION_STRING`. See the
[CLI guide](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/01-getting-started/02-cli.md)
for the installation phases and flags.

For a hand-wired application:

```sh
pnpm add @byline/db-postgres
```

`pg` is a direct dependency, so no separate driver install is required.

## Usage

`pgAdapter()` takes a connection string, your `CollectionDefinition[]`, and the
installation's default content locale. It returns a `PgAdapter`: an `IDbAdapter`
plus the underlying `drizzle` handle and `pg` `pool`, which are exposed for the
admin store, the search provider, housekeeping, and migration tooling.

```ts
import { initBylineCore } from '@byline/core'
import { pgAdapter } from '@byline/db-postgres'
import { createAdminStore } from '@byline/db-postgres/admin'

import { collections } from './byline/collections/index.js'
import { i18n } from './byline/i18n.js'
import { routes } from './byline/routes.js'

const db = pgAdapter({
  connectionString: process.env.BYLINE_DB_POSTGRES_CONNECTION_STRING!,
  collections,
  defaultContentLocale: i18n.content.defaultLocale,
})

const core = await initBylineCore({
  i18n,
  routes,
  collections,
  db,
  adminStore: createAdminStore(db.drizzle),
  // storage, search, hooks, … — see @byline/core's ServerConfig type
})
```

### Options

| Option | Required | Default | Meaning |
| --- | --- | --- | --- |
| `connectionString` | yes | — | PostgreSQL connection URL, passed to the `pg` pool. |
| `collections` | yes | — | The server-safe collection definitions the adapter stores values against. |
| `defaultContentLocale` | yes | — | The installation's default content locale, from `i18n.content.defaultLocale`. The adapter stamps it on new documents as their source locale and uses it as the fallback for lookups that have no document row. Existing documents keep their own source locale, so changing this value does not reinterpret stored data. |
| `max` | no | `20` | Maximum number of clients in the `pg` connection pool. |
| `idleTimeoutMillis` | no | `2000` | Milliseconds an idle client stays in the pool before it is closed. |
| `connectionTimeoutMillis` | no | `30000` | Milliseconds to wait for a new connection before failing. The default allows for cold starts on serverless PostgreSQL providers. |

The adapter does not read environment variables itself. The reference
application maps `BYLINE_DB_POSTGRES_MAX_POOL`,
`BYLINE_DB_POSTGRES_IDLE_TIMEOUT_MILLIS`, and
`BYLINE_DB_POSTGRES_CONNECTION_TIMEOUT_MILLIS` onto the three pool options in
its `byline/server.config.ts`.

Beyond the `IDbAdapter` contract, `PgAdapter` exposes four locale maintenance
operations: `backfillVersionLocales()`, `backfillSourceLocales()`,
`reAnchorDocument()`, and `reAnchorDocuments()`.
[Administering content locales](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/08-internationalization/04-administering-locales.md)
explains source locales and when you would re-anchor a document.

## Entry points

| Specifier | Contents |
| --- | --- |
| `@byline/db-postgres` | `pgAdapter()` and the `PgAdapter` type. |
| `@byline/db-postgres/admin` | `createAdminStore()` and the individual admin repository factories. |
| `@byline/db-postgres/schema` | The Drizzle schema for the core tables. |
| `@byline/db-postgres/migrations` | The core storage installer, adoption, migration, and status functions that `byline storage` and `byline setup` call. Node-only. |
| `@byline/db-postgres/testing` | The test-database helper used by integration suites. |

## Supported PostgreSQL versions

Byline supports PostgreSQL 15 to 18. Continuous integration runs the integration
suite against PostgreSQL 18 and runs the storage commands against PostgreSQL 15,
the oldest supported server major. Use a database that only Byline uses.

## Migrations

Fresh installations run the immutable baseline in this package's `migrations/`
directory (`0015_baseline.sql` and its manifest). The runner records checkpoint
15 in the `byline_core_migrations` journal, and later numbered steps start at
0016. `byline init` and `byline setup` apply the baseline. Inspect or upgrade an
existing database with `byline storage status`, `byline storage adopt`, and
`byline storage migrate`.

The historical hand-applied upgrade stream under `sql/` ends at 0015.
[`sql/README.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/packages/db-postgres/sql/README.md)
covers adopting an existing installation, the ownership guard for scripts run as
a superuser, and the supervised SQL-only installation procedure. The
`src/database/migrations/` directory belongs to Drizzle development tooling and
is not an installation path.

## Search on PostgreSQL

Register `@byline/search-postgres` with the adapter's existing pool. The search
provider owns an independent migration stream, which you apply before serving
traffic:

```ts
import { migrate, postgresSearch } from '@byline/search-postgres'

await migrate(db.pool)

await initBylineCore({
  // …
  db,
  search: postgresSearch({ pool: db.pool, defaultLocale }),
})
```

[PostgreSQL and MySQL search](https://github.com/Byline-CMS/bylinecms.dev/blob/develop/docs/06-search/06-postgres-and-mysql.md)
compares the built-in providers and documents their operation.

## License

MPL-2.0
