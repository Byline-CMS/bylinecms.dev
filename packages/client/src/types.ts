/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { RequestContext } from '@byline/auth'
import type {
  BylineLogger,
  CollectionDefinition,
  DocumentPublishSchedule,
  IDbAdapter,
  IStorageProvider,
  LocaleVisibility,
  MissingLocalePolicy,
  PopulateSpec,
  PredicateValue,
  QueryPredicate,
  QueryValidationMode,
  ReadContext,
  ReadMode,
  RichTextPopulateFn,
  RichTextToTextFn,
  SearchFacetBucket,
  SearchHit,
  SearchMatching,
  SearchProvider,
  SearchRangeFacetBucket,
  SearchRangeFacetRequest,
  ServerConfig,
  SingletonSavePrecondition,
  SlugifierFn,
  SortSpec,
  UnavailableBlock,
} from '@byline/core'

// Re-exported for callers who reach the predicate language through the
// client surface. The canonical definitions live in `@byline/core` so
// hooks (`CollectionHooks.beforeRead`) and the client share one type.
export type {
  FilterOperators,
  PredicateValue,
  QueryPredicate,
  SearchFacetBucket,
  SearchHit,
  SearchProvider,
  SearchRangeFacetBucket,
  SearchRangeFacetRequest,
  SearchResults,
  SortDirection,
  SortSpec,
} from '@byline/core'

// ---------------------------------------------------------------------------
// Client construction
// ---------------------------------------------------------------------------

export interface BylineClientConfig {
  /**
   * Convenience shorthand: pass an already-resolved `ServerConfig` (typically
   * from `getServerConfig()`) to seed `db`, `collections`, `storage`,
   * `slugifier`, and `defaultLocale` in one go. Each disaggregated prop
   * below is still accepted and overrides the corresponding value pulled
   * from `config`, so tests and migrations can substitute pieces:
   *
   * ```ts
   * createBylineClient({
   *   config: getServerConfig(),
   *   requestContext: () => createRequestContext({ readMode: 'published' }),
   * })
   * ```
   *
   * The SDK does *not* call `getServerConfig()` itself — the caller does —
   * so seeds, scripts, and tests that want to construct a client without a
   * registered server config can keep passing the disaggregated props.
   */
  config?: ServerConfig
  /** The database adapter (e.g. from @byline/db-postgres). Required when `config` is omitted. */
  db?: IDbAdapter
  /** All registered collection definitions. Required when `config` is omitted. */
  collections?: readonly CollectionDefinition[]
  /** Optional storage provider — needed for delete file cleanup. */
  storage?: IStorageProvider
  /**
   * Optional search provider (`ServerConfig.search`). When present,
   * `collection(path).search(...)` delegates ranked queries to it. When
   * omitted (and not provided via the `config` shorthand's `search`), calling
   * `search()` throws a clear error pointing at provider registration.
   */
  search?: SearchProvider
  /**
   * Optional richtext plain-text extractor (`ServerConfig.fields.richText.toText`).
   * Used by the search-indexing methods (`indexDocument` / `reindex`) to feed
   * a collection's searchable `body` from rich-text fields. When omitted, those
   * fields are skipped.
   */
  richTextToText?: RichTextToTextFn
  /**
   * The installation's content locales (`ServerConfig.i18n.content.locales`).
   * The search-indexing methods iterate them to index one row per
   * `(document, locale)`. Falls back to `[defaultLocale]` when not provided.
   */
  contentLocales?: string[]
  /**
   * Optional logger. Used by the write path to emit structured events
   * from `document-lifecycle`. When omitted, the client falls back to
   * `getLogger()` if `initBylineCore()` has registered one, else uses a
   * silent no-op logger so scripts and tests run without setup.
   */
  logger?: BylineLogger
  /**
   * Default content locale. Forwarded to `DocumentLifecycleContext`,
   * used to anchor `path` derivation, and applied as the implicit
   * default for `locale` on every read method (`find`, `findOne`,
   * `findById`, `findByPath`). Resolved in priority order:
   *   1. explicit `defaultLocale` on the client config
   *   2. `config.i18n.content.defaultLocale` when a `ServerConfig` is
   *      passed via `config`
   *   3. `'en'` as a last-resort fallback for tests / migration scripts
   *      that never configure i18n.
   */
  defaultLocale?: string
  /**
   * Optional installation slugifier, forwarded to the lifecycle. When
   * omitted, the lifecycle uses the default `slugify` from `@byline/core`.
   */
  slugifier?: SlugifierFn
  /**
   * How reads validate a caller's `where` and `sort`. `'strict'` throws
   * `ERR_VALIDATION` for a `where` key that names no field, an unsupported
   * `sort` key, more than one sort key, and the other inputs the parser
   * would otherwise drop. Overrides `config.queryValidation`. Defaults to
   * `'permissive'`.
   */
  queryValidation?: QueryValidationMode
  /**
   * Optional richtext server-side populate function. Threaded into
   * `populateDocuments` so populated targets get their rich-text leaves
   * refreshed before `afterRead` fires; also called for source documents
   * after relation populate completes. When omitted (and not provided via
   * the `config` shorthand's `fields.richText.populate`), rich-text
   * populate is skipped — the read returns whatever was embedded at
   * write time.
   */
  richTextPopulate?: RichTextPopulateFn
  /**
   * Request-scoped auth context. Required in practice — every read and
   * write call from this client resolves a context and enforces
   * `collections.<path>.<verb>` at the service boundary.
   *
   * Accepts either:
   *   - a static `RequestContext` — convenient for long-lived processes
   *     that authenticate once (seeds, migrations, CLI tooling); or
   *   - a factory `() => RequestContext | Promise<RequestContext>` —
   *     invoked per operation so each one picks up the current
   *     authenticated request (the pattern the admin webapp uses to
   *     thread middleware-derived actors).
   *
   * **Factory contract — request-stable resolution.** Within one logical
   * request the factory must return the same context instance (same
   * `requestId`) on every call. Reads that share a `ReadContext` bind an
   * immutable request authority whose token includes `requestId`, so a
   * factory that mints a fresh context per call makes the second such
   * read throw `ERR_VALIDATION` ('ReadContext cannot be reused across
   * request authorities'). Host adapters should memoize resolution per
   * request — see `oncePerRequest` in `@byline/host-tanstack-start`.
   *
   * When omitted, calls fail closed with `ERR_UNAUTHENTICATED`. Scripts
   * and tests pass `createSuperAdminContext()` from `@byline/auth`.
   */
  requestContext?: RequestContext | (() => RequestContext | Promise<RequestContext>)
}

