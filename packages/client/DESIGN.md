# @byline/client — design note

This note records the design decisions behind `@byline/client` and the reasons for them. Read it when you want to understand why the SDK has its current shape before you change it.

It is not an API reference and it does not track implementation status. The original version of this file was a phase-by-phase plan written in April 2026, while the package was being built. Every phase in that plan shipped, and several statements in it were later superseded, so the plan has been removed. The current behaviour is documented in two places:

- [Client SDK](../../docs/05-reading-and-delivery/01-client-sdk.md) — runnable usage, filtering, sorting, population, preview, and the request-authority rules.
- [Client SDK API](../../docs/10-api-reference/04-client-sdk.md) — every public method, option, and result type.

Where this note and the code disagree, the code is correct.

## What the package is

`@byline/client` is an in-process, server-side SDK for reading and writing Byline documents from code other than the admin UI. It sits above the storage adapter (`IDbAdapter`) and the lifecycle services in `@byline/core`. It adds a query DSL, relationship population, field selection, response shaping, and enforcement of the caller's `RequestContext`.

The package's runtime dependencies are `@byline/core` and `@byline/auth`. It never imports a database adapter. You pass an `IDbAdapter` at construction, either directly or through a resolved `ServerConfig`.

## Decisions that still hold

### The client does not generate SQL

The client compiles `where` and `sort` into adapter-neutral descriptors and passes them to `IDocumentQueries.findDocuments()`. Each SQL adapter owns the SQL for those descriptors. This is what lets the PostgreSQL and MySQL adapters share one query DSL.

The compiler (`parseWhere`, `parseSort`, and the strict `parsePredicateFilters`) lives in `packages/core/src/query/parse-where.ts`, not in this package. It moved to core so that relationship population and `beforeRead` predicates, which are also in core, can compile predicates without importing the client. The mapping from a field type to its store table and value column is `packages/core/src/storage/field-store-map.ts`, which has a contract test covering every declared field type.

### One `EXISTS` subquery per field filter

Documents are stored as rows in typed store tables, one row per field value. Joining several store tables into the main query would multiply rows. Each field filter therefore compiles to an independent `EXISTS` subquery keyed by the document version id:

```sql
-- where: { title: { $contains: 'launch' }, views: { $gte: 100 } }
WHERE d.collection_id = $1
  AND EXISTS (SELECT 1 FROM store_text st
              WHERE st.document_version_id = d.id
                AND st.field_name = 'title' AND st.value ILIKE '%launch%')
  AND EXISTS (SELECT 1 FROM store_numeric sn
              WHERE sn.document_version_id = d.id
                AND sn.field_name = 'views' AND sn.value_integer >= 100)
```

The SQL above is a simplified illustration. The adapters add locale and read-mode conditions.

A field sort needs the sort value in the outer query, so it compiles to a `LEFT JOIN LATERAL` against the field's store table. A sort is a `SortSpec` object such as `{ publishedOn: 'desc' }`, and only its first key is used.

### `status` selects a source view and `where.status` filters a column

The `status` read option chooses which version of each document a read resolves to. It is not an exact-status filter.

- `'published'` is the default. Each document resolves to its latest published version, through the `current_published_documents` view. A newer draft over a published version does not hide the published content. A document with no published version is not returned.
- `'any'` resolves to the latest version regardless of status, through `current_documents`. It requires an authenticated actor.

`where.status` is a literal filter on the selected version's status column. The two combine: `find({ status: 'any', where: { status: 'draft' } })` returns the documents whose latest version is a draft.

Population and relation filters inherit the read's mode at every hop, so a published read cannot reach a draft through a relation.

### Relation filters use nested objects, not dot paths

A filter on a relation field is written as a nested `where` against the target collection:

```ts
await client.collection('news').find({
  where: {
    title: { $contains: 'launch' },
    category: { parent: { path: 'editorial' } }, // two hops
  },
})
```

The value under a relation field is interpreted by its shape:

| Value under a relation field | Meaning |
|---|---|
| A bare string, number, or `null` | Equality on the relation's own `target_document_id`. |
| An operator object such as `{ $in: [...] }` | That operator on `target_document_id`. |
| A plain object with field keys | A nested `where` against the target collection. |
| `{ $some }`, `{ $every }`, `{ $none }` | A quantifier over the relation's targets. |

Dot notation such as `'category.path'` was rejected for three reasons. Nested objects compose with TypeScript types. Dot paths would collide with the dot-separated field paths Byline already uses in storage. Nested objects also left room for the `hasMany` quantifiers, which were added later without a second syntax.

