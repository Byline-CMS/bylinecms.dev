---
title: "Core Document Storage"
path: "core-document-storage"
summary: "How Byline stores documents: typed store tables, field paths, flatten and reconstruct, immutable versioning, the current-version views, and what the model costs you."
---

# Core Document Storage

Companions:
- [Path Grammar](./04-path-grammar.md) — `field_path` on the store rows is one of two field-path notations; that document is the reference for both and for how they relate.
- [Relationships](../04-collections/03-relationships.md) — the first read consumer that spans collections.
- [Document Paths](../04-collections/05-document-paths.md) — `path` was the first system attribute promoted out of the storage layer; it now lives in a dedicated `byline_document_paths` table keyed by `(document_id, locale)`.
- [Collection Versioning](../04-collections/08-collection-versioning.md) — schema versioning sits beside, but is independent of, document versioning.
- [Storage benchmark sweep — December 2026](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-storage-sweep-summary.md) — the PostgreSQL and MySQL read-latency evidence cited below, with its environment, method, and stated limits.
- [`@byline/db-mysql` README](https://github.com/Byline-CMS/bylinecms.dev/blob/main/packages/db-mysql/README.md) — the second adapter's install steps, engine floor, and its documented differences from the Postgres adapter described here.

## Overview

This document explains where your content actually lives once Byline saves it, and why the storage layer is shaped the way it is. Read it if you are evaluating Byline's data model, writing an adapter, or trying to understand why adding a field to a collection needs no database migration.

### The vocabulary

Five terms carry most of the model. Everything below builds on them.

- **Document**: the core unit of content in Byline (one article, one page). Everything the CMS stores, versions, localizes, and serves is a document. A [collection](../04-collections/index.md) declares what shape a document takes (its fields, workflow, and hooks), so every document is an instance of exactly one collection: the collection is the unit of authoring, the document is the unit of content. A document has a stable id, is never edited in place, and is a tree rather than a flat record: a field can hold a group, a repeating array, or a sequence of blocks.
  - **Document version**: one saved state of a document. Every save inserts a new version; earlier versions stay exactly as they were. "The document" as a reader sees it is really its current version.
  - **Current version**: the most recent non-deleted version of a document, resolved by a database view rather than by a flag you maintain.
  - **Document revision**: a positive integer on the stable document row that advances for every committed editorial change, including changes outside the immutable version stream. Editable reads expose it as an optimistic-concurrency observation.
- **Store row**: a single field value, stored as one row in one of seven typed tables. A document version is not a record in a table of its own: it is the set of store rows that share its id.
- **Field path**: the dotted string on each store row that says which part of the document tree that value came from, such as `content.0.photoBlock.caption`. It is what lets a flat table hold a nested document.

Byline is document-centric in the same sense as a document store such as MongoDB or CouchDB. The document is what you read, write, version, and serve as a whole, and its shape is owned by your application rather than declared to the database. What differs is what sits underneath. Because a document decomposes into ordinary Postgres rows, you keep the guarantees a relational database provides: foreign keys to related documents, transactions spanning a document and the side tables written with it, typed columns with the full range of Postgres indexes behind your filters and sorts, and one query planner over the whole corpus. The rest of this document describes how those two sets of properties are made to coexist.

Byline persists documents in a **typed entity-attribute-value (EAV) store, partitioned by primitive type**. Seven typed store tables hold every field value, addressed by field path; a meta table holds stable identities for blocks and array items; a versions table carries lifecycle metadata; and a Postgres view materialises the current version per document.

### Why this model

The architecture exists to deliver three properties at once:

1. **Collection changes need no database DDL migration.** When you add, remove, or restructure a field on a `CollectionDefinition`, the typed store tables keep the same structure. Existing content can still require a content migration: reads use the current collection definition, so removing or renaming fields or block types can hide stored values or prevent subsequent saves. See [removed block types](../04-collections/08-collection-versioning.md#removed-block-types) for the current reconstruction limitation.
2. **Localization is metadata, not schema.** Every store row carries a `locale` column. Toggling a field's `localized` flag needs neither a database DDL migration nor a separate content migration. Reads interpret existing rows using the current declaration, and the next single-locale save converts the affected document's rows. Two display changes are intentional: a now-shared field uses the document's source-locale value, and a now-localized field is withheld on public exact reads of an ineligible locale. See [changing a field's localization](../08-internationalization/index.md#changing-field-localization) for the editorial consequences.
3. **Immutable versioning composes naturally.** A new version is an insert of new rows under a new version id. There is no copy-on-write of a JSON blob, no diff to compute against the previous version's columns, and no special handling for partial-version writes.

These compose only because the storage layer treats every field value as a row keyed by version, locale, and field path. Fold them into a per-collection table model and at least one of the three has to give.

The cost of EAV is read-time reconstruction across several tables. That is the model's central risk, and the [indicative benchmarks](#indicative-benchmarks) below show, for both adapters, which reads stay flat as a collection grows and which do not.

### Adapters

Everything above is a description of the model, not of one database. Byline ships two
adapters that implement it: `@byline/db-postgres`, the original adapter, and
`@byline/db-mysql`, added in v4.8.0, which requires MySQL 8.0.16 or later. Both implement the same
`IDbAdapter` contract, and the dialect-independent parts of the model described in this
document (flatten, reconstruct, the store manifest, field-path resolution, selective
field loading) live once in `@byline/core` rather than in either adapter, so an
improvement to the model benefits both databases at once. Each adapter still owns its
own schema, SQL, and driver-specific row normalisation; where the two databases genuinely
differ, they are free to differ, and each adapter documents its own divergences (the
[`@byline/db-mysql` README](https://github.com/Byline-CMS/bylinecms.dev/blob/main/packages/db-mysql/README.md)
covers that adapter's).

The contract instrument that keeps the two in sync is `packages/db-conformance`: a
private, unpublished workspace package holding one behavioural test suite, parameterised
over an `IDbAdapter` factory. Both adapters run the same suites against their own test
database; a change to the shared model that breaks either adapter's behaviour fails a
conformance suite before it fails anything a consumer would notice.

PostgreSQL is the CLI's default database choice. MySQL support is also
generally available: its storage layer passes the full conformance suite,
`@byline/search-mysql` passes the shared search-provider conformance suite, and
`byline init --database mysql` provisions and scaffolds the matching adapter,
environment variable, admin store, and optional search provider. MariaDB is not
supported.

The two adapters have been measured side by side on one developer machine. In the
December 2026 sweep on v7.0.0, single-document reads, batch reads, and populate cost
about the same on both engines. List reads on MySQL took roughly 2.7 to 4 times as long
as on PostgreSQL at 10,000 and 20,000 documents. The
[indicative benchmarks](#indicative-benchmarks) section gives the figures and their limits.

## What happens when you save a document

Before the reference sections, here is one document making the full round trip. Take a `news` collection with a localized `title`, a `category` relation, and a `content` blocks field, and suppose an editor saves the English version.

1. **You call the write path.** The admin interface sends accumulated patches; `@byline/client` sends a whole document. Both land in `document-lifecycle`, which resolves the collection and opens a transaction.
2. **Byline mints a version id.** A new UUIDv7 `document_version_id` is generated. It is time-ordered, so ordering by id orders by creation. The previous version's rows are not touched at any point in what follows.
3. **The document tree is flattened.** `flattenFieldSetData(fields, data, locale)` walks your `CollectionDefinition` alongside the submitted data and emits one `FlattenedFieldValue` per leaf. Compound fields (`group`, `array`, `blocks`) produce no row of their own; only their descendants do.
4. **Each value is routed to its store.** The field's declared type selects the table: `title` to the text store, a `number` to the numeric store, `richText` to the JSON store, the `category` to the relation store. Each block and array item also emits one `store_meta` row carrying its stable `_id`; a block's `_type` is recorded as the last segment of that row's path (`content.0.photoBlock`).
5. **Locale is stamped per row.** A localized field writes its locale code (`en`). A non-localized field writes the literal `'all'` (relations included, since relations are never localized). On a single-locale save, Byline checks the previous version for rows that disagree with the current localization flags. It also compares the submitted array and block structure with the editable read, including nested containers. If localization or structure requires rebuilding, it reads the full locale map, merges the submitted document by item identity, and writes all locales together. That save skips copy-forward, so removed items cannot reappear and translations follow surviving items rather than their former positions.
6. **Rows are inserted, one round trip per store.** Values are bucketed by store table and inserted in bulk. Locale copy-forward (carrying the untouched `fr` and `de` rows onto the new version) then runs inside the same transaction, one store table at a time. The PostgreSQL adapter issues one `INSERT ... SELECT` per store, and the MySQL adapter issues a `SELECT` followed by a bulk `INSERT` per store.
7. **Reading it back reverses the process.** A read selects that version's rows from every store in one `UNION ALL`, and `restoreFieldSetData` walks the schema again to rebuild the tree: picking the correct value column per store, resolving locale, and folding `_id` and `_type` back onto their blocks inline.

The resulting rows for a fragment of that document look like this:

```
field_path                            store      locale   value
──────────────────────────────────────────────────────────────────────────────
title                                 text       en       "Hello, world"
title                                 text       fr       "Bonjour, monde"
category                              relation   all      → target_document_id
content                               —          —        (no row — structure)
content.0.photoBlock                  meta       —        item_id "0193…"  (the block's _id, UUIDv7)
content.0.photoBlock.caption          text       en       "Sunrise"
content.0.photoBlock.images.0         meta       —        item_id "0193…"  (the array item's _id)
content.0.photoBlock.images.0.image   file       all      → file_id, storage_path
content.0.photoBlock.images.0.display boolean    all      true
```

Two things to notice. The `content` blocks field has no row of its own: walking your schema is what tells the reconstructor that `content.0` is a block rather than a value. And identity for that block lives in `store_meta`, never in the value tables, which is what lets patches such as `array.move` and `block.move` address an item without depending on its position.

## Where the data lives

Every physical table and view is prefixed `byline_`. The prefix is omitted below for readability.

```
documents                          ── logical document, never edited in place
  id                  uuid    pk   ── document_id (UUIDv7, time-ordered)
  collection_id       uuid    fk
  source_locale       text         ── the document's content-locale anchor
  order_key           text         ── optional editorial ordering
  ...

document_versions                  ── one row per saved version, immutable
  id                  uuid    pk   ── document_version_id (UUIDv7)
  document_id         uuid    fk
  collection_id       uuid    fk
  collection_version  int          ── schema version this version was written against
  status              text         ── 'draft' | 'published' | <workflow state>
  is_deleted          bool         ── tombstone for soft delete
  created_by          uuid
  created_at, updated_at

document_paths                     ── per-(document, locale) URL slug, outside the version stream
  document_id         uuid    pk   ── (composite with locale)
  locale              text    pk
  collection_id       uuid    fk
  path                text         ── derived via useAsPath + slugifier
  deleted_at          timestamp    ── NULL while the path is live
  alive               bool         ── stored generated true-or-NULL marker
                                   UNIQUE(collection_id, locale, path, alive)
```

Every store table shares the same base columns (`id`, `document_version_id`, `collection_id`, `field_path`, `field_name`, `locale`, `parent_path`, timestamps) and adds its own value columns:

```
store_text       value text, word_count int
store_numeric    number_type, value_integer | value_decimal | value_float
store_boolean    value boolean
store_datetime   date_type, value_date | value_time | value_timestamp_tz
store_json       value jsonb, json_schema, object_keys[]
store_file       file_id, filename, mime_type, file_size, storage_provider,
                 storage_path, image_* metadata, variants jsonb
store_relation   target_document_id, target_collection_id,
                 relationship_type, cascade_delete

store_meta       type, path, item_id, meta jsonb
                 ── one row per block or array item: item_id holds its stable _id
                    (UUIDv7); a block's _type is the last segment of path. meta
                    holds { "label": "…" } for a block with an editorial label
                    and is null otherwise. It has no field_path or locale column.

current_documents             view ── ROW_NUMBER() OVER (PARTITION BY document_id) → rn = 1
current_published_documents   view ── filtered to status='published' first, then ROW_NUMBER
```

The numeric, datetime, and file stores keep several typed columns rather than one, plus a discriminator (`number_type`, `date_type`) so the reconstructor knows which column to read. That is why "seven tables" does not mean "seven `value` columns".

Every store table carries `UNIQUE(document_version_id, field_path, locale)` (the constraint that makes a field value at a path in a locale singular by construction) plus secondary indexes matched to how each store is queried: GIN full-text and btree on `store_text.value`, range indexes on the numeric and datetime columns, and target/reverse-lookup indexes on `store_relation`.

The single source of truth for field type to store table lives at `packages/core/src/storage/field-store-map.ts`:

| Field type                          | Store table       |
|-------------------------------------|-------------------|
| `text`, `textArea`, `code`, `select` | `store_text`     |
| `integer`, `float`, `decimal`, `counter` | `store_numeric` |
| `boolean`, `checkbox`               | `store_boolean`   |
| `date`, `time`, `datetime`          | `store_datetime`  |
| `richText`, `json`, `object`        | `store_json`      |
| `file`, `image`                     | `store_file`      |
| `relation`                          | `store_relation`  |

A contract test enumerates every declared field type so the mapping cannot drift. Both the Postgres adapter (UNION ALL and filter SQL generation) and `@byline/client`'s `parseWhere` consume it.

## How field paths address a tree

Your document is a tree; the store is flat. The field path is the bridge: a dotted key on every store row, built from field names, array and block indices, and block types. `content.0.photoBlock.caption` reads as: the `content` field, its first item, which is a `photoBlock`, and that block's `caption`.

Three rules govern it:

- **Compound fields carry no leaf row.** `group`, `array`, and `blocks` contribute path segments but no value of their own.
- **Identity lives in `store_meta`.** Blocks and array items get a stable `_id` (UUIDv7) there, never in the value tables, and a block's `_type` is the last segment of its meta row's path. Position is an accident of the current order; `_id` is not. A block's [editorial label](../04-collections/02-blocks.md#editorial-labels) is stored on the same row, in the `meta` column, so it follows the block's identity and has no locale.
- **`_id` is synthetic metadata.** It is never persisted through `flattenFieldSetData` and never treated as a data key by renderers. The flattener emits it; the reconstructor consumes it. `RESERVED_FIELD_NAMES` enforces this at config load.

The full grammar (including the distinction between the instance paths stored here and the declaration paths used in configuration) is specified in [Path Grammar](./04-path-grammar.md).

## Flatten and reconstruct

```
write path:
  document data (tree)
    → flattenFieldSetData(fields, data, locale)      ── storage-flatten.ts (packages/core/src/storage/)
    → FlattenedFieldValue[]
    → bucketed by store type
    → INSERT INTO store_<type> (...) VALUES (...)    ── one round trip per store

read path:
  document_version_id
    → SELECT FROM store_text UNION ALL ...           ── 7-way UNION ALL
    → FlattenedFieldValue[]
    → restoreFieldSetData(fields, rows, locale)      ── storage-restore.ts (packages/core/src/storage/)
    → document data (tree)
```

The reconstructor is **schema-aware**. It walks your `CollectionDefinition.fields`, looks up each row by path, extracts the value from the correct column of the seven candidates, resolves locale (unwrapping `{ en: value }` to `value` for single-locale reads), and reassembles the tree. Meta rows fold in inline: there is no second pass to attach `_id` and `_type`.

The per-store SELECT lists come from a **declarative column manifest**. The manifest data itself (`store-manifest.ts`) is dialect-independent and lives in `@byline/core`; each adapter generates its own SQL from it (the Postgres adapter's `storage-store-manifest.ts` builds the Drizzle `SQL` fragments and `pgNullCast()`). Adding a column to a store table is a one-line manifest change and every SELECT in the UNION ALL updates structurally, so positional mismatches between stores are impossible by construction.

## Why EAV, and what it costs

Three models can back a headless CMS. Byline picked the third, and the tradeoffs are worth stating plainly rather than assuming.

### A table per collection

Each collection becomes its own SQL table, with a column per field. Table-per-collection content systems use this architecture.

**Advantages.** Queries are ordinary SQL against ordinary columns, so filtering, sorting, and joining are as fast and as familiar as your database can make them. The schema is self-describing, and existing tooling (reporting, BI, migrations) works without adaptation.

**Disadvantages.** Every schema change is a migration. Adding a field, renaming one, or making one localized means DDL, a deployment step, and a rollback plan. Localization forces a choice between a column per locale, a sidecar table per collection, or a row per locale with a discriminator, and each of those complicates every query. Versioning needs a parallel history table per collection, kept in step with the live one forever.

### One JSON document per version

Each version stores its whole document as a single JSONB blob.

**Advantages.** Reads are a single keyed lookup with no reconstruction. Versioning is trivial: a new blob per version. Schema changes need no migration, since the blob has no fixed shape.

**Disadvantages.** Filtering and sorting on a field inside the blob depends on expression indexes that must be declared per field, which quietly reintroduces the migration step you were avoiding. Partial reads are impossible: fetching a title for a list view deserialises the whole document. There is no type discipline at rest, so a field's type is whatever was last written.

### Typed EAV, partitioned by primitive type

Byline's model: one row per field value, in the table matching that value's primitive type.

**Advantages.** Schema changes need no migration; localization is a column, not a shape; versioning is an insert. Values stay typed at rest, so filters and sorts run against real Postgres types with real indexes: numeric ranges on numeric columns, full-text on text columns. Reads can be pruned to the stores and fields a request actually needs.

**Disadvantages.** Reading a document means reconstructing it across up to seven tables, and reconstruction is schema-aware work rather than a keyed lookup. A write amplifies into one row per leaf field per locale. List views pay for a window function over every version in the collection. These costs are real, and the [indicative benchmarks](#indicative-benchmarks) below report measurements of the read costs.

The honest summary: Byline trades a well-understood read cost for the removal of migrations from the day-to-day loop. That trade is only defensible if the read cost stays bounded, which is what the benchmarks below give an indication of.

## Selective field loading

A 7-way UNION ALL is fine for a full document read and wasteful for a list view that only needs `title` and `updatedAt`. Selective field loading prunes both axes: the **store level** (skipping tables the request does not need) and the **field level** (trimming sibling fields out of the reconstructed result).

```
Route loader / @byline/client
  → caller specifies fields: ['title', 'views']
  → resolveStoreTypes(fields, fieldNames)
    → walks compound types recursively (blocks/array/group → child store types)
    → returns Set<StoreType> e.g. { 'text', 'numeric' }
  → adapter builds UNION ALL of only those stores
  → reconstruction trims output to the requested field names
```

For a list view requesting `[title, status, updatedAt]`, six of seven stores are skipped at SQL time. The admin list view derives the field set automatically from `CollectionAdminConfig.columns`, so list pagination never triggers a full document read.

When you omit `fields`, the full 7-way UNION ALL runs. Single-document reads (the edit view, detail reads) take that path by default.

## Versioning

Saved versions are **immutable by default**, identified by a time-ordered UUIDv7 `document_version_id`. Creating a version inserts new rows under the new id; the previous version's rows stay untouched. The `current_documents` view resolves "latest":

```sql
SELECT *,
       ROW_NUMBER() OVER (PARTITION BY document_id ORDER BY id DESC) AS rn
FROM document_versions
WHERE is_deleted = false
```

…then filters to `rn = 1`.

Status changes are the exception: they mutate the existing version row in place. Status is lifecycle metadata rather than content, so publishing a draft does not fork a version.

Locale copy-forward on a versioned write runs **inside the write's transaction, one statement per store table**. When only `en` is being written, the PostgreSQL adapter issues seven sequential `INSERT ... SELECT` statements — one for each of the text, numeric, boolean, datetime, JSON, relation, and file stores — that carry the `fr` and `de` rows forward from the previous version. These are seven round trips, not one, because the driver does not accept several statements in one parameterised query. The MySQL adapter cannot generate a row id inside an `INSERT ... SELECT`, so for each of the same seven stores it reads the previous version's rows with a `SELECT`, assigns a new UUIDv7 to each row in the application, and writes them with one bulk `INSERT`. That is up to fourteen round trips; the adapter skips the `INSERT` for a store that has no rows to carry. On both engines the statements commit or roll back together with the rest of the version write.

### Immutable media retention

A `store_file` row belongs to an immutable document version. Its `storage_path` and persisted
variant paths are therefore historical references, not disposable properties of whichever version
is current today. Several versions (and documents created through duplication) can refer to the
same stored object.

Soft delete preserves that model. It tombstones every version and marks each retained path row
inactive, but it does not delete field rows, uploaded sources, or generated variants from external
storage. A later storage-level un-delete can reactivate the versions and path rows without
discovering that historical media has disappeared.

Byline currently has no supported purge or reference-safe storage reclamation operation. Code must
not infer exclusive object ownership from one document or version. The full upload-side contract
is documented in [Immutable media retention](../04-collections/11-immutable-media-retention.md);
[issue #72](https://github.com/Byline-CMS/bylinecms.dev/issues/72) owns the design for persisted
generation recipes, provider-neutral source reads, shared-reference analysis, regeneration, and
eventual cleanup.

## Status-aware reads

Public consumers (`@byline/client` defaults to `status: 'published'`) read through a second view:

```sql
SELECT *,
       ROW_NUMBER() OVER (PARTITION BY document_id ORDER BY id DESC) AS rn
FROM document_versions
WHERE is_deleted = false
  AND status = 'published'                 -- filter BEFORE the window
```

The status filter runs **before** the window function. That ordering is the whole point: a draft saved over a previously published version does not hide the published content, so your public readers keep seeing the last published version until the draft is itself published. The view is the read-side complement of immutable versioning: the current published version is a function of the data, not of editor intent.

The adapter's `readMode?: 'published' | 'any'` threads through `findDocuments`, `getDocumentById`, `getDocumentByPath`, `getDocumentsByDocumentIds`, and `populateDocuments`. Admin paths default to `'any'` (the adapter default); `@byline/client` defaults to `'published'`.

## Changes outside the version stream

Immutable versioning gives content changes a complete, queryable history: every save is a new version row, and the admin **History** view renders that lineage with per-version diffs. Two classes of change deliberately sit **outside** that stream (the [document-level versus version-level](./index.md#3-document-level-vs-version-level) split described in the architecture overview):

1. **Document-level system fields** — `path` (`byline_document_paths`), the editorial `availableLocales` set (`byline_document_available_locales`), and the tree edge (`byline_document_relationships`). You edit these through dedicated **non-versioned** writes (`updateDocumentPath`, `setDocumentAvailableLocales`, `placeTreeNode`) that mint no version and do not reset status. They are document-level and sticky across versions, so gating them behind the publish workflow would falsely imply per-version staging. See [Internationalization](../08-internationalization/index.md), [Document Paths](../04-collections/05-document-paths.md), and [Document Trees](../04-collections/04-document-trees.md).
2. **Status and lifecycle transitions** — these mutate the version row in place rather than forking a version, so a publish → unpublish → re-publish sequence is not independently recorded by the version timeline beyond the current status value.

Dedicated non-versioned lifecycle services pair these changes with the document-level audit log:
`updateDocumentSystemFields` records path and advertised-locale changes, `changeDocumentStatus`
records explicit status transitions, `unpublishDocument` records a published-to-archived
transition when it changes at least one version, and explicit tree mutations record placement
changes. Deletion atomically tombstones every version and path row; a tree-document deletion also
records child promotion and parent edge removal in the same transaction.

That database and audit commit is the success boundary. Post-commit `afterTreeChange` and
`afterDelete` failures do not reject or undo the delete; the lifecycle returns
`committed-with-side-effect-failures` for reconciliation and logging instead. Soft delete performs
no object-storage cleanup: immutable media remains retained until a future reference-safe purge
exists. SDK whole-document updates still write their optional path and locales through version
creation rather than the direct system-field audit service, so if you need dedicated before/after
audit rows you must use that entry point. The admin surfaces available audit rows as a **Document
history** tab beside the version timeline. See
[Auditability](../07-auth-and-security/02-auditability.md) for the full reference.

### Revision is separate from version and audit history

`byline_documents.revision` protects the whole logical document. A content save
creates a new immutable version and advances the revision once. Status, path,
advertised-locale, source-locale, scheduling and actual tree/order changes mint
no content version, but still advance that same revision. A multi-part Save or
structural operation advances each changed document once within its owning
transaction.

The revision is an optimistic-concurrency token, not a historical sequence.
Callers compare it for equality and carry the exact successful receipt rather
than infer the next value. The maximum is JavaScript's largest safe integer.
New and upgraded documents start at 1, and soft deletion never resets the
counter.

Audit timestamps cannot replace this counter. Two writes may share a database
timestamp resolution, audit insertion can occur at a different point in the
transaction, and finding the latest audit row does not atomically lock the
document being changed. The document row is the serialization point: a guarded
mutation locks it, compares the caller's observed revision, writes all related
state, and advances the revision before commit.

Ordinary published and historical reads do not expose a write token. SDK
writers use `findByIdForEdit()`, `findForEdit()`, `getTreeForEdit()` or a
singleton's `getForEdit()` to obtain one coherent current observation. A stale
or omitted observation fails closed; lifecycle code never attaches a freshly
fetched token to work prepared from older state.

## Indicative benchmarks

This section reports what Byline's storage calls cost as a collection grows, on both adapters. The primary evidence is a sweep run on 7 December 2026 against Byline v7.0.0, summarised in [`2026-12-07-storage-sweep-summary.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-storage-sweep-summary.md). Read the figures as indicative, with these limits in mind:

- **They come from one developer machine in ordinary use.** Both databases ran locally in Docker while other applications were running. PostgreSQL's settings were read on the day and are the image defaults. MySQL's were image defaults when checked on 5 December and were not re-read. This is not a tuned production database host, and the figures are not a production performance gate.
- **They time storage calls, not requests.** The harness calls the adapter's `getDocumentById`, `findDocuments`, and `getDocumentsByDocumentIds` and core's `populateDocuments` directly. The figures are not end-to-end `@byline/client` or HTTP latency, and they include no caching. A host can cache rendered pages or resolved documents above this layer; the [caching guide](../05-reading-and-delivery/06-caching.md) describes the reference application's opt-in data cache and CDN middleware.
- **The scales follow realistic installations.** Few installations hold more than a few thousand publications, and 10,000 to 20,000 is the realistic ceiling. The sweep measured 1k, 5k, 10k, and 20k articles as the realistic range, and 100k as a theoretical stress point. Read the realistic range first.
- **Figures vary between sessions.** An earlier sweep on 5 December measured batch and populate reads lower than this one did, and the cause is unknown. [Comparison with the 5 December sweep](#comparison-with-the-5-december-sweep) reports what a same-day comparison of the two revisions did and did not show.

If you are sizing a production deployment, rerun the harness on your own infrastructure. The [benchmark README](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/README.md) has the commands.

### Environment and method

The sweep summary records the following environment and method.

| | |
|---|---|
| Date | 7 December 2026 |
| Byline revision | `da198d35` (v7.0.0), with no uncommitted changes under `packages/` |
| Host | Apple M5 Max, 128 GB, macOS (darwin arm64); Docker VM with 16 GB. Other applications were running, with a load average between 3 and 7 |
| Node | v26.13.0 |
| PostgreSQL | 18.4 (`postgres:latest` image), image-default settings: `shared_buffers` 160 MB, `work_mem` 4 MB, `max_parallel_workers_per_gather` 2, `jit` on |
| MySQL | 9.7.1 (`mysql:9.7.1` image), the container used on 5 December, when its image-default settings were recorded: `innodb_buffer_pool_size` 128 MB, `sort_buffer_size` and `join_buffer_size` 256 KB. They were not re-read for this run |
| Connections | Local loopback, both engines without TLS |
| Protocol | Each scale is seeded, brought to steady state, then measured with 10 warmups and 50 timed samples per query shape. Steady state means `VACUUM ANALYZE` on PostgreSQL and `ANALYZE TABLE` on every `byline_*` table on MySQL. The engines ran one after the other, never concurrently |
| Fixture | `bench-articles` (9 fields across 5 store tables) plus `bench-media` (one per 50 articles, minimum 20). One version per document, `en` only, and no localized fields. Documents are seeded as drafts and read in the current-version mode. The two bench collections are the only collections in each benchmark database |

Before the timed samples, every run passed the harness's untimed sanity checks on both engines at every scale. The checks cover the filter-match count, sort order, page order, the batch size of 50, and that populated relations resolve.

The steady-state step affects the PostgreSQL figures. The 5 December summary records that a sweep measured straight after seeding gave 94 ms for PostgreSQL filter plus sort at 10k, against 49–50 ms on the same data in steady state. The seed script has ended with the steady-state step since then.

### Realistic range: 1k to 20k articles

Each cell is the median of 50 timed samples in milliseconds, with the 95th percentile in parentheses. The unedited harness reports are [`2026-12-07-postgres-realistic.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-postgres-realistic.md) and [`2026-12-07-mysql-realistic.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-mysql-realistic.md).

| Operation | Engine | 1k | 5k | 10k | 20k |
|---|---|---:|---:|---:|---:|
| `getDocumentById`, full reconstruction | PostgreSQL | 2.18 (2.62) | 1.85 (1.99) | 1.70 (1.85) | 1.71 (2.23) |
| | MySQL | 1.53 (1.64) | 1.54 (1.67) | 2.18 (2.44) | 2.41 (2.80) |
| `getDocumentById`, `select: ['title']` | PostgreSQL | 1.15 (1.27) | 1.00 (1.06) | 1.05 (1.11) | 1.32 (1.50) |
| | MySQL | 1.02 (1.10) | 1.00 (1.20) | 1.09 (1.36) | 1.61 (1.74) |
| `findDocuments`, page 1 of 20 | PostgreSQL | 4.71 (5.45) | 6.75 (8.07) | 11.26 (11.86) | 17.89 (18.46) |
| | MySQL | 5.46 (6.87) | 17.48 (19.23) | 30.71 (32.10) | 58.96 (60.53) |
| `findDocuments`, `$contains` on title + sort by views | PostgreSQL | 7.52 (8.60) | 15.20 (15.70) | 25.91 (26.74) | 46.94 (47.95) |
| | MySQL | 12.62 (13.58) | 46.32 (48.75) | 93.58 (94.54) | 186.66 (187.68) |
| `getDocumentsByDocumentIds`, batch of 50 | PostgreSQL | 10.12 (12.81) | 11.74 (13.38) | 7.40 (11.39) | 7.31 (10.71) |
| | MySQL | 9.30 (11.58) | 8.57 (10.79) | 8.37 (11.74) | 10.70 (13.20) |
| `populateDocuments`, depth 2, 20 sources × 1 relation | PostgreSQL | 3.51 (4.03) | 2.87 (3.71) | 3.87 (4.61) | 2.50 (3.11) |
| | MySQL | 4.38 (4.79) | 3.84 (4.25) | 3.64 (4.36) | 3.78 (4.68) |

### Theoretical stress point: 100k articles

Few installations approach this scale. The cells use the same format; the unedited harness reports are [`2026-12-07-postgres-100k.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-postgres-100k.md) and [`2026-12-07-mysql-100k.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-mysql-100k.md).

| Operation | PostgreSQL | MySQL |
|---|---:|---:|
| `getDocumentById`, full reconstruction | 2.34 (2.65) | 2.37 (3.02) |
| `getDocumentById`, `select: ['title']` | 1.80 (2.10) | 1.48 (1.75) |
| `findDocuments`, page 1 of 20 | 172.73 (176.95) | 334.43 (337.35) |
| `findDocuments`, `$contains` on title + sort by views | 119.29 (131.80) | 1141.39 (1156.28) |
| `getDocumentsByDocumentIds`, batch of 50 | 8.10 (11.49) | 11.97 (14.05) |
| `populateDocuments`, depth 2, 20 sources × 1 relation | 3.25 (3.75) | 3.39 (3.99) |

The same MySQL container had a 128 MB InnoDB buffer pool when checked on 5 December. Its settings were not re-read on 7 December. Whether the 100k data set exceeded the pool, and whether that affected these figures, is unverified. The specification for the benchmark refresh also states that a cost seen only at 100k does not on its own justify a code change.

### What the data says

**Single-document reads stay flat on both engines.** A full reconstruction takes about 1.5–2.4 ms and a title-only read about 1.0–1.6 ms, whether the collection holds 1k or 20k articles, and at 100k they measure 2.3–2.4 ms and 1.5–1.8 ms. The cost of the `UNION ALL` across the store tables depends on the fields in one document, not on the number of documents in the collection. Selective field loading removes the store tables the request does not need, which accounts for the difference between the two rows.

Reconstruction cost is the main objection to EAV, and at these scales it measured about 2 ms. Byline therefore does not keep a read-cache JSON column on `document_versions`: a cache could save very little on this path, and it would add a denormalised copy of every version to keep in step. You can rerun the harness if your deployment gives you a reason to revisit that decision.

**Batch reads and populate do not grow with collection size.** A batch of 50 takes 7–12 ms and a depth-two populate of 20 sources 2.5–4.4 ms on both engines, with no trend from 1k to 100k. These are the paths a public cache miss mostly takes. Populate issues one batched read per depth level and target collection, so a deeper graph adds round trips per level, not per document. `hasMany` populate and rich-text relation population fetch their targets through the same batched `getDocumentsByDocumentIds` read.

**The page of 20 grows with collection size on both engines.** PostgreSQL measures 6.8, 11.3, and 17.9 ms at 5k, 10k, and 20k, about 0.7 ms per 1,000 articles. MySQL measures 17.5, 30.7, and 59.0 ms, about 2.8 ms per 1,000, which is 2.7× PostgreSQL's time at 10k and 3.3× at 20k. At 100k the PostgreSQL page measures 172.7 ms, well above its realistic-range trend, and the sweep does not explain why.

**Filter plus sort is the costliest read at realistic scale, and the two engines now differ most here.** PostgreSQL measures 15.2, 25.9, and 46.9 ms at 5k, 10k, and 20k, about 2.1 ms per 1,000 articles. MySQL measures 46.3, 93.6, and 186.7 ms, about 9.4 ms per 1,000, which is 3.6× PostgreSQL's time at 10k and 4.0× at 20k. PostgreSQL reads the page and its total in one statement; MySQL still runs a separate count. The filter is a leading-wildcard substring match (`'%storage%'`) that an ordinary index cannot serve, and it matches 1 article in 15. For public-facing search, use the full-text `SearchProvider` and not `$contains`.

### Comparison with the 5 December sweep

A sweep on 5 December 2026 measured revision `e9ae6fc0`, before four changes to `findDocuments` shipped in v6.16.0. Its [summary](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-05-storage-sweep-summary.md) used the same machine, engines, fixture, and protocol. The two sweeps ran in different sessions, and the 7 December session measured batch and populate reads higher: a batch of 50 took 4–6 ms on 5 December and 7–12 ms on 7 December, and populate about 2 ms against 2.5–4.4 ms.

To separate code from session, each engine was seeded once at 10,000 articles on 7 December and measured alternately with the adapters built at `e9ae6fc0` and at `da198d35`, two runs each. The cells are medians in milliseconds, from [`2026-12-07-revision-comparison-10k.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-07-revision-comparison-10k.md).

| Operation | Engine | `e9ae6fc0`, run 1 | `e9ae6fc0`, run 2 | `da198d35`, run 1 | `da198d35`, run 2 |
|---|---|---:|---:|---:|---:|
| `getDocumentById`, full reconstruction | PostgreSQL | 2.13 | 2.12 | 1.69 | 1.68 |
| | MySQL | 2.26 | 2.17 | 2.39 | 2.43 |
| `getDocumentById`, `select: ['title']` | PostgreSQL | 1.00 | 1.29 | 1.02 | 1.01 |
| | MySQL | 1.57 | 1.42 | 1.41 | 1.62 |
| `findDocuments`, page 1 of 20 | PostgreSQL | 17.15 | 17.35 | 13.34 | 13.53 |
| | MySQL | 32.83 | 24.33 | 31.45 | 31.16 |
| `findDocuments`, `$contains` on title + sort by views | PostgreSQL | 54.02 | 54.12 | 26.62 | 26.96 |
| | MySQL | 172.38 | 83.15 | 88.63 | 87.73 |
| `getDocumentsByDocumentIds`, batch of 50 | PostgreSQL | 8.42 | 7.24 | 8.27 | 7.63 |
| | MySQL | 9.07 | 8.95 | 9.92 | 8.51 |
| `populateDocuments`, depth 2, 20 sources × 1 relation | PostgreSQL | 2.98 | 2.61 | 3.50 | 3.09 |
| | MySQL | 2.86 | 3.48 | 2.46 | 4.02 |

The comparison supports three statements, each limited to 10k and to two runs per revision.

- **The comparison did not reproduce a twofold regression in batch or populate reads.** At 10k, the old revision also measured higher than it had on 5 December. The alternating runs do not establish identical performance: PostgreSQL populate measured 2.98 and 2.61 ms on the old revision against 3.50 and 3.09 ms on v7.0.0, and PostgreSQL full single-document reads moved the other way, from 2.13 and 2.12 ms to 1.69 and 1.68 ms. The cause of the cross-date difference remains unknown.
- **PostgreSQL list reads are faster on v7.0.0.** The page of 20 went from about 17.3 to 13.4 ms, and filter plus sort from about 54.1 to 26.8 ms.
- **MySQL list reads took longer on v7.0.0 for a collection that holds nearly all versions.** The page of 20 went from 24.33 to 31.31 ms, about 29% longer, and filter plus sort from 83.15 to 88.18 ms, about 6% longer. Each comparison uses the one retained old-revision run and the mean of two v7.0.0 runs. The first MySQL run at `e9ae6fc0` had a filter-plus-sort median of 172.38 ms and a p95 of 249.33 ms, and is excluded as a high-variance run. The direction is consistent with the earlier collection-scoping measurements described in [List-read changes in v6.16.0](#list-read-changes-in-v6-16-0). This comparison is between whole revisions, so it cannot isolate the contribution of that one change.

### Where list time goes

The [read-path trace](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-05-read-path-trace.md) recorded every statement in one list call per shape at 10k, and captured query plans. It ran at `e9ae6fc0`, so it describes the read path before v6.16.0, and the next section says which of its findings that release addressed. Each traced call is a single sample, so read it for proportions and not for timings. It found the following.

- **The count and page statements dominate.** `findDocuments` ran six sequential statements: a count, the page, two locale lookups, the store-table union, and the meta rows. The count and the page took 83–92% of the wall time of the article lists on both engines. The locale lookups, field values, meta rows, and in-process reconstruction added 2.5–7.6 ms together. Reconstruction is not where list time goes.
- **The count repeated the page's work.** For filter plus sort, the count took 22 of 51 ms on PostgreSQL and 42 of 94 ms on MySQL.
- **The current-version window covered every version in the installation.** Both current-version views partition by `document_id` alone, so neither engine could apply the collection filter before the `ROW_NUMBER()` window. Historical versions are not marked deleted, so the window's input grows with saves as well as with documents. Listing a 200-document collection cost about half as much as listing the 10,000-document collection on PostgreSQL, and about 80% as much on MySQL.
- **PostgreSQL joined `byline_documents` before `LIMIT`.** The page plan looked up `byline_documents` 10,000 times before its top-N sort, about 4 ms of a 9.4 ms page statement. MySQL sorted first and looked up only the 20 surviving rows.
- **The substring filter dominated filter plus sort, and each engine paid for it differently.** PostgreSQL sequentially scanned every `byline_store_text` row in the database, about 15 ms of a 26 ms statement. MySQL probed `byline_store_text` once per windowed document, about 32 ms of a 51 ms statement. A PostgreSQL trigram index (`pg_trgm`) could serve the pattern, but the run did not test one and found no realistic-scale reason to add one.

### List-read changes in v6.16.0

Byline v6.16.0 changed `findDocuments` in response to the trace. The [read-path code review](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-12-read-path-review.md) records a before-and-after measurement for each change in its "Outcome" section, on the same machine and engines with 10,000 articles and 200 media. All figures in this table come from that file.

| Change | What was measured at 10k | PostgreSQL | MySQL |
|---|---|---:|---:|
| The count no longer evaluates the field-sort join | Count statement of a sort-only list | 13.2 → 5.6 ms | 28.5 → 12.0 ms |
| `findOne` skips the count (`skipTotal` hint) | Median of the adapter call for an exact-match lookup | 15.3 → 9.5 ms | 21.9 → 11.7 ms |
| `findDocuments` and `getDocumentCountsByStatus` number only the listed collection's versions | One traced list of the 200-document collection | 8.0 → 3.0 ms | 20.8 → 3.1 ms |
| The page and its total come from one statement (PostgreSQL only) | Median, page of 20 | 17.23 → 13.89 ms | Not adopted |
| | Median, filter + sort | 45.96 → 26.95 ms | Not adopted |
| | Median, sort only | 25.27 → 21.85 ms | Not adopted |

Three qualifications apply to this table.

- **Each row is a separate comparison made for one change.** The rows mix medians, single traced calls, and single statements, so do not subtract them from the sweep tables. The 7 December sweep measures all four changes together.
- **MySQL keeps its separate count.** On MySQL the single-statement form improved filter plus sort (96.61 → 55.06 ms) but slowed the plain page of 20 (31.91 → 39.99 ms), so it was reverted there. A restructured MySQL page query is deferred in [issue #115](https://github.com/Byline-CMS/bylinecms.dev/issues/115).
- **Collection scoping has a cost on MySQL.** For a collection holding about 98% of all versions, the MySQL page went from 25.1 to 31.5 ms and filter plus sort from 90.3 to 97.9 ms. That trade-off was accepted. On PostgreSQL the dominant collection was unchanged or faster.

### Comparison with the July 2026 sweep

An earlier sweep on 2026-07-21 measured PostgreSQL only: PostgreSQL 17 on an Apple M1 Pro, at 1k, 10k, 50k, and 100k, with the same fixture and query shapes. Its [summary](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-07-21-storage-cold-summary.md) carries the figures and an April baseline.

Every PostgreSQL shape measured lower in December than in July at 10k and at 100k. The sweeps are not directly comparable. They ran on different hardware and PostgreSQL versions, and the July harness measured straight after seeding, a condition that inflates PostgreSQL list figures. The 5 December summary states that these measurements cannot separate hardware, engine, method, and code effects, and it attributes no direction to the difference.

The July sweep is the only one that measured 50k. It recorded medians of 134.91 ms for the page of 20 and 455.08 ms for filter plus sort at that scale, under the July conditions described above. Treat those two figures as historical.

### What the sweep did not measure

- **Version history and other collections.** Every fixture document has one version, and the bench collections are alone in their database. The trace established that list cost follows the number of versions, not only the number of documents. Since v6.16.0 that means the versions in the listed collection.
- **Localized fields.** The fixture has none. A filter or sort on a localized field uses a per-row locale-eligibility expression that the fixture never exercises.
- **Published-mode reads and multiple locales.** The fixture is read in the current-version mode, in `en` only.
- **Writes.** The sweep measured reads only. A separate measurement on 9 November 2026, PostgreSQL only at 10,000 documents, timed one single-locale save at a median of 9.93 ms ([`2026-11-09-storage-save-single-locale.md`](https://github.com/Byline-CMS/bylinecms.dev/blob/main/benchmarks/storage/results/2026-11-09-storage-save-single-locale.md)). Bulk write throughput has not been measured.
- **Concurrent clients and cached delivery.** Each sample is one call on an otherwise idle database. The root-level `benchmarks/*.txt` files record separate HTTP-tier runs with autocannon.
- **Hosted databases.** Both engines ran on local loopback. The review estimates that sequential round trips would add several milliseconds per read on a hosted database, but no remote database was measured.
- **Wider relation graphs.** Populate ran with one relation per source document. A graph with more relations per source, or with `hasMany` relations, has not been measured.
- **Plan stability.** The trace captured plans once, at 10k. Nothing reruns those plans to detect a change.

## Architectural risks and mitigations

### List reads are the one path that grows with collection size

This is the risk to track. Single-document reads, batch reads, and populate did not grow with the collection in the [December 2026 sweep](#indicative-benchmarks). The two list shapes did, on both engines. At 20,000 articles the page of 20 measured 17.89 ms on PostgreSQL and 58.96 ms on MySQL, and filter plus sort measured 46.94 ms and 186.66 ms. At the theoretical 100,000-article point the page measured 172.73 ms and 334.43 ms, and filter plus sort 119.29 ms and 1,141.39 ms. Those figures are from v7.0.0 and include the v6.16.0 list-read changes.

Three costs grow with the collection on a list read:

- **The current-version window.** Since v6.16.0, `findDocuments` and `getDocumentCountsByStatus` read a collection-scoped derived table, so the `ROW_NUMBER()` window numbers the non-deleted versions of the listed collection. Historical versions are not marked deleted, so this input grows with every save as well as with every document. The two current-version views are unchanged and still number every version in the installation before a collection filter applies.
- **The total.** The MySQL adapter runs a separate count statement that repeats the page statement's filtering. The PostgreSQL adapter reads the total from the page statement and counts separately only for an empty page beyond page 1.
- **The `byline_documents` join on PostgreSQL.** `order_key` and `source_locale` live on the document-grain `documents` table, and the PostgreSQL plan joins that table to every current version before `ORDER BY … LIMIT`. In one plan at 10,000 articles this accounted for about 4.3 ms of a 9.6 ms page statement. MySQL's plan already performs the join after `LIMIT`.

**Deferred mitigations.** Each of these is tracked in an open issue and has not been implemented:

- Deferring the PostgreSQL `byline_documents` join until after `LIMIT` is tracked in [issue #40](https://github.com/Byline-CMS/bylinecms.dev/issues/40). The wall-time saving is unmeasured. A `pg_trgm` index for leading-wildcard filters remains an option in the same issue; the December run did not test one and found no realistic-scale reason to add it.
- Partitioning both current-version views by `(collection_id, document_id)` is tracked in [issue #114](https://github.com/Byline-CMS/bylinecms.dev/issues/114). It requires a numbered core storage migration step in each adapter, and it would replace the collection-scoped derived table.
- Returning the page and its total from one statement on MySQL, running independent reads concurrently, and sharing query-building SQL between the two adapters are tracked in [issue #115](https://github.com/Byline-CMS/bylinecms.dev/issues/115).

The trigger recorded in issue #40 for taking up the performance items is a real large-collection deployment reporting slow admin list pagination.

**Materialising `current_documents` as a table** (trigger-maintained or periodically refreshed) would remove the window recompute and fold the join into the stored row. The December read-path review does not recommend it on the current evidence, because the single-statement total and collection scoping address the measured costs without adding a write path. It stays available if a workload demands it: the view would be replaced by a table of the same shape.

### EAV write amplification at large fan-out

A single update writes one row per leaf field per locale. A document with 50 leaves across 3 locales generates 150 store-row inserts, most of them unchanged carry-forwards from the previous version. Locale copy-forward copies those rows inside the database on PostgreSQL, in a fixed seven statements however many rows there are, and through the application in up to fourteen statements on MySQL (see [Versioning](#versioning)). The number of round trips is therefore bounded by the number of store tables, and the cost that grows with the document is rows per document.

**No mitigation planned.** Byline writes are editor-driven and bounded by document size; the worst case is one editor saving one document. Write cost is mostly unmeasured: the only figure is the single-locale save timing listed under [what the sweep did not measure](#what-the-sweep-did-not-measure). If a bulk-import path emerges, the right primitive is a streaming bulk-insert helper beneath `document-lifecycle`, not a change to the model.

### `_id` discipline

The `_id` UUIDv7 on blocks and array items is **synthetic metadata**, not a data key. The flattener emits it from the schema; the reconstructor consumes it. Renderers walking reconstructed data must ignore `_id` keys and never round-trip them as field values. `RESERVED_FIELD_NAMES` enforces this, validated at config load.

## Code map

| Concern                                  | Location                                                                                |
|------------------------------------------|-----------------------------------------------------------------------------------------|
| Field-type → store-table mapping         | `packages/core/src/storage/field-store-map.ts`                                          |
| Flatten                                  | `packages/core/src/storage/storage-flatten.ts`                                          |
| Reconstruct                              | `packages/core/src/storage/storage-restore.ts`                                          |
| Per-store column manifest (data)         | `packages/core/src/storage/store-manifest.ts`                                           |
| Per-store column manifest (adapter SQL)  | `packages/db-postgres/src/modules/storage/storage-store-manifest.ts`; `packages/db-mysql/src/modules/storage/storage-store-manifest.ts` |
| Selective field loading                  | `resolveStoreTypes()` in `packages/core/src/storage/storage-utils.ts`; partial UNION ALL in `storage-queries.ts` |
| Document write services                  | `packages/core/src/services/document-lifecycle/` (per-operation modules)                |
| Document read services + `afterRead`     | `packages/core/src/services/document-read.ts`                                           |
| Populate orchestration                   | `packages/core/src/services/populate.ts`                                                |
| `IDocumentQueries` interface             | `packages/core/src/@types/db-types.ts`                                                  |
| Database schemas                         | `packages/db-postgres/src/database/schema/index.ts`; `packages/db-mysql/src/database/schema/index.ts` |
| Fresh-install baselines (frozen SQL)     | `packages/db-postgres/migrations/`; `packages/db-mysql/migrations/`                     |
| Drizzle development migrations           | `packages/db-postgres/src/database/migrations/`; `packages/db-mysql/src/database/migrations/` |
| Existing-installation upgrades           | `packages/db-postgres/sql/`; `packages/db-mysql/sql/`                                   |
| Path-liveness upgrade scripts            | `packages/db-postgres/sql/0006_soft_delete_path_liveness.sql`; `packages/db-mysql/sql/0001_soft_delete_path_liveness.sql` |
| Current-version views                    | `byline_current_documents` and `byline_current_published_documents` in each adapter's schema and squashed baseline |
| Reserved field names                     | `RESERVED_FIELD_NAMES` exported from `@byline/core`                                     |
| Benchmark harness                        | `benchmarks/storage/harness/`                                                           |
| Benchmark sweep results                  | `benchmarks/storage/results/2026-12-07-storage-sweep-summary.md` (PostgreSQL and MySQL, v7.0.0); `2026-12-05-storage-sweep-summary.md`, `2026-12-05-read-path-trace.md` and `2026-12-read-path-review.md` for the sweep, trace and review made before v6.16.0; `2026-07-21-storage-cold-summary.md` for the earlier PostgreSQL-only sweep |