// ---------------------------------------------------------------------------
// Query options
// ---------------------------------------------------------------------------

/**
 * Common populate options shared by every read method. `populate` names
 * the relations (or passes `true` for all) to replace with their target
 * documents; `depth` caps the traversal (default 1 when populate is set,
 * 0 otherwise). Clamped to the request's internal `ReadContext.maxDepth`.
 */
interface ReadContextControls {
  /**
   * Escape hatch for read-side hook re-entry. Carries the visited set,
   * depth clamp, and `afterRead` recursion/object state across nested reads so the
   * A→B→A recursion guard stays intact.
   *
   * Threading rules:
   *
   *   - **Public callers**: leave undefined. A fresh context is created
   *     per top-level read.
   *   - **Inside `afterRead` / lifecycle hooks**: if the hook calls back
   *     into the client, pass `readContext` through as `_readContext`
   *     verbatim. Do not fabricate a new one — doing so bypasses the
   *     "once per document per logical request" guard and risks
   *     unbounded hook re-firing.
   *   - **Don't reuse across top-level calls**: a context from a
   *     previous `find()` still carries that request's visited set, so
   *     reusing it will silently suppress `afterRead` on documents
   *     already seen. Contexts are per-request, not per-client.
   *
   * @internal
   */
  _readContext?: ReadContext
}

interface PopulateControls extends ReadContextControls {
  populate?: PopulateSpec
  depth?: number
}

/**
 * Read-mode selector shared by every read method.
 *
 *   - `'published'` (client default) — return the latest *published*
 *     version of each document, falling back past newer drafts so public
 *     readers keep seeing previously-published content while editors
 *     work on an unpublished draft. A document with no published
 *     version is invisible in this mode. Populated relation targets
 *     follow the same rule.
 *   - `'any'` — return the latest version regardless of status.
 *     Admin UIs (which surface in-progress drafts) should pass this
 *     explicitly.
 *
 * Distinct from `where.status`, which is an *exact-match filter* on the
 * selected version's status column ("show me all drafts"). `status` is
 * the *source view* selector.
 *
 * `localeVisibility` chooses which of the selected version's languages may be
 * delivered. `'public'` honours the editor's advertised-locale checkboxes (an
 * unchecked translation behaves like a missing one); `'editorial'` ignores them
 * so an authorized reviewer can see a withheld translation. It defaults from
 * `status`: omitted or `'published'` → `'public'`, `'any'` → `'editorial'`.
 * `'editorial'` requires an authenticated actor, and a `'public'` read cannot
 * request `locale: 'all'`. See `LocaleVisibility` in `@byline/core`.
 */
