# Byline CMS

A developer-friendly, open-source headless CMS — built with versioning,
editorial workflow, and content translation as first-class concerns rather
than features bolted on later.

> Status: Byline is at a stable v7.x release. v7 replaces the per-field AI
> plugins with one AI assistant that works beside every document form. The
> architecture is settled and there are unlikely to be any major architectural
> changes, though there is still work to do. If you're interested in Byline, v7
> is a solid base for evaluation and for building on.
>
> Upgrading an existing installation? The
> [CLI guide](docs/01-getting-started/02-cli.md#fresh-baselines-rebuilds-and-upgrades)
> covers inspecting and upgrading the database, and each release's
> [notes](https://github.com/Byline-CMS/bylinecms.dev/releases) list its
> breaking changes. The upgrade guides for v4, v5 and v6 are archived in
> [`docs-retired/`](docs-retired/README.md); they are excluded from future
> documentation imports and are no longer maintained.

<img width="914" height="685" alt="byline-admin" src="https://github.com/user-attachments/assets/1d4a6a02-b847-4e66-b8c9-9fb8964a2287" />

<p style="font-size: 0.8rem;"><em>Welcome to the Byline dashboard!</em></p>

## What's different

- **Three pillars, not three plugins.** Versioning, editorial workflow, and
  content translation are foundational and designed to coexist without
  trade-offs.
- **Universal storage (EAV-per-type).** Schemas change without migrations.
  Documents flatten into typed `store_*` tables (text, numeric, boolean,
  datetime, json, file, relation) addressed by a custom path notation —
  indexable, query-friendly, and the basis for selective field loading.
- **Immutable content versions.** Saving content creates a new UUIDv7-ordered
  version. Workflow changes, paths, advertised locales and tree placement have
  separate audited write operations.
- **Patch-based editor updates.** Admin forms accumulate `DocumentPatch[]`; the server
  applies them against the reconstructed document. A foundation for
  collaborative editing later.
- **Schema separated from presentation.** Collection definitions are
  server-safe data; admin UI lives in a parallel `defineAdmin()` config
  (think Django models vs ModelAdmin, applied to headless content).

For the longer story, see [docs/02-why-byline/01-mission.md](docs/02-why-byline/01-mission.md) and
[docs/03-architecture/index.md](docs/03-architecture/index.md).

## Documentation

The docs live under [`docs/`](docs/) as a numbered, folder-per-section tree —
itself a Byline-importable markdown repository. Each section has an `index.md`
overview; the table of contents below links straight to every topic reference.

### 1. [Getting Started](docs/01-getting-started/index.md)

- **[Starter template](docs/01-getting-started/01-starter.md)** — create a
  new site from the starter repository, with example collections and a public
  front end.
- **[CLI](docs/01-getting-started/02-cli.md)** — add
  Byline to an existing TanStack Start app with `byline init` / `setup`.
- **[Development environment](docs/01-getting-started/03-development-environment.md)**
  — clone this repo, bring up Postgres, seed, and run the example app.
- **[Configuration](docs/01-getting-started/04-configuration.md)** — where
  server, admin, schema, and public client-safe configuration belongs.

### 2. [Why Byline](docs/02-why-byline/index.md)

- **[Mission & Vision](docs/02-why-byline/01-mission.md)** — why Byline exists,
  the three pillars, building in the open, and a note on how we use AI in
  development.
- **[Content in the Time of AI](docs/02-why-byline/02-content-in-the-time-of-ai.md)**
  — why structured content management matters more, not less, alongside
  generative AI.
- **[Byline for Collections](docs/02-why-byline/03-byline-for-collections.md)**
  — how Byline's versioning, workflow, and audit trail support digital
  collections management and future institutional integrations.

### 3. [Architecture](docs/03-architecture/index.md)

- **[Document Storage](docs/03-architecture/01-document-storage.md)** — universal
  storage (EAV-per-type), the seven typed `store_*` tables, flatten/reconstruct,
  immutable versioning, and indicative benchmark numbers.
- **[Core Composition](docs/03-architecture/02-core-composition.md)** —
  database, storage, session, search, and rich text adapters composed at boot,
  plus the runtime registry and admin command wrapper.
- **[Transactions](docs/03-architecture/03-transactions.md)** — the transaction
  model spanning storage writes, hooks, and uploads.
- **[Path Grammar](docs/03-architecture/04-path-grammar.md)** — how fields are
  addressed across storage, schemas, patches, forms, and upload configuration:
  the two path notations, when each applies, and their limits.
- **[Content history and document controls](docs/03-architecture/05-content-history-and-document-controls.md)**
  — immutable content history, audited mutable controls, source-locale
  re-anchoring, and the limits of historical replay.
- **[Deployment Topologies](docs/03-architecture/06-deployment-topologies.md)** —
  the integrated single host available today, and the three split admin / API /
  front-end shapes the architecture is designed to reach.

### 4. [Collections](docs/04-collections/index.md)

Collection schema and admin (columns, layout, preview, custom list views) plus
schema versioning.

- **[Fields](docs/04-collections/01-fields.md)** — field schemas, admin and field helpers.
- **[Blocks](docs/04-collections/02-blocks.md)** — `defineBlock()` schemas, the
  blockType-keyed `defineBlockAdmin()` split, blocks in type generation and
  storage, and inline uploads via `upload.location`.
- **[Relationships](docs/04-collections/03-relationships.md)** — cross-collection
  relations, populate, the relation envelope, recursion safety via
  `ReadContext`, and ordered `hasMany` relations with their query quantifiers.
- **[Document Trees](docs/04-collections/04-document-trees.md)** — hierarchical
  documents, tree mode, and auto-placement.
- **[Document Paths](docs/04-collections/05-document-paths.md)** — the `path`
  system attribute (stored in a dedicated `byline_document_paths` table keyed by
  `(document_id, locale)`), `useAsPath`, the slugifier, and the path widget.
- **[File & Media Uploads](docs/04-collections/06-file-media-uploads.md)** —
  field-level uploads, the two-round-trip flow, `beforeStore`/`afterStore`
  hooks, and variant persistence.
- **[Rich Text](docs/04-collections/07-rich-text.md)** — pluggable richtext
  editor adapter, the current Lexical implementation, and per-field overrides.
- **[Collection Versioning](docs/04-collections/08-collection-versioning.md)** —
  schema versioning: Phase 1 (data model + fingerprinting) shipped; later phases
  deferred.
- **[Singletons](docs/04-collections/09-singletons.md)** — one-document resources
  with typed client access, admin editing, workflow, history, and uploads.
- **[Stored-file content identity](docs/04-collections/10-stored-file-content-identity.md)**
  — `fileHash` and `storageValidator`, provider `download`/`head`, verified
  reads via `@byline/core/stored-files`, the trust boundary, and the identity
  backfill.
- **[Immutable media retention](docs/04-collections/11-immutable-media-retention.md)**
  — what file storage keeps when versions are superseded or documents are
  soft-deleted, and why nothing is reclaimed yet.

### 5. [Reading & Delivery](docs/05-reading-and-delivery/index.md)

- **[Client SDK](docs/05-reading-and-delivery/01-client-sdk.md)** — `@byline/client`
  as an in-process, server-side SDK: read DSL, write surface, populate, status
  modes, the typed `@byline/client/server` getters + `@byline/generated-types`
  registration, and what it deliberately is *not*.
- **[Routing & API](docs/05-reading-and-delivery/02-routing-and-api.md)** — the
  internal TanStack-server-fn transport phase, today's server-fn surface, and
  what triggers a stable HTTP boundary.
- **[Transports](docs/05-reading-and-delivery/03-transports.md)** — the planned
  separation of shared operations from host-specific bindings, and the
  [MCP and transport strategy review](specs/2026-10-10-mcp-server-plan.md#strategy-review-before-benchmarking)
  that will decide its first caller. Not yet shipped.
- **[Markdown Export](docs/05-reading-and-delivery/04-markdown-export.md)** —
  one-way Lexical-to-markdown rendering, the `.md` URL surface, and `llms.txt`
  for agent consumers.
- **[MCP Server](docs/05-reading-and-delivery/05-mcp-server.md)** — the planned
  Model Context Protocol server: delegated access for desktop AI clients to
  draft, revise and publish through the document lifecycle. Not yet shipped.
- **[Caching](docs/05-reading-and-delivery/06-caching.md)** — L1/L2 cache layers,
  the reference `publicCacheMiddleware`, cookie-aware CDN bypass for editors,
  invalidation strategies, and clustering trade-offs.

### 6. [Search](docs/06-search/index.md)

- **[Configure search](docs/06-search/01-configuration.md)** — register a
  PostgreSQL or MySQL provider and declare indexed fields, weights, facets,
  filters, and zones.
- **[Indexing and reindexing](docs/06-search/02-indexing-and-reindexing.md)** —
  published-only lifecycle synchronization, migrations, failure behavior, and
  complete rebuilds.
- **[Search API](docs/06-search/03-search-api.md)** — collection and zone
  queries, matching policy, highlighted hits, hydration, and authorization.
- **[Search provider contract](docs/06-search/04-provider-contract.md)** —
  `SearchProvider`, `SearchDocument`, capabilities, and shared conformance.
- **[Portable multilingual search analysis](docs/06-search/05-portable-analysis.md)**
  — normalization, identifiers, expansion plug-ins, portable query plans,
  highlighting, and analyzer fingerprints.
- **[PostgreSQL and MySQL search providers](docs/06-search/06-postgres-and-mysql.md)**
  — the two built-in physical implementations and their operational behavior.
- **[Attachment extraction for search](docs/06-search/07-attachment-extraction.md)**
  — verified source reads and the boundary between a provider and the
  application that runs it.
- **[Native search engines and backend portability](docs/06-search/08-native-engine-providers.md)**
  — the stable search projection shared by portable SQL analysis and native
  search engines.
- **[Semantic discovery and institutional standards](docs/06-search/09-semantic-discovery-and-institutional-standards.md)**
  — structured, hybrid, relationship-aware, and standards-based discovery for
  research, library, archive, biodiversity, and cultural-heritage collections.
- **[Extraction provider contract](docs/06-search/10-extraction-provider-contract.md)**
  — the provisional extraction types, evidence checks, and provider
  conformance kit.

### 7. [Auth & Security](docs/07-auth-and-security/index.md)

- **[Authentication & Authorization](docs/07-auth-and-security/01-authn-authz.md)**
  — two auth realms, abilities and roles, the `AbilityRegistry`, service-layer
  enforcement, and the `beforeRead` hook with worked row-scoping recipes.
- **[Auditability](docs/07-auth-and-security/02-auditability.md)** — the
  per-version acting-user trail, the document-level audit log, and the history
  and activity views built on top of them.
- **[Passkeys](docs/07-auth-and-security/03-passkeys.md)** — optional administrator
  sign-in, relying-party configuration, upgrades, and credential recovery.

### 8. [Internationalization](docs/08-internationalization/index.md)

- **[Host i18n](docs/08-internationalization/01-host-i18n.md)** — per-request
  locale resolution and the isomorphic URL rewrite.
- **[Admin Translations](docs/08-internationalization/02-admin-translations.md)**
  — `@byline/i18n`, the `byline-admin` bundle, and the extension surface.
- **[Content Locales](docs/08-internationalization/03-content-locales.md)** —
  translating content independently of the interface.
- **[Administering Locales](docs/08-internationalization/04-administering-locales.md)**
  — configuring and managing locales.

### 9. [Admin UI](docs/09-admin-ui/index.md)

- **[UI Kit](docs/09-admin-ui/01-ui-kit.md)** — `@byline/ui` as a single
  brand-coherent UI surface: the foundational kit shared with `@infonomic/uikit`,
  the byline-prefixed cascade-layer system, and the `@byline/ui/react` barrel;
  CMS components live in `@byline/admin/react`.
- **[Admin-config Registration](docs/09-admin-ui/02-admin-config-registration.md)**
  — why admin configuration is registered from both eager and lazy `_byline`
  routes while remaining code-split from public routes.
- **[Collection Groups](docs/09-admin-ui/03-collection-groups.md)** — arrange
  dashboard collections into labelled, ordered, permission-aware groups.
- **[Richtext field capabilities](docs/09-admin-ui/04-richtext-capabilities.md)**
  — accepted editor structures, visible controls, and handling stored content
  whose structures are no longer supported.
- **[Editor view state](docs/09-admin-ui/05-editor-view-state.md)** — how the
  editor keeps tabs, collapsed items, focus, scroll position, and caret across
  saves and locale switches within one editing visit.
- **[AI assistant](docs/09-admin-ui/06-ai-assistant.md)** — register the panel
  that writes generated text into the fields an editor selects, decide who may
  use it and which models it offers, and revert what it changed.

### 10. [API Reference](docs/10-api-reference/index.md)

- **[Configuration API](docs/10-api-reference/01-configuration.md)** — exact
  core, route, registration, getter, and server-client configuration contracts.
- **[Collections API](docs/10-api-reference/02-collections.md)** — collection,
  admin presentation, block, workflow, lifecycle hook, layout, column, and
  preview contracts.
- **[Fields API](docs/10-api-reference/03-fields.md)** — all built-in field
  kinds, shared and type-specific options, value shapes, validation, hooks,
  localization, and admin overrides.
- **[Client SDK API](docs/10-api-reference/04-client-sdk.md)** — client and
  collection-handle methods, read and write options, result envelopes, search,
  history, audit, indexing, and document-tree contracts.

### 11. [Scheduling](docs/11-scheduling/index.md)

- **[Recurring Tasks](docs/11-scheduling/01-recurring-tasks.md)** — declaring a
  recurring task, starting the in-process ticker, and the database lease that
  makes multiple application instances safe.
- **[Scheduled Publication](docs/11-scheduling/02-scheduled-publication.md)** —
  publishing a reviewed document at a future instant, and what happens when
  scheduled content is edited.

### 12. [Analytics](docs/12-analytics/index.md)

- **[Analytics Configuration](docs/12-analytics/01-configuration.md)** — select
  a database adapter, run migrations, register the runtime, and schedule
  maintenance.
- **[Browser Agent and Consent](docs/12-analytics/02-browser-agent-and-consent.md)**
  — serve or bundle the collector, configure ingest and SPA navigation, and
  control consent.
- **[Ingest and Deployment](docs/12-analytics/03-ingest-and-deployment.md)** —
  mount application-owned analytics ingest and provide trusted request facts.
- **[Storage, Rollups, and Operations](docs/12-analytics/04-storage-rollups-and-operations.md)**
  — visitor privacy, raw events, daily rollups, retention, dashboard queries,
  and operational signals.

### 13. [Testing](docs/13-testing.md)

Unit and integration suites across PostgreSQL and MySQL, dedicated
`byline_test` databases, safety guards, and isolation strategy.

## Deployment Scenarios (Current and Future)

Byline runs today as a single host: the admin dashboard and your front-end
application share one process, and content is read through `@byline/client` as
an in-process call rather than a network request. The architecture is designed
to grow into progressively split topologies — an exposed HTTP API, a separate
front-end host, and three dedicated hosts — each gated on the stable HTTP
boundary that is deliberately deferred until a second, non-admin client exists.

<img width="900" alt="Byline CMS deployment scenario 1: integrated all-in-one host with admin, front-end and Client SDK co-located, connected to Postgres" src="docs/03-architecture/images/byline-deployment-1-integrated.svg" />

All four deployment scenarios, current and future, are described in
[Deployment Topologies](docs/03-architecture/06-deployment-topologies.md),
with a diagram of each.


## Quick start — create a new site from the starter template

The [starter template](https://github.com/Byline-CMS/starter.bylinecms.app) is
the recommended way to start a new Byline site. It is a standalone TanStack
Start project with example collections, an editorial workflow, a
server-rendered public front end, and the admin UI already wired together.

```sh
gh repo create <your-site> --template Byline-CMS/starter.bylinecms.app --private --clone
```

The starter's README and the
[starter template guide](docs/01-getting-started/01-starter.md) cover the
remaining steps: environment settings, the database, sample content, and the
dev server.

## Quick start — add Byline to a TanStack Start application

Byline installs into an existing TanStack Start application. You need Node
`>=22.22.2` and a running PostgreSQL server or MySQL 8.0.16 or later (MariaDB
is not supported). If you need an application, create it first and select the
**Nitro (agnostic)** adapter — the adapter the CLI is tested against:

```sh
npx @tanstack/cli@latest create
```

Then, from the application directory:

```sh
npx @byline/cli@latest init

# or

pnpm dlx @byline/cli@latest init
```

`init` prompts for where to mount the admin UI and sign-in page, how to connect
to PostgreSQL or MySQL, and whether to include the example collections. It summarises
those choices, along with a diff of every file it plans to write, before
installing anything. When it finishes you have a working admin UI, a
provisioned and migrated database, a seeded super-admin account, and a
`byline/` configuration directory ready to edit.

Two companion commands: `byline setup` provisions and seeds an application you
wired by hand, and `byline doctor` reports which installation phases are
complete.

> **Keep public and admin layouts separate.** Byline's routes are installed
> under a pathless `routes/_byline` layout. Move your public application's
> top-level layout into a separate pathless route — for example
> `routes/_public` — with the styling, headers, and footers that were in
> `__root.tsx` moved into that layout's `route.tsx`. This prevents public
> styles from affecting the Byline dashboard.

The [CLI guide](docs/01-getting-started/02-cli.md) covers the full
walkthrough: every prompt, the available flags, `byline setup`, and what the
installer does under the hood.

## Quick start — development environment and example application (this repo)

You need Node `>=22.22.2`, pnpm 12.11.2 (pinned in the root `package.json`),
Docker for the bundled PostgreSQL container, and the `psql` client on your
machine.

```sh
git clone git@github.com:Byline-CMS/bylinecms.dev.git
cd bylinecms.dev
pnpm install
pnpm build
```

Bring up Postgres (Docker, default password `test`):

```sh
cd postgres && mkdir data
./postgres.sh up -d
```

Initialise the database and run migrations, from the repository root.

> **`db:init` drops and recreates the database** named in
> `packages/db-postgres/.env` (`byline_dev` by default). Run it once, for a new
> development database; running it again deletes the content. It refuses any
> database whose name does not end in `_dev` or `_test`.

```sh
cp packages/db-postgres/.env.example packages/db-postgres/.env
pnpm --filter @byline/db-postgres db:init
pnpm --filter @byline/db-postgres build
pnpm --filter @byline/db-postgres db:install
```

Configure the webapp and seed it:

```sh
cd apps/webapp
cp .env.local.example .env.local

# Generate a JWT session key, and paste the output into .env.local as
# BYLINE_JWT_SECRET
openssl rand -base64 48

# Then set the super-admin credentials the seed will create:
# BYLINE_SUPERADMIN_EMAIL=admin@byline.local
# BYLINE_SUPERADMIN_PASSWORD=change-me

pnpm tsx --env-file=.env.local byline/seed.ts
```

Then from the project root:

```sh
pnpm dev
```

Open http://localhost:5173/.

The [development environment guide](docs/01-getting-started/03-development-environment.md)
has the full notes, including what `db:init` resets, alternate database names,
and what the seed does.

## Contributing

Byline is built in the open and we would genuinely like to hear from you.
Questions, ideas, feature proposals, and bug reports are all welcome:

- **[Discussions](https://github.com/Byline-CMS/bylinecms.dev/discussions)** —
  questions, ideas, feature proposals, and "is this a bug, or am I holding it
  wrong?"
- **[Issues](https://github.com/Byline-CMS/bylinecms.dev/issues)** —
  reproducible bugs and concrete, well-scoped suggestions. The tracker doubles
  as our public roadmap.

**Pull request creation is currently restricted to repository collaborators.**
Not in response to anything — we have had no unsolicited pull requests at all
so far. We are a small team, large parts of the codebase still move week to
week, and we would rather spend our review time on the design conversation
behind a change than on a patch against code we are about to rewrite. We also
want our guidance on AI-assisted contributions settled before patches start
arriving rather than after. This is a stage, not a position, and we will say so
here when it changes.

So the most useful thing you can send us right now is a thoughtful issue: a bug
report we can reproduce, or a suggestion with the reasoning behind it. We'll triage
those ourselves and turn them into issues and pull requests on our side. If you
have already written a fix, describe it in an issue and link a branch on your
fork — if we agree it is the right change and want your commits, we would much
rather arrange access than reimplement your work.

[`CONTRIBUTING.md`](CONTRIBUTING.md) has the full detail, including the
reasoning above at length, our position on AI-assisted contributions, and the
commit, formatting, and DCO conventions. Please also read our
[Code of Conduct](CODE_OF_CONDUCT.md).

## FAQ

<details>
<summary>1. Who are you?</summary>
We’re pretty much nobody — at least not within the usual spheres of influence. We're an agency based in Southeast Asia, and we're fairly certain you've never heard of us. That said, we have a lot of experience building content solutions for clients — and we’re tired of fighting frameworks for core features our clients need and expect.
</details>

<details>
<summary>2. Will this work?</summary>
We hope so. Core is stable, but there's certainly still work to do.
</details>

<details>
<summary>3. What governance structures are you considering?</summary>
We really like the governance structure of [Penpot](https://community.penpot.app/t/penpots-upcoming-business-model-for-2025/7328). We're committed to 100% open-source software, with no "open core" or "freemium" gotchas.
</details>

<details>
<summary>4. Would you accept sponsorship?</summary>
Yes!
</details>

<details>
<summary>5. Would you accept venture or seed-round investment?</summary>
We’re not certain yet, and likely not at this early stage. Our priority is to figure out key aspects of the project first. What we feel strongly about, however, is that community contributions should remain accessible — not locked behind an enterprise or paywalled solution. Ultimately, our governance structure and commitment to being community‑driven will guide any financial decisions we make.
</details>

<details>
<summary>6. What's here now?</summary>
The storage, versioning, workflow, auth, client SDK, and admin UI are all in place. We're shipping under the 7.x line: APIs are stable and the core architecture is settled, with several capabilities (collection-versioning history, a stable public HTTP API, list-view materialisation under load) tracked as follow-up work with separate delivery decisions.
</details>

<details>
<summary>7. Why the Mozilla Public License (MPL-2.0) Version 2.0?</summary>

We chose the MPL as we feel this represents the best balance between community-driven open source software, and allowing commercial value-based services to flourish.

The Mozilla Public License 2.0 (MPL-2.0) is often described as a “file-level copyleft” license. That means it sits somewhere between very permissive licenses (like MIT or BSD) and strong copyleft licenses (like GPL). In simple terms: if someone modifies MPL-licensed source files, those modified files must remain open and distributed under the MPL. However, they can combine those files with their own proprietary code in the same larger project, as long as they keep the MPL files separate and respect the license terms.

This creates a clear boundary. Improvements to the original open-source codebase stay open and benefit the community. At the same time, companies can build additional features, integrations, services, or proprietary modules around it without being required to open-source their entire product. The obligation applies only to the specific MPL-licensed files that are modified or redistributed — not to the entire application.

Practically speaking, if someone uses MPL-licensed software in a commercial product, they can sell that product, host it as a service, or build paid offerings around it. If they modify the original MPL files and distribute those modifications, they must make those specific changes available under the MPL. If they simply link to or use the software without modifying those files, there is no requirement to open their own independent code.

We feel the MPL will help to encourage collaboration and shared maintenance of the core platform, while still supporting sustainable commercial ecosystems — which is why many teams see MPL-2.0 as a pragmatic middle path between fully permissive and strongly reciprocal open-source licenses.
</details>

## License

Mozilla Public License 2.0. See [LICENSE](LICENSE) and [COPYRIGHT](COPYRIGHT).

Copyright © 2026 Infonomic Company Limited

### Major Contributors

- Anthony Bouch — https://www.linkedin.com/in/anthonybouch/ — anthony@infonomic.io
- David Lipsky — https://www.linkedin.com/in/david-lipsky-4391862a8/ — david@infonomic.io