Inside a nested clause, `status` and `path` always address the target document's metadata, never a field of the same name. A text `query` inside a nested caller clause is dropped with a debug log entry, because text search has no defined meaning across a relation hop.

### Writes replace the whole document

`create` and `update` accept whole-document data and delegate to the `document-lifecycle` services. The SDK does not accept patches. The patch families (`field.*`, `array.*`, `block.*`) express admin form intent, and the admin UI's host server functions apply them without going through the SDK.

Writes to an existing document require an `expectedRevision` from an editable read. The lifecycle service rechecks it under lock and rejects a stale write.

### Responses are camelCase

The SDK is the boundary that application code sees, so `shapeDocument()` in `src/response.ts` maps storage column names to camelCase (`document_id` becomes `id`, `document_version_id` becomes `versionId`) and places the collection's field data under `fields`.

### Collections are addressed by path

Callers pass a collection `path` such as `'news'`, not a database id. The client resolves the path to the collection's row id and schema version on first use and caches the result for the lifetime of the client instance.

### Population batches by depth level

Population runs after the primary query, so the primary query's shape does not change. It collects every relation target at one depth, groups the ids by target collection, and fetches each group in one batched query. The cost is one round of queries per depth level, not one query per relation field or per document. A visited set stops a cycle such as A→B→A from recursing.

The orchestration is `packages/core/src/services/populate.ts`. It is in core, not in this package, so that hooks and the richtext target reader can share it. [Relationships](../../docs/04-collections/03-relationships.md) documents the populate DSL and the relation envelope.

### A read shares one `ReadContext`

Every top-level read creates a request-scoped `ReadContext` that carries the visited set, the depth clamp, and the record of which documents `afterRead` has already processed. A hook that reads through the client must pass its `readContext` back as `_readContext`. Creating a new context inside a hook would bypass the recursion guard. Application code outside a hook never sets `_readContext`.

### The singleton handle is separate and narrow

`client.singleton(path)` is a separate handle, not a mode of `CollectionHandle`. It exposes a read, a save, workflow and schedule operations, paginated history, historical-version reads, restore, and locale copy. It has no list, create, delete, search, order, tree, reindex, path, or caller-supplied document id.

The mapping from a singleton slot to its backing document is internal. Every operation authorizes against the singleton definition before it resolves that mapping, so an actor without the required ability receives the same error whether or not the slot has been saved. After that check, reads use the collection document reader, which keeps `beforeRead`, `afterRead`, population, locale handling, and response shaping identical. Historical reads also bind the version query to the mapped document id, so a version id from another document cannot reach hooks or shaping.

`BylineClient<TCollections, TSingletons>` keeps the collection registry as its first generic and defaults both registries through the `Register` interface. An application with generated types gets exact path inference. A program without the augmentation falls back to loose string paths.

## Statements in the original plan that no longer apply

The April 2026 plan described the following as deferred, pending, or located in this package. Each has changed.

| Original statement | Current state |
|---|---|
| Access control is deferred. | Shipped. Every read and write resolves the client's `requestContext` and runs `assertActorCanPerform`. Collection `beforeRead` predicates scope rows on every read path. A client without a `requestContext` rejects every call with `ERR_UNAUTHENTICATED`. |
| `$and` and `$or` are deferred. | Shipped. Both combinators are part of `QueryPredicate` and work at the top level and inside nested clauses. |
| The `hasMany` quantifiers are out of scope. | Shipped. `$some`, `$every`, and `$none` are supported on relation fields. |
| `parse-where.ts` and populate live in `packages/client/src/query/`. | Both live in `@byline/core`, as described above. This package has no `src/query/` directory. |
| The MySQL adapter is hypothetical. | `@byline/db-mysql` ships and implements the same query contract. |
| Write methods take no precondition and return `{ id, versionId }`. | Writes to an existing document require `expectedRevision`. `create` and `update` return `{ documentId, documentVersionId, revision }`. |
| `count()` is an ordinary count. | `count()` and `countByStatus()` are editorial counts of current versions. They authorize in `'any'` mode, reject anonymous callers, and apply `beforeRead`. |

## Known limits

- **`count()` filters by status only.** It uses the adapter's grouped status count, not `findDocuments()`, so it cannot take a field filter. Use `find().meta.total` for a filtered count of the selected source view.
- **Pagination is page-based.** `find()` takes `page` and `pageSize`. Cursor pagination is not implemented.
- **Sorting uses one key.** `parseSort` reads the first key of the `SortSpec` and ignores the rest. A key that is not a top-level field or a supported document-level column falls back to creation time, newest first.