interface StatusControls {
  status?: ReadMode
  localeVisibility?: LocaleVisibility
}

/**
 * Options for `CollectionHandle.search(...)` — a ranked full-text query
 * scoped to this collection, delegated to the registered `SearchProvider`.
 * `collectionPath` is implied by the handle, so callers supply only the
 * query and optional scoping. `status` defaults to `'published'` (public
 * readers); pass `'any'` for admin contexts.
 *
 * When the collection configures a `beforeRead` hook, hits are re-resolved
 * through the row-scoping pipeline before being returned; `_bypassBeforeRead`
 * is the same system-operation escape hatch the read methods take.
 */
export interface CollectionSearchOptions extends BeforeReadControls {
  /** Free-text query string. */
  query: string
  /** Restrict full-text matching to named fields from the collection's `search.body`. */
  fieldScope?: string[]
  /** Provider-neutral term and phrase matching semantics. */
  matching?: SearchMatching
  /** Restrict to a single content locale (defaults to the client default). */
  locale?: string
  /** Read mode — `'published'` (default) or `'any'`. */
  status?: ReadMode
  /** Structured filters AND-merged with the text query (driver-dependent). */
  where?: QueryPredicate
  /** Field names to compute facet buckets for (driver-capability gated). */
  facets?: string[]
  /** Integer range aggregates; requires provider support and declared search filters. */
  rangeFacets?: SearchRangeFacetRequest[]
  /** Max hits to return. */
  limit?: number
  /** Offset for pagination. */
  offset?: number
  /**
   * Attach a shaped `ClientDocument` to each hit (`hit.document`), batch-read
   * through the normal read path — the two-tier results model's rich tier.
   * Projection is the collection's `admin.itemView` columns when that config
   * is registered in the runtime, otherwise the full field set. Hits whose
   * document no longer resolves (stale index entry, or dropped by `beforeRead`
   * row scoping) are removed.
   */
  hydrate?: boolean
}

/**
 * Options for `client.search(...)` — the cross-collection (zone) entry
 * point. Every collection indexed into `zone` participates; hits come back
 * heterogeneous, ranked together, each carrying its `collectionPath`.
 * Collections the actor cannot `read` are excluded from the results (the
 * call only throws when the actor can read none of the zone's members).
 */
export interface ZoneSearchOptions extends BeforeReadControls {
  /** Free-text query string. */
  query: string
  /** Restrict full-text matching to body-field names shared by participating collections. */
  fieldScope?: string[]
  /** Provider-neutral term and phrase matching semantics. */
  matching?: SearchMatching
  /** The zone (named cross-collection scope) to search. */
  zone: string
  /** Restrict to a single content locale (defaults to the client default). */
  locale?: string
  /** Read mode — `'published'` (default) or `'any'`. */
  status?: ReadMode
  /** Structured filters AND-merged with the text query (driver-dependent). */
  where?: QueryPredicate
  /** Field names to compute facet buckets for (driver-capability gated). */
  facets?: string[]
  /** Integer range aggregates over filter fields shared by every zone member. */
  rangeFacets?: SearchRangeFacetRequest[]
  /** Max hits to return. */
  limit?: number
  /** Offset for pagination. */
  offset?: number
  /** Attach a shaped `ClientDocument` per hit — see `CollectionSearchOptions.hydrate`. */
  hydrate?: boolean
}

/** A search hit, optionally carrying its hydrated document (`hydrate: true`). */
export interface HydratedSearchHit extends SearchHit {
  document?: ClientDocument<Record<string, any>>
}

/**
 * The client-side search result envelope — `SearchResults` with the hits
 * widened to carry an optional hydrated document. When authorization removes
 * collections or applies row predicates, `total` is conservatively reduced to
 * the authorized hits in this page and facets are omitted.
 */
export interface ClientSearchResults {
  hits: HydratedSearchHit[]
  total: number
  facets?: Record<string, SearchFacetBucket[]>
  rangeFacets?: Record<string, SearchRangeFacetBucket[]>
}

