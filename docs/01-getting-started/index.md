---
title: "Getting Started"
path: "getting-started"
summary: "Three ways to get started with Byline: create a new site from the starter template, add Byline to an existing TanStack Start app with the CLI, or clone this repo and run the reference application in dev mode."
---

# Getting Started

Companions:
- [Starter template](./01-starter.md) — the recommended first route: a complete example site you copy and make your own.
- [Configuration](./04-configuration.md) — a guided tour of the application-owned files and their server, admin, schema, and public boundaries.
- [Key architectural decisions](../03-architecture/index.md) — the storage, versioning, schema/presentation, and authorization model behind the setup.
- [Collections](../04-collections/index.md) — the first subsystem to configure after the application is running.

Byline is installed into a TanStack Start application, and its configuration is application-owned code that lives in a `byline/` directory beside your routes. This is where you define content collections, which in turn shape how editors enter and manage content. This section gets you to a running Byline instance and then explains those configuration files.

All three routes below are written for developers: each one needs a terminal, Node.js, pnpm, and a database. For a broader introduction that explains why Byline exists, see [Where to go next](#where-to-go-next).

1. [Starter template](./01-starter.md) — create a new site from the [starter repository](https://github.com/Byline-CMS/starter.bylinecms.app), which ships example collections, an editorial workflow, a server-rendered public front end, and the admin UI already wired together.
2. [CLI](./02-cli.md) — install Byline into an existing TanStack Start application with `byline init` (plus `setup`, `storage`, and `doctor`).
3. [Development environment and reference application](./03-development-environment.md) — clone the main repo, provision PostgreSQL, seed the database, and run the example app (`apps/webapp`) in dev mode.

Choose the route that matches what you are doing:

| You want to | Use |
|---|---|
| Start a new site, or evaluate Byline with a complete working example | [Starter template](./01-starter.md) |
| Add Byline to a TanStack Start application you already have, or use MySQL | [CLI](./02-cli.md) |
| Contribute to Byline, or read and run the packages' source alongside the reference application | [Development environment](./03-development-environment.md) |

If you are unsure, begin with the starter template. It is a standalone project that installs the published `@byline/*` packages from npm, so what you build in it is already shaped like your own site.

Once the application is running, [Configuration](./04-configuration.md) explains every application-owned file under the `byline/` directory, which runtime imports it, and where each kind of customization belongs. That guide uses the reference application's `apps/webapp/byline` paths; the starter template uses the same layout.

## Upgrading an existing installation

Each release's [release notes](https://github.com/Byline-CMS/bylinecms.dev/releases) list its breaking changes and the steps to take in your application. To inspect and upgrade the core database schema, use the `byline storage` commands described in [Fresh baselines, rebuilds, and upgrades](./02-cli.md#fresh-baselines-rebuilds-and-upgrades).

The step-by-step guides for upgrades up to v6 are retired. They remain in the repository's [`docs-retired`](https://github.com/Byline-CMS/bylinecms.dev/tree/main/docs-retired) directory for installations that still need to move through those releases.

An installation upgrading from a release earlier than 6.8.0 must also follow the [passkey upgrade steps](../07-auth-and-security/03-passkeys.md#upgrade-an-existing-installation), including sites that retain password-only sign-in. The same guide covers enabling passkeys and recovering lost credentials.

## Where to go next

- **Why it exists** — [Why Byline](../02-why-byline/index.md) sets out the
  motivation and the stance on AI-era content.
- **Understand the model** — [Architecture](../03-architecture/index.md) is a
  map of key architectural decisions (universal storage, immutable versioning, the schema/admin split).
- **Model your content** — [Collections](../04-collections/index.md) is the
  working reference for defining a collection, its [fields](../04-collections/01-fields.md), [blocks](../04-collections/02-blocks.md),
  [relationships](../04-collections/03-relationships.md), and
  [rich text](../04-collections/07-rich-text.md).
- **Connect the frontend** — the [Client SDK](../05-reading-and-delivery/01-client-sdk.md)
  is how a frontend or script queries and writes Byline content.
- **Look up an exact contract** — the [API Reference](../10-api-reference/index.md)
  lists configuration properties, collection and field options, and every public Client SDK method.
