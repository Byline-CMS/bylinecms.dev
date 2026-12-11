---
title: "Development environment and example application"
path: "getting-started-development-environment"
summary: "Clone the Byline CMS repo, provision PostgreSQL, seed the database, and run the example application (apps/webapp) in dev mode."
---

# Development environment and example application

Companions:
- [Configuration](./04-configuration.md) — the server, admin, schema, and public files you will edit after the reference application is running.
- [Starter template](./01-starter.md) — the recommended route when you want to build a site with Byline, not work on Byline itself.
- [CLI](./02-cli.md) — the alternative path for installing Byline into an existing TanStack Start application.
- [Testing](../13-testing.md) — the database setup, suite boundaries, and commands used to verify repository changes.

By the end of this guide you will have the Byline reference application (`apps/webapp`) running locally against a seeded PostgreSQL database, viewable at `http://localhost:5173/`. Use this guide when you want to contribute to Byline or run the packages from source. To build your own site, start from the [starter template](./01-starter.md), which installs the published packages from npm.

**Prerequisites:** Node `>=22.22.2` (24.15 or later on Node 24), pnpm 12.11.2 (pinned in the root `package.json`), Docker (for the bundled PostgreSQL container), and the `psql` client on your machine (the `db:init` script pipes its SQL to `psql` on `127.0.0.1`). If you'd rather add Byline to an existing TanStack Start app than run this repo, use the [CLI](./02-cli.md) instead.

## 1. Clone and install dependencies

```sh
# git clone this repo
git clone git@github.com:Byline-CMS/bylinecms.dev.git
cd bylinecms.dev
# install deps
pnpm install
# build once so that all workspace packages and apps have their deps
pnpm build
```

## 2. Set up your database

The repository's reference application is configured for PostgreSQL. Byline
also supports MySQL through the CLI, but this guide follows the checked-in
`apps/webapp` configuration and the `docker-compose.yml` in the root
`postgres` directory. The default root password is set to `test` in
`docker-compose.yml`.

### 2.1. Create the `data` subdirectory and start Postgres

```sh
# From the root of the project
cd postgres
mkdir data
# Start the container in the foreground. To run it detached, use
# './postgres.sh up -d'.
./postgres.sh up
```

When you have finished working, `./postgres.sh down` from the same directory removes the container and its network configuration. The database files stay in `postgres/data`.

### 2.2. Initialize the database and schema

:::warning[db:init drops and recreates the database]
`db:init` runs `packages/db-postgres/src/database/db_init.sh`, which drops the database named in `packages/db-postgres/.env` and creates it again, empty. Run it once, for a new development database. Running it against a database that already holds content deletes that content. The script refuses any database whose name does not end in `_dev` or `_test`.
:::

Initialize the PostgreSQL adapter used by the reference application:

```sh
# From the repository root, copy the adapter environment template.
cp packages/db-postgres/.env.example packages/db-postgres/.env

# Again, the default database root password is 'test'
# (assuming you're using our docker-compose.yml file).
pnpm --filter @byline/db-postgres db:init
```

```sh
pnpm --filter @byline/db-postgres build
pnpm --filter @byline/db-postgres db:install
```

The local installer accepts a dedicated `_dev` or `_test` database and records the same core journal as CLI setup. For a populated legacy database, use `byline storage status` and supervised adoption. Drizzle generation remains available for developing schema changes.

### 2.3. Configure the webapp, and optionally seed documents

```sh
# Seed the database with a single super-admin user — and optionally,
# categories and documents.
# From apps/webapp. The seed scripts live in
# apps/webapp/byline/seeds, orchestrated by apps/webapp/byline/seed.ts
cd apps/webapp

# .env configuration
cp .env.local.example .env.local

# generate JWT session key
openssl rand -base64 48
# Paste the output into .env.local as:
# BYLINE_JWT_SECRET=

# Set the seed superadmin username email address and password
# BYLINE_SUPERADMIN_EMAIL=admin@byline.local
# BYLINE_SUPERADMIN_PASSWORD=change-me

pnpm tsx --env-file=.env.local byline/seed.ts
```

## 3. Start dev mode

Again, from the root of the project, start the dev environment.

```sh
pnpm dev
```

If you've built the project (above) and have Postgres up and running, you
should be able to view the app on http://localhost:5173/.

The application is now ready for local development.

## Next

- Sign in with the super-admin credentials you set in `.env.local`, then explore the seeded collections in Byline's admin interface.
- [Collections](../04-collections/index.md) is the working reference for defining your own content types.
- [Architecture](../03-architecture/index.md) maps the design decisions behind the storage and versioning model.