/** Outcome of a collection `reindex()` — counts for reporting. */
export interface ReindexResult {
  /** Collection that was reindexed. */
  collectionPath: string
  /** Number of published documents walked. */
  documents: number
  /**
   * Currently mirrors `documents` — the provider upserts are the source of
   * truth for how many `(document, locale)` rows were written.
   */
  indexed: number
}

/**
 * What a read does when the requested content locale is missing. Shared by
 * every read method. `@byline/client` defaults this to `'fallback'`.
 *
 *   - `'fallback'` (client default) — always return content. A document
 *     requested in a locale it has not been translated into falls back through
 *     the locale chain to the default content locale: a detail read still
 *     returns the document (rendered in the default locale); a list read still
 *     includes it.
 *   - `'empty'` — restore the requested locale exactly, leaving untranslated
 *     localized fields empty (the raw per-locale view; what the admin editor
 *     uses). The document is still returned.
 *   - `'omit'` — only surface documents available in the requested locale. A
 *     detail read returns `null` (so callers can 404); a list read excludes
 *     untranslated documents (filtered at the SQL layer, so the page count and
 *     `total` stay correct). A document with no localized content is available
 *     in every locale.
 *
 * Availability is the version-grain ledger described in
 * `docs/08-internationalization/index.md`. Relationship population always behaves
 * as `'fallback'` so a populated tree never has holes.
 */
interface MissingLocaleControls {
  onMissingLocale?: MissingLocalePolicy
}

/**
 * Read-side access-control escape hatch shared by every read method.
 *
 *   - `_bypassBeforeRead?: true` — skip the `CollectionHooks.beforeRead`
 *     hook for this read. Reserved for admin tooling, migrations, and
 *     seed scripts that need unscoped access; never use from application
 *     code, since it deliberately disables the predicate that enforces
 *     row-level read access (multi-tenant scoping, owner-only-drafts,
 *     soft-delete hide, etc).
 *
 * @internal
 */
interface BeforeReadControls {
  _bypassBeforeRead?: true
}

export interface FindOptions<F = Record<string, any>>
  extends PopulateControls,
    StatusControls,
    MissingLocaleControls,
    BeforeReadControls {
  /** Filter documents. Keys are field names or reserved names (status, path). */
  where?: WhereClause
  /** Return only these fields. Omit for all fields. */
  select?: (keyof F & string)[] | string[]
  /** Sort specification. Keys are field names or document-level columns. */
  sort?: SortSpec
  /** Locale for field value resolution. Defaults to the client's `defaultLocale`. */
  locale?: string
  /** Page number (1-based). Defaults to 1. */
  page?: number
  /** Documents per page. Defaults to 20. */
  pageSize?: number
}

export interface FindOneOptions<F = Record<string, any>>
  extends PopulateControls,
    StatusControls,
    MissingLocaleControls,
    BeforeReadControls {
  where?: WhereClause
  select?: (keyof F & string)[] | string[]
  locale?: string
}

export interface FindByIdOptions<F = Record<string, any>>
  extends PopulateControls,
    StatusControls,
    MissingLocaleControls,
    BeforeReadControls {
  select?: (keyof F & string)[] | string[]
  locale?: string
  /**
   * "Best-effort" reconstruction. When `true`, schema-mismatch warnings
   * (e.g. a field's type was changed and old rows can't be rebuilt against
   * the new shape) are surfaced on the returned `ClientDocument` as
   * `_restoreWarnings` instead of being thrown. Intended for the admin
   * edit path only — public reads should leave this `false` so partial
   * data never reaches end users.
   */
  lenient?: boolean
}

/** Read controls for `SingletonHandle.get()`. */
export type GetSingletonOptions<F = Record<string, any>> = FindByIdOptions<F>

export interface FindByPathOptions<F = Record<string, any>>
  extends PopulateControls,
    StatusControls,
    MissingLocaleControls,
    BeforeReadControls {
  select?: (keyof F & string)[] | string[]
  locale?: string
}

/**
 * Options for `CollectionHandle.history(documentId, options)`. The history
 * endpoint is paginated and has one order: creation time, then version id.
 * `desc` chooses the direction and defaults to newest first.
 * `_bypassBeforeRead` skips per-version row scoping for admin tooling.
 */
export interface HistoryOptions extends BeforeReadControls {
  locale?: string
  page?: number
  pageSize?: number
  /**
   * @deprecated Accepted and not used. History is always ordered by creation
   * time, and the result metadata reports `created_at`.
   */
  order?: string
  desc?: boolean
  /** @internal — see `_readContext` on read options. */
  _readContext?: ReadContext
}

