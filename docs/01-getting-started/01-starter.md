---
title: "Starter template"
path: "getting-started-starter"
summary: "Create a new Byline site from the starter template: a TanStack Start application with example collections, a server-rendered public front end, and the admin UI already wired."
---

# Starter template

Companions:
- [Getting started](./index.md) — the three routes into a running Byline instance, and how to choose between them.
- [CLI](./02-cli.md) — the alternative when you already have a TanStack Start application and want to add Byline to it.
- [Configuration](./04-configuration.md) — a tour of the `byline/` files the starter ships, which you edit to make the site your own.

The Byline starter template is a complete website project that you copy and then change into your own site. It lives in its own repository, [Byline-CMS/starter.bylinecms.app](https://github.com/Byline-CMS/starter.bylinecms.app), and installs the `@byline/*` packages from npm, so you work in a normal application rather than in Byline's own monorepo. This guide takes you from the template to a running site with sample content, and is the route we recommend when you are starting a new project.

The starter is written for developers. You need to be comfortable with a terminal, Git, Node.js, and a PostgreSQL database; you do not need any prior knowledge of Byline.

## What the starter includes

The starter is a pnpm workspace with one TanStack Start application in `apps/webapp`. It covers the whole path from content model to rendered page:

| Area | What you get |
|---|---|
| Content model | Collections for pages, news, stories, team bios, galleries, media, photos, videos, and attachments, with categories, a site settings singleton, and an editorial workflow on the content collections. The definitions are in `apps/webapp/byline/collections`. |
| Blocks | Block schemas such as rich text, photo, gallery, quote, FAQ, timeline, and video in `apps/webapp/byline/blocks`, each with a matching front-end component in `apps/webapp/src/ui/byline/blocks`. |
| Public front end | Server-rendered routes for the home page, pages, news, stories, team, and search, including the components that render rich text and blocks. |
| Admin UI | Byline's admin user interface at `/admin`, with the AI assistant registered and inactive until you supply a provider key. |
| Languages | English and Thai content and interface. English URLs are unprefixed and Thai URLs sit under `/th`. |
| Search and storage | PostgreSQL full-text search over pages, news, and stories, and local file storage with S3 as an option. |
| Production | A `Dockerfile` that builds a Node-only image. |
| Agent guidance | An `AGENTS.md` with the project's rules and step-by-step recipes for common changes, plus skills and slash commands for coding agents. |

The starter uses PostgreSQL. If you need MySQL, install Byline into your own application with the [CLI](./02-cli.md), which supports both database engines.

## Prerequisites

- Node.js 22.22.2 or later.
- pnpm 12. The exact version is pinned in the starter's root `package.json`.
- PostgreSQL 15 to 18, with a database that only Byline uses. The starter includes a Docker Compose file for a local PostgreSQL container in `postgres/`.
- Docker, if you use that container or build the production image.
- Git, and optionally the GitHub CLI (`gh`).

## Steps

The starter's [README](https://github.com/Byline-CMS/starter.bylinecms.app#readme) is the authoritative version of these steps and is updated with the template. It also covers the variations this guide leaves out, such as cloning without creating a GitHub repository and using your own PostgreSQL server.

### 1. Create your project from the template

On GitHub, open [Byline-CMS/starter.bylinecms.app](https://github.com/Byline-CMS/starter.bylinecms.app), choose **Use this template**, then **Create a new repository**, and clone the result. With the GitHub CLI you can do both in one command:

```sh
gh repo create <your-site> --template Byline-CMS/starter.bylinecms.app --private --clone
cd <your-site>
```

You now have a repository of your own with a single starting commit.

### 2. Install dependencies

```sh
npm install --global pnpm@12
pnpm install
```

Run pnpm commands from the repository root unless a step says otherwise.

### 3. Configure the environment

Runtime settings and secrets live in `apps/webapp/.env.local`, which Git ignores. Create it from the example file:

```sh
cp apps/webapp/.env.local.example apps/webapp/.env.local
```

Then set these four values, which are grouped at the top of the file:

| Setting | Value |
|---|---|
| `BYLINE_DB_POSTGRES_CONNECTION_STRING` | The connection string for Byline's database. The default matches the local container in step 4. |
| `BYLINE_JWT_SECRET` | A random secret of at least 32 characters, for example from `openssl rand -base64 48`. |
| `BYLINE_SUPERADMIN_EMAIL` | The email address of the first administrator. |
| `BYLINE_SUPERADMIN_PASSWORD` | That administrator's password. |

The remaining settings have working local defaults.

### 4. Set up the database

Start the included PostgreSQL container and create the database:

```sh
cd postgres
./postgres.sh up -d
docker exec byline_starter_postgres createdb -U postgres byline_starter
cd ..
```

Then install Byline's tables, create the first administrator, and load the sample content:

```sh
cd apps/webapp
pnpm db:init
pnpm db:seed-admin
pnpm db:seed-content
cd ../..
```

`db:init` installs Byline's core storage into the empty database, and refuses a database that holds tables Byline does not own. `db:seed-admin` creates the administrator from the email address and password you set in step 3. It stops with `Byline database and signing secret must be configured` if `BYLINE_JWT_SECRET` is missing or shorter than 32 characters.

`db:seed-content` is optional. It fills the site with sample pages, news, stories, and photographs in English and Thai, which gives you working content to read alongside the code. Without it the site starts empty.

### 5. Start the dev server

```sh
pnpm dev
```

## Checkpoint

You should now see:

- The public site at `http://localhost:3000`, and the Thai site at `http://localhost:3000/th`.
- The admin UI at `http://localhost:3000/admin`. Sign in with the administrator email address and password from `apps/webapp/.env.local`.

If you loaded the sample content, the home page shows a lead story, a photo gallery, and recent news, and the same documents appear in the admin UI under their collections.

## Next

- **Make the site your own.** The starter's README explains branding, storage, search, the AI assistant, and the production build. Its `AGENTS.md` gives step-by-step recipes for rebranding the site and for adding a collection, a block, a page area, or a language.
- **Understand the configuration files.** [Configuration](./04-configuration.md) explains each file under `apps/webapp/byline` and which runtime imports it. The starter follows the same layout as the reference application that guide describes.
- **Change the content model.** [Collections](../04-collections/index.md) is the working reference for collections, fields, blocks, and relationships. After you change a collection, run `pnpm --filter @starter/webapp byline:generate` to regenerate the collection types, and commit the result.
- **Read content in your own routes.** The [Client SDK](../05-reading-and-delivery/01-client-sdk.md) documents the queries the starter's loaders use to fetch published content.