/**
 * Options for `CollectionHandle.auditLog(documentId, options)`. The
 * document-grain audit log (docs/07-auth-and-security/02-auditability.md — Workstream 3) records the
 * non-versioned changes the immutable version stream does not capture an
 * actor for: system-field writes (path, available-locales), in-place status
 * transitions, and the deletion event. Entries are newest-first and paged;
 * `_bypassBeforeRead` skips the `findById` access gate for admin tooling.
 */
export interface AuditLogOptions extends BeforeReadControls {
  page?: number
  pageSize?: number
  /** Locale used by the access-gate `findById`. Defaults to the client's `defaultLocale`. */
  locale?: string
  /** @internal — see `_readContext` on read options. */
  _readContext?: ReadContext
}

/**
 * Options for `CollectionHandle.findByVersion(versionId, options)`. Historical
 * reads are collection-bound and apply the same `beforeRead` predicate as
 * current reads.
 */
export interface FindByVersionOptions<F = Record<string, any>>
  extends BeforeReadControls,
    ReadContextControls {
  select?: (keyof F & string)[] | string[]
  locale?: string
}

// ---------------------------------------------------------------------------
// Write options
// ---------------------------------------------------------------------------

export interface CreateOptions {
  /** Locale for field value resolution. Defaults to the client's `defaultLocale`. */
  locale?: string
  /**
   * Initial workflow status. When omitted, `document-lifecycle` derives
   * the collection's default (usually `'draft'`).
   */
  status?: string
  /**
   * Explicit `path` override (written into `byline_document_paths` keyed
   * by `(document_id, defaultContentLocale)`). When omitted the lifecycle
   * derives a path from `definition.useAsPath` (or falls back to a UUID).
   */
  path?: string
  /**
   * The editorial advertised-locale set, stored document-grain in
   * `byline_document_available_locales`. When omitted, a new document starts
   * with an empty set; an explicit array (empty included) is stored verbatim.
   * Surfaced on reads as `availableLocales`. See `docs/08-internationalization/index.md`.
   */
  availableLocales?: string[]
}

export interface UpdateOptions {
  /** Revision from the editable document observed before preparing this update. */
  expectedRevision: number
  /** Locale for field value resolution. Defaults to the client's `defaultLocale`. */
  locale?: string
  /**
   * Explicit path override. When omitted, the previous version's path
   * carries forward unchanged (sticky).
   */
  path?: string
  /**
   * The editorial advertised-locale set. When omitted, the existing set
   * carries forward unchanged (sticky — document-grain, like `path`); an
   * explicit array (empty included) replaces it wholesale. Surfaced on reads
   * as `availableLocales`. See `docs/08-internationalization/index.md`.
   */
  availableLocales?: string[]
}

/** Write controls for `SingletonHandle.update()`. */
export type UpdateSingletonOptions = SingletonSavePrecondition & {
  /** Locale for field value resolution. Defaults to the client's defaultLocale. */
  locale?: string
}

/** Optimistic, absolute-time input for `CollectionHandle.schedulePublish()`. */
export interface SchedulePublishOptions {
  expectedRevision: number
  /** ISO instant carrying an explicit UTC offset or `Z`. */
  publishAt: string
  /** The current version the editor reviewed and intends to publish. */
  expectedVersionId: string
}

/** Reviewed current version used to re-arm a suspended publication. */
export interface ConfirmScheduledPublishOptions {
  expectedRevision: number
  expectedVersionId: string
}

/**
 * Editorial schedule state exposed by the client API. The execution token and
 * its lease expiry are deliberately absent: they are internal fencing
 * credentials owned by the sweep, not document metadata.
 */
export type DocumentPublishScheduleInfo = Omit<
  DocumentPublishSchedule,
  'executionToken' | 'executionExpiresAt'
>

// ---------------------------------------------------------------------------
// Document-tree options (the `tree: true` primitive — docs/04-collections/04-document-trees.md)
// ---------------------------------------------------------------------------

/**
 * Options for `CollectionHandle.placeTreeNode(documentId, options)`. Places or
 * moves a node within the collection's single-parent ordered tree — one upsert
 * covering place / reorder / re-parent.
 *
 * Neighbour semantics match `reorderCollectionDocument`: `beforeDocumentId` is
 * the sibling the node should land immediately **after** (its left neighbour);
 * `afterDocumentId` is the sibling it should land immediately **before** (its
 * right neighbour). Both are resolved within the *target* parent group; either
 * may be null/omitted (append as last child, or prepend before a given sibling).
 */
export interface PlaceTreeNodeOptions {
  expectedRevision: number
  /** The new parent; `null` makes the node a root. */
  parentDocumentId: string | null
  /** Left neighbour — the node lands immediately after it. */
  beforeDocumentId?: string | null
  /** Right neighbour — the node lands immediately before it. */
  afterDocumentId?: string | null
  /** Re-run `afterTreeChange` when this exact placement is already current. */
  reconcile?: boolean
}

/** Options for an idempotent tree removal or post-commit hook retry. */
export interface RemoveFromTreeOptions {
  expectedRevision: number
  /** Re-run `afterTreeChange` when the document is already unplaced. */
  reconcile?: boolean
}

/**
 * Options for `CollectionHandle.getSubtree(options)`. Reads a node's subtree as
 * a nested {@link TreeNode} forest. `rootDocumentId: null` (the default) reads
 * the whole tree from the collection's roots; a value reads the subtree rooted
 * at (and including) that node. `depth` bounds the descent (0-based; the root is
 * depth 0). `status` follows the usual published/any selector — in `'published'`
 * mode an unpublished node hides its entire subtree (the spine breaks).
 * `beforeRead`-hidden nodes use the same edge semantics. `_bypassBeforeRead`
 * is reserved for internal tooling.
 */
export interface GetSubtreeOptions<F = Record<string, any>>
  extends StatusControls,
    BeforeReadControls,
    ReadContextControls {
  rootDocumentId?: string | null
  depth?: number
  /** Locale for field value resolution. Defaults to the client's `defaultLocale`. */
  locale?: string
  /** Return only these fields on each node. Omit for all fields. */
  select?: (keyof F & string)[] | string[]
}

/**
 * Options for `CollectionHandle.getAncestors(documentId, options)`. Walks the
 * node's ancestor chain upward, returning the ancestors **root-first** (the
 * breadcrumb trail, excluding the node itself). In `'published'` mode only
 * ancestors with a published version are returned. The walk also stops at the
 * first ancestor excluded by `beforeRead`.
 */
export interface GetAncestorsOptions<F = Record<string, any>>
  extends StatusControls,
    BeforeReadControls,
    ReadContextControls {
  /** Locale for field value resolution. Defaults to the client's `defaultLocale`. */
  locale?: string
  /** Return only these fields on each ancestor. Omit for all fields. */
  select?: (keyof F & string)[] | string[]
}

/**
 * Options for `CollectionHandle.getTreeParent(documentId, options)`. A hidden
 * queried node is indistinguishable from an unplaced node. When only the parent
 * is hidden, placement remains true but its id is redacted to `null`.
 */
export interface GetTreeParentOptions
  extends StatusControls,
    BeforeReadControls,
    ReadContextControls {
  /** Locale used to evaluate localized `beforeRead` field predicates. */
  locale?: string
}

export interface TreeParentResult {
  placed: boolean
  parentDocumentId: string | null
  /** Distinguishes a true root/unplaced node from a hidden parent id. */
  parentVisibility: 'none' | 'visible' | 'redacted'
}

/**
 * A node in a hydrated document tree. `document` is the fully-shaped
 * `ClientDocument`; `depth` is 0-based from the subtree root; `children` are the
 * node's ordered children (per-parent `order_key` order).
 */
export interface TreeNode<F = Record<string, any>> {
  document: ClientDocument<F>
  depth: number
  children: TreeNode<F>[]
}

// ---------------------------------------------------------------------------
// Where clause
// ---------------------------------------------------------------------------

/**
 * A where clause maps field names (or reserved document-level names like
 * `status` and `path`) to either a bare value (equality), an operator
 * object, or — for relation fields — a nested where clause against the
 * target collection. Reserved keys:
 *   - `status` — exact match on document version status column
 *   - `query`  — text search across the collection's configured search fields
 *   - `path`   — document version path column (supports operators)
 *
 * All other keys are resolved against the collection's field definitions
 * and compiled into EXISTS subqueries over the EAV store tables. When a
 * relation field's value is a plain object with no `$`-prefixed keys it
 * is treated as a nested where against the target collection — the
 * adapter emits a nested EXISTS through `store_relation`, recursing into
 * the target's own EAV stores:
 *
 * ```ts
 * where: {
 *   category: { path: 'news' },       // → docs whose category's path is 'news'
 *   title: { $contains: 'launch' },    // ordinary field filter
 * }
 * ```
 *
 * `WhereClause` is a backwards-compatible alias for the canonical
 * `QueryPredicate` from `@byline/core`. The client-facing `where` clause
 * and a `CollectionHooks.beforeRead` return value share one structure, so
 * combinators (`$and`, `$or`) are usable on both surfaces.
 */
export type WhereClause = QueryPredicate

/** Backwards-compatible alias for `PredicateValue` from `@byline/core`. */
export type WhereValue = PredicateValue

// ---------------------------------------------------------------------------
// Sort
// ---------------------------------------------------------------------------
// `SortSpec` and `SortDirection` are re-exported from `@byline/core` at the
// top of this file. The canonical definitions moved to core alongside
// `parseSort` / `parseWhere` so populate (which lives in core) can compile
// hook predicates without a layer-crossing import.

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

/**
 * Shape of a document returned by the client API.
 *
 * The generic parameter `F` types the `fields` object. Callers that know
 * their collection's shape can narrow it:
 *
 * ```ts
 * interface Post { title: string; body: string }
 * const post = await client.collection('posts').findById<Post>(id)
 * post?.fields.title // typed as string
 * ```
 *
 * Defaults to `Record<string, any>` when no shape is provided.
 */
export interface ClientDocument<F = Record<string, any>> {
  /** Logical document ID. */
  id: string
  /** The specific version ID for this document. */
  versionId: string
  /** URL-friendly slug/path for this document. */
  path: string
  /** Workflow status (e.g. 'draft', 'published'). */
  status: string
  /**
   * The document's content **source locale** — the locale it was authored in,
   * and its per-document anchor (fallback floor, path locale, completeness
   * yardstick). Stable, document-grain. Surfaced so consumers / the admin can
   * indicate a document whose primary language differs from the system default.
   * Present on `find` / `findById` / `findByPath`. See
   * `docs/08-internationalization/index.md`.
   */
  sourceLocale?: string
  /**
   * The content locale this read selected for this document's fields, decided
   * from the whole selected version before any field projection.
   *
   *   - `'fallback'`: the first eligible locale in the chain, which may be the
   *     source rather than the requested locale.
   *   - `'omit'`, or an eligible exact read: the requested locale.
   *   - `null`: a public exact read that withheld an unavailable translation,
   *     a multi-locale (`locale: 'all'`) read, or a locale-agnostic version.
   *
   * It describes which locale was selected, not whether every field is
   * linguistically in that language, and not whether the translation is
   * publicly released. Each populated target and tree node carries its own.
   */
  resolvedLocale?: string | null
  /** When this version was created. */
  createdAt: Date
  /** When this version was last updated. */
  updatedAt: Date
  /**
   * The acting user's id that created **this version** (storage column
   * `byline_document_versions.created_by`). Because versions are immutable,
   * the creator of the current version is also "who last updated the
   * document". Absent on rows written before audit wiring or by
   * internal tooling without a request context. Raw id only — display-name
   * resolution is an admin-realm concern (see docs/07-auth-and-security/02-auditability.md — Workstream 1).
   */
  createdBy?: string
  /**
   * The lifecycle action that produced this version (storage column
   * `event_type`): `create` / `update` / `restore` / `copy_to_locale` /
   * `delete_locale`. Surfaced for audit rendering in history views.
   */
  eventType?: string
  /** Reconstructed field data. */
  fields: F
  /**
   * Schema-mismatch warnings produced by a "best-effort" reconstruction
   * (`findById` with `lenient: true`). Present only when the document was
   * loaded leniently and at least one orphan row was skipped — for example,
   * after a `CollectionDefinition` change retired or replaced a field and
   * older rows can no longer be rebuilt against the new shape. Absent on
   * normal reads.
   */
  _restoreWarnings?: string[]
  /** Blocks omitted under the current schema. Present on strict and lenient reads.
   * Saving content drops these blocks from the new version; earlier versions retain them.
   */
  _unavailableBlocks?: UnavailableBlock[]
  /**
   * The editorial *advertised* locale set — the content locales the editor
   * has deliberately elected to promote for this document. Document-grain and
   * stored (in `byline_document_available_locales`), sticky across versions —
   * not derived. The deliberate counterpart to the structural
   * `_availableVersionLocales` fact below; the public advertised set is their
   * intersection (`availableLocales ∩ _availableVersionLocales`), which the
   * host composes for hreflang / sitemap / "Also available in…" menus.
   * Present on `find` / `findById` / `findByPath`. See `docs/08-internationalization/index.md`.
   */
  availableLocales?: string[]
  /**
   * Content locales this document's resolved version is *structurally*
   * available in — path-coverage against the default content locale, from the
   * version-grain `byline_document_version_locales` ledger. Computed, read-only.
   * Present on `find` / `findById` / `findByPath` (absent on version/history
   * reads); the published-available set on a normal (published) read. The
   * structural fact reconciled against the editorial `availableLocales` above.
   * See `docs/08-internationalization/index.md`.
   */
  _availableVersionLocales?: string[]
  /**
   * `true` when the document has no localized content — it renders identically
   * in every locale and `_availableVersionLocales` is empty. A per-document
   * language affordance should render nothing in this case.
   */
  _localeAgnostic?: boolean
}

/** A singleton read envelope. Singleton documents have no public URL path. */
export type SingletonDocument<F = Record<string, any>> = Omit<ClientDocument<F>, 'path'>

export interface FindResult<F = Record<string, any>> {
  docs: ClientDocument<F>[]
  meta: {
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}

// ---------------------------------------------------------------------------
// Populate type helpers
// ---------------------------------------------------------------------------

/**
 * The shape a populated relation leaf takes when `populate` (or `populate: '*'`)
 * is in scope for that field. Wraps the populated target as a `ClientDocument<T>`
 * on `.document`. Optional because the slot may also resolve to an
 * unresolved (`_resolved: false`) or cycle (`_cycle: true`) marker, in which
 * cases `document` is absent.
 */
export interface PopulatedRelation<T> {
  document?: ClientDocument<T>
}

/**
 * Re-type one key of a generated fields type as a populated relation.
 * Use to overlay populate's per-call enrichment on top of the unpopulated
 * shape emitted for the configured collection.
 *
 * Homomorphic mapped form preserves the optionality of the underlying key —
 * an optional relation field stays optional after populate is layered on.
 *
 * ```ts
 * import type { MediaFields, NewsCategoriesFields, NewsFields } from './byline/generated/collection-types.js'
 *
 * type NewsPopulated = WithPopulated<
 *   WithPopulated<NewsFields, 'category', NewsCategoriesFields>,
 *   'featureImage', MediaFields
 * >
 * client.collection('news').find<NewsPopulated>({ populate: { category: '*', featureImage: '*' } })
 * ```
 */
export type WithPopulated<F, K extends keyof F, Target> = {
  [P in keyof F]: P extends K ? PopulatedRelation<Target> : F[P]
}

/**
 * `hasMany` counterpart of {@link WithPopulated}: re-types key `K` as an
 * **ordered array** of populated relation envelopes. Use for `hasMany: true`
 * relation fields, whose populated value is `PopulatedRelation<Target>[]` (one
 * envelope per referenced target, in stored order).
 *
 * ```ts
 * type ArticlePopulated = WithPopulatedMany<ArticleFields, 'authors', AuthorFields>
 * client.collection('articles').find<ArticlePopulated>({ populate: { authors: '*' } })
 * ```
 */
export type WithPopulatedMany<F, K extends keyof F, Target> = {
  [P in keyof F]: P extends K ? Array<PopulatedRelation<Target>> : F[P]
}

/** Only explicit current editable reads carry mutation observations. */
export interface EditableDocument<F = Record<string, any>> extends ClientDocument<F> {
  revision: number
  scheduledPublication: DocumentPublishScheduleInfo | null
}
export type EditableSingleton<F = Record<string, any>> =
  | { state: 'empty' }
  | { state: 'document'; document: Omit<EditableDocument<F>, 'path'> }
export interface EditableFindResult<F = Record<string, any>> {
  docs: EditableDocument<F>[]
  meta: FindResult<F>['meta']
}
export interface EditableTreeNode<F = Record<string, any>> {
  document: EditableDocument<F>
  depth: number
  children: EditableTreeNode<F>[]
}
export type FindByIdForEditOptions<F = Record<string, any>> = Omit<
  FindByIdOptions<F>,
  'status' | 'localeVisibility'
>
export type FindForEditOptions<F = Record<string, any>> = Omit<
  FindOptions<F>,
  'status' | 'localeVisibility'
>
export type GetSubtreeForEditOptions<F = Record<string, any>> = Omit<
  GetSubtreeOptions<F>,
  'status' | 'localeVisibility'
>
