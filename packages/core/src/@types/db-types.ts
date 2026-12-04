import type { RequestContext } from '@byline/auth'
import type { CollectionDefinition } from '@byline/core'

import type { DbErrorClassification } from '../lib/errors.js'
import type { ISchedulerStore } from '../scheduler/types.js'
import type { VersionFieldLocale } from '../storage/localized-toggle.js'
import type { DocumentRevisionStore } from './document-revision.js'
import type { StorageValidator } from './storage-types.js'

/**
 * Read mode for document queries.
 *
 *   - `'any'`       — return the latest version of each document regardless
 *                     of its workflow status (the standard `current_documents`
 *                     view semantics). Default when omitted; used by admin
 *                     UIs that need to surface in-progress drafts.
 *   - `'published'` — return the latest *published* version of each
 *                     document, falling back past newer drafts to the
 *                     previously-published content. A document with no
 *                     published version is invisible in this mode.
 *                     Used by public read consumers (`@byline/client`
 *                     defaults to this).
 */
export type ReadMode = 'any' | 'published'

/**
 * What a read does when the requested content locale is missing (the value of
 * the `onMissingLocale` read option).
 *
 *   - `'empty'`    — no field-level fallback. Restore the requested locale
 *                    exactly, leaving untranslated localized fields empty. The
 *                    raw per-locale view the admin editor needs (empty =
 *                    "not translated yet"). The document is always returned.
 *   - `'fallback'` — fall back through the locale chain to the default content
 *                    locale, restoring the whole document in one effective
 *                    locale (never mixing). A detail read still returns the
 *                    document; a list read still includes it. The
 *                    `@byline/client` default — public consumers "just work".
 *   - `'omit'`     — only surface documents available in the requested locale.
 *                    A detail read returns `null` (→ 404) when the requested
 *                    locale is unavailable; a list read excludes such documents.
 *                    Available documents restore the requested locale exactly.
 *                    Backed by the `byline_document_version_locales` ledger.
 *
 * At the adapter layer an omitted value behaves as `'empty'` (exact-match, the
 * safe default for internal/direct reads); `@byline/client` defaults it to
 * `'fallback'` for application reads. Availability follows path-coverage against
 * the default content locale; a document with no localized content is available
 * in every locale. See `docs/08-internationalization/index.md`.
 */
export type MissingLocalePolicy = 'empty' | 'fallback' | 'omit'

/**
 * Whether a read's language selection honours the editor's advertised-locale
 * checkboxes (the value of the `localeVisibility` read option).
 *
 *   - `'public'`    — in a collection with `advertiseLocales: true`, an
 *                     additional translation is eligible only when it is both
 *                     complete on the selected version and checked in the
 *                     document's `availableLocales`. An unchecked translation
 *                     behaves exactly like a missing one under every
 *                     `onMissingLocale` policy. The source locale is always
 *                     eligible. Collections without `advertiseLocales` are
 *                     gated by completeness alone.
 *   - `'editorial'` — completeness alone decides; checkboxes are ignored, so an
 *                     authorized reviewer can see a withheld translation. Also
 *                     the visibility of exact editing reads.
 *
 * Independent of `ReadMode`: version selection chooses *which version*, locale
 * visibility chooses *which of its languages* may be delivered. `@byline/client`
 * defaults it from `status` — `'published'` (or omitted) → `'public'`,
 * `'any'` → `'editorial'` — and requires an actor for `'editorial'`.
 */
export type LocaleVisibility = 'public' | 'editorial'

/**
 * Request-scoped context shared across every read and populate walk in one
 * logical request. Threaded through populate, `afterRead` hooks, and any
 * nested reads the hook itself performs — the visited set and read budget
 * survive across these calls to prevent A→B→A infinite loops.
 *
 * Lives in `@types` (not `services/`) so collection-hook type definitions
 * can reference it without a layer violation. The `createReadContext()`
 * factory stays in `services/populate.ts`.
 */
export interface ReadContext {
  /**
   * Composite keys (`${target_collection_id}:${document_id}`) for every
   * document populate has materialised during this request. Used by the
   * populate walk to skip re-fetching a target it has already expanded
   * (the cycle-stub path).
   */
  visited: Set<string>
  /** Monotonic count of document materialisations; compared against `maxReads`. */
  readCount: number
  /** Hard ceiling on materialisations per request. Default 500. */
  maxReads: number
  /** Hard ceiling on populate depth per request. Default 8. */
  maxDepth: number
}

// ---------------------------------------------------------------------------
// Field-level filter and sort descriptors
// ---------------------------------------------------------------------------

/** Operators supported by field-level WHERE clauses. */
export type FieldFilterOperator =
  | '$eq'
  | '$ne'
  | '$gt'
  | '$gte'
  | '$lt'
  | '$lte'
  | '$contains'
  | '$in'
  | '$nin'

/**
 * A single field-level filter, pre-resolved to the correct EAV store table
 * and value column. The client API's `parse-where` module produces these;
 * the DB adapter consumes them to build EXISTS subqueries.
 */
export interface FieldFilter {
  kind: 'field'
  /** The field name as declared in CollectionDefinition (e.g. 'title'). */
  fieldName: string
  /** Which EAV store table holds this field's data (e.g. 'text', 'numeric'). */
  storeType: string
  /** The column within the store table that holds the value (e.g. 'value', 'value_integer'). */
  valueColumn: string
  /** The comparison operator. */
  operator: FieldFilterOperator
  /** The value(s) to compare against. */
  value: string | number | boolean | null | Array<string | number>
  /**
   * The field's current `localized` declaration, which selects the rows the
   * predicate may match (see docs/08-internationalization): `true` matches the
   * effective-locale row, otherwise the shared row, and nothing when the locale
   * is withheld; `false` matches the shared row, otherwise the document's
   * source-locale row. `parse-where` always sets it. Omitted, the adapter keeps
   * its earlier arms (the requested or effective locale, or the shared row) for
   * descriptors built by hand.
   */
  localized?: boolean
}

/**
 * A cross-collection relation filter. Matches documents whose relation
 * field `fieldName` points at a target document that itself satisfies
 * `nested` filters. Produced by `parse-where` when a where value under
 * a relation field is a plain object of target-field predicates, e.g.
 * `{ category: { path: 'news' } }`. The adapter compiles this into a
 * nested EXISTS joining `store_relation` to the target collection's
 * current-documents view and recursing into `nested` against the
 * target's own EAV stores.
 *
 * The nesting is finite — user-written `where` clauses cannot cycle
 * because the structure itself is finite — so no cycle guard is needed
 * on this path (unlike populate, which traverses implicitly).
 */
export interface RelationFilter {
  kind: 'relation'
  /** The relation field name on the source collection (e.g. 'category'). */
  fieldName: string
  /** The target collection's id (resolved at parse time). */
  targetCollectionId: string
  /** Filters applied to the target document. Recursive. */
  nested: DocumentFilter[]
  /**
   * Whether the source field is a multi-target (`hasMany`) relation. hasMany
   * items are stored as indexed `store_relation` rows (`<field>.0`,
   * `<field>.1`, …), so the adapter matches `field_name` by prefix instead
   * of exact equality. Set at parse time from the field definition.
   */
  hasMany?: boolean
  /**
   * Quantifier over the relation's target set, for `hasMany` relations
   * (single relations are a set of ≤ 1 and compose the same way):
   *
   *   - `'some'` (default) — at least one target satisfies `nested`.
   *   - `'every'` — no target fails `nested`. Vacuously true when the
   *     document has no (resolving) targets on the field.
   *   - `'none'` — no target satisfies `nested`. With empty `nested`,
   *     matches documents that have no resolving targets at all.
   *
   * Targets that do not resolve in the selected read view (deleted, or
   * unpublished under `readMode: 'published'`) are ignored by all three —
   * the same visibility rule populate applies.
   */
  quantifier?: 'some' | 'every' | 'none'
}

/**
 * A boolean combinator group. Wraps a list of child filters with explicit
 * AND or OR semantics; nests freely. Produced by `parse-where` from
 * `$and` / `$or` keys in the source `QueryPredicate`. The adapter compiles
 * each child into its existing SQL form (field EXISTS, relation EXISTS,
 * or another combinator group) and joins them with the matching SQL
 * operator inside parentheses.
 *
 * Top-level `$and` is structurally redundant with the implicit AND across
 * `DocumentFilter[]` and the parser flattens it for simplicity; the
 * combinator only earns its keep when nested inside `$or` (or vice versa).
 */
export interface CombinatorFilter {
  kind: 'and' | 'or'
  children: DocumentFilter[]
}

/**
 * A predicate over a document-version column (`status`, `path`, `id`).
 * Distinct from `FieldFilter` — these columns live on `document_versions`
 * itself (or the current-documents view), not on the EAV stores, so they
 * compile to a direct outer-scope column comparison rather than an `EXISTS`
 * subquery.
 *
 * Produced by `parse-where` for two reasons:
 *
 *   - `status` / `path` appearing *inside* a combinator (`$or` / `$and`
 *     child) or inside a relation sub-clause. At the top level the same
 *     keys are intercepted as `ParsedWhere.status` / `ParsedWhere.pathFilter`
 *     because they map to direct adapter parameters there; inside a
 *     combinator that mapping no longer makes sense (you can't OR-combine
 *     with the outer scalar parameter), so they downshift to this filter.
 *
 *   - `id` at *any* scope. Unlike `status` (single equality, used in many
 *     non-filter call sites) and `path` (needs the `pathProjection` join
 *     against `byline_document_paths`), `id` is a plain column on the
 *     current-documents view comparable directly at every scope. Skipping
 *     a top-level scalar form keeps the surface area small.
 *
 * `value` is widened beyond `string | null` so the `$in` / `$nin` operators
 * (the headline use case for `id`) can carry array operands.
 */
export interface DocumentColumnFilter {
  kind: 'docColumn'
  column: 'status' | 'path' | 'id'
  operator: FieldFilterOperator
  value: string | number | boolean | null | Array<string | number>
}

/**
 * Any filter that can appear in a `findDocuments` call — a direct field
 * predicate (`FieldFilter`), a cross-collection hop through a relation
 * (`RelationFilter`), a nested boolean combinator (`CombinatorFilter`),
 * or a document-version column comparison (`DocumentColumnFilter`).
 */
export type DocumentFilter = FieldFilter | RelationFilter | CombinatorFilter | DocumentColumnFilter

/**
 * A field-level sort descriptor, pre-resolved to the correct EAV store
 * table and value column. Used for sorting by field values (as opposed to
 * document-level columns like created_at).
 */
export interface FieldSort {
  /** The field name as declared in CollectionDefinition. */
  fieldName: string
  /** Which EAV store table holds this field's data. */
  storeType: string
  /** The column within the store table that holds the sortable value. */
  valueColumn: string
  /** Sort direction. */
  direction: 'asc' | 'desc'
  /**
   * The field's current `localized` declaration. The sort join orders its
   * candidate rows by the read's precedence before taking one: `true` prefers
   * the effective-locale row over the shared row, `false` prefers the shared
   * row over the document's source-locale row. `parseSort` always sets it.
   * Omitted, the adapter keeps its earlier join for descriptors built by hand.
   */
  localized?: boolean
}

/** Query-only executor facade, valid only during its snapshot callback. */
export interface ReadSnapshotQueries {
  collections: ICollectionQueries
  /** Save-path queries (`getDocumentSystemFieldsForUpdate`, `listVersionFieldLocales`) are not exposed. */
  documents: Omit<IDocumentQueries, 'getDocumentSystemFieldsForUpdate' | 'listVersionFieldLocales'>
  audit: IAuditQueries
  singletons: ISingletonQueries
}

export interface IDbAdapter {
  /** Read-only runtime schema and privilege check before any boot writes. */
  assertStorageCompatible?(): Promise<void | { warning: string }>

  /** Dedicated read-only repeatable-read transaction; never joins ambient writes. */
  withReadSnapshot<T>(fn: (queries: ReadSnapshotQueries) => Promise<T>): Promise<T>
  /** Required revision schema and transaction-scoped guard capability. */
  revisions: DocumentRevisionStore
  commands: {
    collections: ICollectionCommands
    documents: IDocumentCommands
    counters: ICounterCommands
    /** Append-only audit-log writes, committed atomically via `withTransaction`. */
    audit: IAuditCommands
    /** Singleton slot → document mapping writes. */
    singletons: ISingletonCommands
    /**
     * Stored-file identity maintenance (backfill). Optional: an adapter
     * without it cannot run `backfillStoredFileIdentity`.
     */
    storedFiles?: IStoredFileCommands
  }
  queries: {
    collections: ICollectionQueries
    documents: IDocumentQueries
    /** Audit-log reads — per-document history, system-wide report. */
    audit: IAuditQueries
    /** Singleton slot → document mapping reads. */
    singletons: ISingletonQueries
    /** Stored-file identity maintenance reads (backfill). Optional. */
    storedFiles?: IStoredFileQueries
  }
  /**
   * Run `fn` inside a single database transaction so the
   * writes it performs commit or roll back atomically. The adapter propagates
   * the transaction to every `commands.*` call made within `fn` (see
   * docs/03-architecture/03-transactions.md — AsyncLocalStorage propagation), so a service can
   * compose multiple commands into one unit of work without threading a
   * transaction handle through their signatures.
   *
   * Canonical adapters must provide interactive transactions because audited
   * lifecycle mutations cannot safely degrade to non-atomic writes. Runtime
   * lifecycle guards remain in place for untyped JavaScript adapters.
   */
  withTransaction: <T>(fn: () => Promise<T>) => Promise<T>
  /**
   * Optional maintenance: stamp `source_locale` (the per-document content
   * anchor) on documents created before the column existed, setting NULL rows
   * to the adapter's configured default content locale. Called idempotently at
   * boot by `initBylineCore` so in-place upgrades self-heal without a manual
   * step or a migrate-ordering constraint — a no-op (zero rows) once every
   * document is stamped. Optional so adapters that don't model `source_locale`
   * need not implement it. See docs/08-internationalization/index.md.
   */
  backfillSourceLocales?: () => Promise<{ rowsUpdated: number }>
  /**
   * Classify a raw driver error into an adapter-agnostic, code-based shape so
   * core can map database failures to domain errors without knowing driver
   * anatomy. The error-side analogue of the storage `normalizeRow` seam.
   *
   * Optional: when absent, core treats every error as `DB_UNKNOWN` and rethrows
   * it unchanged — the current behaviour for adapters that do not implement it.
   * Canonical adapters (db-postgres, db-mysql) implement it.
   */
  classifyError?(err: unknown): DbErrorClassification
  /**
   * Optional recurring-task scheduler storage. Present on the canonical
   * adapters; absent adapters simply cannot run recurring tasks, which
   * `initBylineCore()` reports at boot rather than failing silently later.
   * See specs/2026-08-22-scheduler.md.
   */
  scheduler?: ISchedulerStore
}

// ---------------------------------------------------------------------------
// Audit log (docs/07-auth-and-security/02-auditability.md — Workstream 2)
// ---------------------------------------------------------------------------

/**
 * The realm of the actor that performed an audited change. `'admin'` for
 * admin-user actions, `'user'` reserved for the end-user realm, `'system'`
 * for deliberate internal-tooling writes. See docs/07-auth-and-security/02-auditability.md.
 */
export type AuditActorRealm = 'admin' | 'user' | 'system'

/** Input to `IAuditCommands.append` — one audit-log row. */
export interface AuditLogAppendInput {
  /** The document the change concerns; NULL for admin-realm (non-document) events. */
  documentId?: string | null
  collectionId?: string | null
  /** The acting user id, only when it is a real persisted user (a UUID); NULL otherwise. */
  actorId?: string | null
  actorRealm: AuditActorRealm
  /** Namespaced action, e.g. `document.path.changed`. */
  action: string
  /** The changed field where meaningful (e.g. `path`); NULL for whole-entity events. */
  field?: string | null
  /** Prior value (JSON-serialisable); NULL where not applicable. */
  before?: unknown
  /** New value (JSON-serialisable); NULL where not applicable. */
  after?: unknown
}

/** A materialised audit-log row. */
export interface AuditLogEntry {
  id: string
  documentId: string | null
  collectionId: string | null
  actorId: string | null
  actorRealm: string
  action: string
  field: string | null
  before: unknown
  after: unknown
  occurredAt: Date
}

/** A page of audit-log entries with pagination metadata. */
export interface AuditLogPage {
  entries: AuditLogEntry[]
  meta: { total: number; page: number; pageSize: number; totalPages: number }
}

/**
 * Append-only audit-log writes. The companion read interface is
 * `IAuditQueries`. See docs/07-auth-and-security/02-auditability.md — Workstream 2.
 */
export interface IAuditCommands {
  /**
   * Append one immutable audit-log row. The adapter generates the row id
   * (UUIDv7) and `occurred_at`. Runs on the ambient executor, so when called
   * inside `withTransaction` it commits atomically with the mutation it
   * records — the load-bearing guarantee of the audit log.
   */
  append(input: AuditLogAppendInput): Promise<{ id: string }>
}

/** Audit-log reads. See docs/07-auth-and-security/02-auditability.md — Workstreams 3 & 4. */
export interface IAuditQueries {
  /**
   * The audit history for one document, newest first, paged. Backs the
   * document-history view. The caller is responsible for the access gate
   * (the document's own read pipeline) before reaching this — it does no
   * scoping of its own.
   */
  getDocumentAuditLog(params: {
    document_id: string
    page?: number
    page_size?: number
  }): Promise<AuditLogPage>

  /**
   * The system-wide activity feed (docs/07-auth-and-security/02-auditability.md — Workstream 4), newest
   * first, paged and filterable. A read-time **union** of two disjoint event
   * sources, normalised onto the `AuditLogEntry` shape:
   *
   * - the **version stream** (`byline_document_versions`) — content saves,
   *   surfaced as `document.created` / `document.updated` (from `event_type`)
   *   and attributed via Workstream 1's `created_by`; `field` / `before` /
   *   `after` are null (no per-field diff is captured at save time);
   * - the **audit log** (`byline_audit_log`) — everything the version stream
   *   does not attribute: path / locale / status changes and deletions, plus
   *   future admin-realm events (`document_id` NULL).
   *
   * The two sources never overlap (a delete mints no version; a status change
   * mutates the version row in place), so the union double-counts nothing.
   * Ordered by the normalised `occurredAt` (version `created_at` / audit
   * `occurred_at`) — the per-source UUIDv7 ids are separate sequences and
   * cannot order across the union.
   *
   * Unlike `getDocumentAuditLog`, this is **not** document- or
   * collection-scoped and is gated system-wide by `admin.activity.read` at the
   * transport layer — it does no scoping of its own.
   */
  findAuditLog(params: {
    /** Restrict to one acting user (matches version `created_by` / audit `actor_id`). */
    actorId?: string
    /** Restrict to one collection. */
    collectionId?: string
    /** Exact action match, e.g. `document.updated` or `document.status.changed`. */
    action?: string
    /** Inclusive lower bound on `occurredAt`. */
    from?: Date
    /** Inclusive upper bound on `occurredAt`. */
    to?: Date
    page?: number
    page_size?: number
  }): Promise<AuditLogPage>
}

/**
 * Adapter capability for the shared-pool counter mechanism backing the
 * `counter` field type. See `packages/core/src/@types/field-types.ts`
 * (CounterField) for the field-level contract and `docs/04-collections/index.md`
 * (Counter fields) for the conceptual overview.
 *
 * Both methods are keyed by the developer-facing `groupName` (the value
 * of `CounterField.group`). The adapter is responsible for translating
 * that into whatever backing primitive it uses (a Postgres SEQUENCE for
 * the Postgres adapter) and for keeping the `byline_counter_groups`
 * registry table in sync.
 */
export interface ICounterCommands {
  /**
   * Idempotently register a counter group and ensure its backing
   * sequence exists. Called once per discovered group at boot by the
   * collection-bootstrap layer (`@byline/core`). Safe to call
   * concurrently across multiple booting processes — implementations
   * must use `IF NOT EXISTS` / `ON CONFLICT DO NOTHING` semantics so
   * two processes racing on the same group leave the system with
   * exactly one sequence and one registry row.
   *
   * Returns the resolved sequence name so callers (tests, doctor
   * tooling) can inspect what was created without re-deriving it.
   */
  ensureCounterGroup(groupName: string): Promise<{ groupName: string; sequenceName: string }>

  /**
   * Atomically allocate the next value from the named group's
   * sequence. Called on every document create that includes one or
   * more `counter` fields (see assignCounterValues in
   * document-lifecycle). Throws if the group has not been registered
   * via `ensureCounterGroup` — the lifecycle layer is expected to
   * surface that as a configuration error, not silently retry.
   *
   * Gaps are expected: sequences leak on rolled-back transactions
   * and deletes. The facet-URL use case does not require gapless IDs.
   */
  nextCounterValue(groupName: string): Promise<number>

  /**
   * Atomically allocate the next value from a **runtime-scoped** counter
   * group, self-registering the group on first use.
   *
   * The schema-declared counter mechanism above is deliberately static:
   * groups come from `CounterField.group` strings, are discovered and
   * registered once at boot, and `nextCounterValue` throws for anything
   * unregistered — that honesty catches configuration bugs. But some
   * sequences are keyed on *data* that only exists at runtime — e.g. a
   * per-document sub-sequence like "files attached to publication X",
   * where each value must be unique and never reused within that scope
   * (`publications:<documentId>:files` → 1, 2, 3, …). Those scopes cannot
   * be known at boot, so this method performs an idempotent
   * ensure-then-allocate instead of throwing on the first use.
   *
   * Semantics are otherwise identical to `nextCounterValue`: values are
   * monotonic per scope and never reused (a Postgres SEQUENCE per scope
   * in the Postgres adapter); gaps are expected on rolled-back or
   * abandoned work.
   *
   * Callers own the scope-name namespace. Use a stable, collision-proof
   * convention — `'<collectionPath>:<documentId>:<purpose>'` is
   * recommended — and never derive scope names from mutable data
   * (renaming a scope starts a fresh sequence at 1).
   */
  nextScopedCounterValue(scopeName: string): Promise<number>
}

export interface ICollectionCommands {
  /** Acquire before document locks, inside an owned transaction. Shared locks
   * admit independent writers; exclusive locks coordinate deletion/maintenance.
   * Select the mode before locking documents; never upgrade a shared lock.
   */
  lockCollectionRegistration(collectionId: string, mode: 'shared' | 'exclusive'): Promise<void>
  /**
   * Insert a new collection row. `opts.version` and `opts.schemaHash` are
   * used by the startup bootstrap to anchor initial values; omitted by
   * legacy seed scripts that rely on the DB-level `version` default.
   */
  create(
    path: string,
    config: CollectionDefinition,
    opts?: { version?: number; schemaHash?: string }
  ): Promise<any>
  /**
   * Partial update for the collection row. Only fields supplied in `patch`
   * are written — other columns are left untouched. Used by the startup
   * bootstrap to record schema version bumps alongside a refreshed
   * config/hash.
   */
  update(
    id: string,
    patch: {
      config?: CollectionDefinition
      version?: number
      schemaHash?: string
    }
  ): Promise<any>
  delete(id: string): Promise<any>
}

/**
 * Writes to the singleton slot → document mapping
 * (`byline_singleton_documents`). The mapping enforces slot and document
 * uniqueness after the lifecycle caller has verified that the registered
 * definition is a singleton. A singleton's identity must not depend on a
 * document `path` (locale-bearing and re-anchorable) or on a well-known
 * generated UUID.
 *
 * `setMapping` is called inside the same transaction as the document create it
 * accompanies, so the content version and the mapping commit together.
 */
export interface ISingletonCommands {
  /**
   * Lock the singleton's registered collection row as the slot mutex.
   * Callers must invoke this inside `IDbAdapter.withTransaction`; the row
   * lock is then held until that ambient transaction commits or rolls back.
   * Locking the registration row works before a mapping exists and behaves
   * identically on every canonical adapter. Canonical adapters reject calls
   * made without an ambient transaction instead of taking an autocommit lock
   * that would be released before the caller's critical section.
   */
  lockSlot(collectionId: string): Promise<void>
  /**
   * Record `documentId` as the singleton document for `collectionId`.
   * The primary key on `collection_id` makes a competing concurrent insert
   * fail rather than produce a second slot. This adapter primitive does not
   * validate the registered collection kind; the singleton lifecycle must do
   * that before calling it.
   */
  setMapping(collectionId: string, documentId: string): Promise<void>
  /**
   * Remove the mapping. Not part of the public singleton API — the supported
   * surface has no delete. Present for internal tooling and test cleanup.
   */
  clearMapping(collectionId: string): Promise<void>
}

/** Reads of the singleton slot → document mapping. */
export interface ISingletonQueries {
  /**
   * The mapped document id, or `null` when the slot has never been saved.
   * `null` is the normal pre-materialisation state, not an error.
   */
  getMappedDocumentId(collectionId: string): Promise<string | null>
}

/**
 * Selection for `IStoredFileQueries.listStoredFilePaths`. `limit` counts
 * distinct storage paths, never rows or hash groups, so one path's groups are
 * never split across pages.
 */
export interface ListStoredFilePathsParams {
  /** Only rows written by this provider (`byline_store_file.storage_provider`). */
  storageProvider: string
  /** Only rows of this collection, when set. */
  collectionId?: string
  /** `'missing'`: rows with no content hash. `'present'`: rows with one. */
  identity: 'missing' | 'present'
  /** Keyset cursor: only paths ordered strictly after this one. */
  afterPath?: string
  /** Maximum number of distinct paths to return. */
  limit: number
}

/** One storage path and, for `identity: 'present'`, every recorded hash on it. */
export interface StoredFilePathGroup {
  storagePath: string
  /**
   * Distinct recorded hashes on this path with the number of rows carrying
   * each. Empty for `identity: 'missing'`. More than one entry means older
   * versions recorded bytes that were later replaced at the same path.
   */
  hashes: Array<{ fileHash: string; rowCount: number }>
}

/**
 * Maintenance reads over `byline_store_file` for stored-file identity
 * backfill and verification. Direct storage primitives: they bypass
 * collection auth and hooks, like every `db.queries.*` call.
 */
export interface IStoredFileQueries {
  /**
   * Distinct storage paths in ascending byte order. Paths, provider names and
   * digests compare exactly — bytes, not collation: paths that differ only in
   * case, accents or trailing spaces are distinct, and `'LOCAL'` is not
   * `'local'`. Adapters must not apply case folding or space padding.
   */
  listStoredFilePaths(params: ListStoredFilePathsParams): Promise<StoredFilePathGroup[]>
}

/** Maintenance writes over `byline_store_file` for stored-file identity backfill. */
export interface IStoredFileCommands {
  /**
   * Record `fileHash` and `storageValidator` on every row for this provider
   * and path (and collection, when set) whose `file_hash` is still NULL.
   * Never overwrites a recorded hash, so repeating it is harmless. Returns the
   * number of rows updated.
   */
  setIdentityForPath(params: {
    storageProvider: string
    storagePath: string
    collectionId?: string
    fileHash: string
    storageValidator: StorageValidator
  }): Promise<number>
}

/** Locked structural state returned by tree mutation commands. */
export interface TreePlacementState {
  placed: boolean
  parentDocumentId: string | null
  orderKey: string | null
  index: number | null
}

/** Result of an atomic place/reorder/remove tree command. */
export interface TreeMutationResult {
  changed: boolean
  before: TreePlacementState
  after: TreePlacementState
  /** The pre-mutation sibling group, used only for post-commit hook fan-out. */
  beforeSiblingDocumentIds: string[]
  /** Locked pre-mutation node + descendants, populated when requested for hooks. */
  beforeSubtreeDocumentIds: string[]
}

/** One child promoted to root while deleting its parent. */
export interface TreePromotionChange {
  documentId: string
  before: TreePlacementState
  after: TreePlacementState
}

/** Atomic edge reconciliation performed as part of document deletion. */
export interface TreeDeleteMutationResult {
  removed: TreeMutationResult
  promoted: TreePromotionChange[]
}

/** Durable state of one document-grain scheduled-publication intent. */
export type DocumentPublishScheduleState = 'armed' | 'needs_reconfirm'

/** Why an armed schedule stopped being executable. */
type DocumentPublishScheduleSuspendedReason =
  | 'content_edited'
  | 'document_metadata_changed'
  | 'upgrade_invalidated'

/**
 * Adapter-neutral representation of `byline_document_publish_schedules`.
 *
 * Dates are always real `Date` instances. Canonical adapters must normalize
 * raw driver strings before returning this shape; callers must never need to
 * know whether the backing engine uses `timestamptz` or `datetime(6)`.
 */
export interface DocumentPublishSchedule {
  /** Revision authorized by the last arm/reconfirm; null for legacy suspended rows. */
  authorizedRevision: number | null
  documentId: string
  collectionId: string
  targetVersionId: string
  publishAt: Date
  state: DocumentPublishScheduleState
  suspendedAt: Date | null
  suspendedReason: DocumentPublishScheduleSuspendedReason | null
  /** Historical creator. Preserved across reschedule and re-confirmation. */
  scheduledBy: string | null
  /** Actor whose authorization the currently armed intent rests on. */
  lastAuthorizedBy: string | null
  lastAuthorizedAt: Date
  scheduledAt: Date
  updatedAt: Date
  executionToken: string | null
  executionExpiresAt: Date | null
  lastAttemptAt: Date | null
  nextAttemptAt: Date
  attemptCount: number
  /** Sanitized, stack-free, and capped at 2 KiB by the adapter. */
  lastError: string | null
}

/** A due schedule successfully fenced for one sweep execution. */
export interface ClaimedDocumentPublishSchedule extends DocumentPublishSchedule {
  executionToken: string
  executionExpiresAt: Date
  lastAttemptAt: Date
  /** Database time used for the claim, exposed for diagnostics and tests. */
  databaseNow: Date
  /** True when this claim replaced an execution token whose lease had expired. */
  recoveredExpiredClaim: boolean
}

export type ScheduleDocumentPublishResult =
  | {
      status: 'scheduled'
      schedule: DocumentPublishSchedule
      /** Null on first creation; the locked prior row on a reschedule. */
      previous: DocumentPublishSchedule | null
    }
  | {
      status:
        | 'document_not_found'
        | 'version_mismatch'
        | 'publish_at_not_future'
        | 'execution_in_progress'
    }

export type ConfirmDocumentPublishScheduleResult =
  | {
      status: 'confirmed'
      schedule: DocumentPublishSchedule
      previousTargetVersionId: string
    }
  | { status: 'schedule_not_found' | 'not_suspended' | 'version_mismatch' }

export type SuspendDocumentPublishScheduleResult =
  | { status: 'suspended'; schedule: DocumentPublishSchedule }
  | { status: 'schedule_not_found' | 'already_suspended' }

export interface DocumentPublishSchedulePage {
  schedules: DocumentPublishSchedule[]
  total: number
}

/**
 * Transaction-aware scheduled-publication writes attached to the document
 * command surface. They are storage primitives, not lifecycle or public SDK
 * operations: core owns abilities, workflow validation, hooks, and audit.
 */
export interface IDocumentPublishScheduleCommands {
  /** Lock existing schedules in stable identity order after every affected document lock. */
  lockDocuments(documentIds: readonly string[]): Promise<void>
  /**
   * Create or reschedule one document's intent.
   *
   * The command locks the logical document and any existing schedule. It
   * succeeds only when `expectedVersionId` is the current live version for
   * `documentId`/`collectionId`, and when `publishAt` is strictly later than
   * database time. A live execution claim returns `execution_in_progress`;
   * an expired claim may be replaced by the reschedule.
   *
   * First creation stamps both actor columns. Rescheduling preserves
   * `scheduledBy`, rewrites `lastAuthorizedBy`/`lastAuthorizedAt`, returns the
   * row to `armed`, and clears all suspension, attempt, error, and execution
   * state. `nextAttemptAt` becomes `publishAt`.
   *
   * Call inside `IDbAdapter.withTransaction` so the row and lifecycle audit
   * append share the ambient transaction. The canonical adapters' tests pin
   * that rollback behaviour.
   */
  schedule(params: {
    documentId: string
    collectionId: string
    expectedVersionId: string
    authorizedRevision: number
    publishAt: Date
    actorId: string | null
  }): Promise<ScheduleDocumentPublishResult>

  /**
   * Re-authorize a `needs_reconfirm` row against the current live version.
   * Preserves `publishAt` and `scheduledBy`, including when `publishAt` is now
   * in the past; rewrites the current authorization and clears suspension,
   * attempt, error, and execution state. `nextAttemptAt` becomes `publishAt`.
   * Must run inside the caller's ambient transaction.
   */
  confirm(params: {
    documentId: string
    collectionId: string
    expectedVersionId: string
    authorizedRevision: number
    actorId: string | null
  }): Promise<ConfirmDocumentPublishScheduleResult>

  /**
   * Lock and delete the document's row regardless of whether it currently
   * carries an execution token. Cancellation and token-guarded publication
   * therefore have one database-lock winner. Returns the deleted snapshot or
   * null. Must run inside the caller's ambient transaction.
   */
  cancel(params: {
    documentId: string
    collectionId: string
  }): Promise<DocumentPublishSchedule | null>

  /**
   * Move an armed row to `needs_reconfirm` after a content-version write,
   * preserving its pinned target and authorization while clearing any claim.
   * Repeated edits of an already-suspended row report `already_suspended`.
   * Must run inside the version write's ambient transaction.
   */
  suspendForContentEdit(params: {
    documentId: string
    collectionId: string
    reason?: 'content_edited' | 'document_metadata_changed'
  }): Promise<SuspendDocumentPublishScheduleResult>

  /**
   * Atomically claim up to `batchSize` due rows, oldest `publishAt` first.
   * Eligibility is derived only from database time: `armed`, both
   * `publishAt` and `nextAttemptAt` due, and no live execution claim. Each
   * winner receives its own fresh token; claim records database-now in
   * `lastAttemptAt`, increments `attemptCount`, and sets the expiry.
   * Concurrent callers skip locked rows rather than serializing the batch.
   * This operation owns its short claim transaction and must not be wrapped
   * in a lifecycle transaction.
   */
  claimDue(params: {
    batchSize: number
    leaseMs: number
  }): Promise<ClaimedDocumentPublishSchedule[]>

  /**
   * Lock and return a token-matched row inside the publication transition's
   * ambient transaction. Expiry alone does not invalidate a still-matching
   * token: it becomes stale only when another claimant replaces it. A
   * malformed or stale token returns null, never a driver error.
   */
  lockClaim(params: {
    documentId: string
    executionToken: string
  }): Promise<DocumentPublishSchedule | null>

  /**
   * Delete a token-matched row inside the caller's ambient transaction.
   * Returns false for malformed or stale tokens without mutating the row.
   */
  deleteClaim(params: { documentId: string; executionToken: string }): Promise<boolean>

  /**
   * Token-matched form of edit suspension for the fire-time version race.
   * Clears the execution claim and attempt/error state. Returns false for a
   * stale token without mutating the newer claimant's row.
   */
  suspendClaimForContentEdit(params: {
    reason?: 'content_edited' | 'document_metadata_changed'
    documentId: string
    executionToken: string
  }): Promise<boolean>

  /**
   * Release a failed token-matched attempt. Clears the execution claim,
   * stores a sanitized error capped at 2 KiB, and sets `nextAttemptAt` from
   * database time using the already-incremented `attemptCount`: 1, 2, 4, 8,
   * then 15 minutes for the fifth and later attempts. Returns false for a
   * malformed or stale token without overwriting a newer claimant.
   */
  releaseClaim(params: {
    documentId: string
    executionToken: string
    error: string
  }): Promise<boolean>
}

/** Actor-agnostic scheduled-publication reads attached to document queries. */
export interface IDocumentPublishScheduleQueries {
  /** Return one collection-scoped schedule, or null. */
  get(params: { documentId: string; collectionId: string }): Promise<DocumentPublishSchedule | null>

  /**
   * Return a deterministic page ordered by `publishAt`, then `documentId`.
   * The adapter must enforce `collectionIds` with `IN (...)`; an empty
   * allowlist returns `{ schedules: [], total: 0 }` without issuing SQL.
   * Optional state/authorizer filters are storage predicates only—ability
   * resolution remains in core.
   */
  list(params: {
    collectionIds: readonly string[]
    states?: readonly DocumentPublishScheduleState[]
    lastAuthorizedBy?: string
    page: number
    pageSize: number
  }): Promise<DocumentPublishSchedulePage>
}

export interface IDocumentCommands {
  /** Scheduled-publication storage primitives; lifecycle rules remain in core. */
  publishSchedules: IDocumentPublishScheduleCommands

  createDocumentVersion(params: {
    documentId?: string
    collectionId: string
    /**
     * The collection's schema version at the time of this write. Stamped
     * onto the `documentVersions` row so that Phase-2 in-memory migration
     * can later resolve each document against the shape it was authored
     * under. Resolved by the caller from the core registry.
     */
    collectionVersion: number
    collectionConfig: CollectionDefinition
    action: string
    documentData: any
    /**
     * Optional. When provided, the adapter upserts a row into
     * `byline_document_paths` keyed by `(document_id, defaultContentLocale)`.
     * When omitted, no path write occurs — the lifecycle uses this to
     * skip path writes during translation (non-default-locale) saves.
     * The unique constraint on `(collection_id, locale, path)` may
     * surface as `ERR_PATH_CONFLICT` from the lifecycle layer.
     */
    path?: string
    /**
     * Optional. When provided, the adapter replaces the document's rows in
     * `byline_document_available_locales` (document-grain) wholesale — the
     * editorial advertised-locale set. `undefined` leaves the existing set
     * untouched (sticky across versions, like `path`); `[]` clears it. The
     * locale values are the advertised content locales themselves, not the
     * write locale. See `docs/08-internationalization/index.md`.
     */
    availableLocales?: string[]
    locale?: string
    status?: string
    createdBy?: string
    /**
     * When updating an existing document, the version ID of the version being
     * replaced. The adapter verifies this ID against the current live version
     * while holding the document-row lock and throws `ERR_CONFLICT` when it is
     * stale. A locale-specific write to an existing versioned document must
     * provide this value so field rows for every other locale can be copied
     * forward safely. `locale: 'all'` writes replace the complete locale tree
     * and may omit it; when supplied, it must still be current.
     */
    previousVersionId?: string
    /**
     * Fractional-index order key written onto the new `byline_documents` row.
     * Only set on the initial create (when `documentId` is undefined) for
     * collections with `orderable: true`. Ignored on subsequent versions of
     * an existing document — order is admin metadata on the logical document,
     * not per-version content. See docs/04-collections/index.md (Orderable collections).
     */
    orderKey?: string
  }): Promise<{ document: any; fieldCount: number }>

  /**
   * Standalone, non-versioned write of a document's URL path
   * (`byline_document_paths`). Edits the document-grain, sticky path row
   * in-place **without** minting a new version or touching workflow status —
   * the change is immediate and applies across every version. Backs the admin
   * path widget's direct-write Save. The unique constraint on
   * `(collection_id, locale, path)` may surface as `ERR_PATH_CONFLICT` from the
   * lifecycle layer. See `docs/08-internationalization/index.md`.
   */
  updateDocumentPath(params: {
    documentId: string
    collectionId: string
    locale: string
    path: string
  }): Promise<void>

  /**
   * Standalone, non-versioned write of a document's editorial advertised-locale
   * set (`byline_document_available_locales`). Replaces the document-grain set
   * wholesale **without** minting a new version or touching workflow status —
   * the change is immediate and applies across every version. `[]` clears it.
   * Backs the admin available-locales widget's direct-write Save. See
   * `docs/08-internationalization/index.md`.
   */
  setDocumentAvailableLocales(params: {
    documentId: string
    collectionId: string
    availableLocales: string[]
  }): Promise<void>

  /**
   * Mutate the status on an existing document version row.
   *
   * This is the one case where we UPDATE a version in-place rather than
   * creating a new version — status is lifecycle metadata, not content.
   */
  setDocumentStatus(params: { document_version_id: string; status: string }): Promise<void>

  /**
   * Archive ALL versions of a document that currently have a given status.
   *
   * Optionally exclude a specific version (e.g. the one being published right
   * now) so we don't accidentally archive it.
   *
   * Returns the number of rows updated.
   */
  archivePublishedVersions(params: {
    document_id: string
    currentStatus?: string
    excludeVersionId?: string
  }): Promise<number>

  /**
   * Soft-delete a document by marking ALL of its path rows inactive and
   * setting `is_deleted = true` on ALL of its versions in one transaction.
   * Live views and path resolution filter the tombstones without physically
   * removing retained content or path values.
   *
   * Returns the number of version rows marked as deleted.
   */
  softDeleteDocument(params: { document_id: string }): Promise<number>

  /**
   * Restore a fully soft-deleted document by reactivating ALL of its path
   * rows and versions in one transaction. Returns `0` when the document is
   * missing, versionless, already live, or in a legacy partially-live state.
   *
   * This storage primitive does not reconstruct tree placement or
   * search/cache projections.
   *
   * Returns the number of version rows restored.
   */
  restoreSoftDeletedDocument(params: {
    document_id: string
    expectedRevision: number
  }): Promise<number>

  /**
   * Remove one content locale's data from a document by writing a new
   * immutable version that carries forward every store row except the target
   * locale's (the `'all'` rows and all other locales are kept). The prior
   * version still holds the deleted locale, so the operation is recoverable.
   *
   * `status` is the new version's status (the lifecycle service passes the
   * workflow default — a fresh draft). Returns the new and previous version
   * ids, or `null` when the document has no current version.
   */
  deleteDocumentLocale(params: {
    documentId: string
    locale: string
    status?: string
    /** Acting user id for the version audit trail (`created_by`). See docs/07-auth-and-security/02-auditability.md. */
    createdBy?: string
  }): Promise<{ newVersionId: string; previousVersionId: string } | null>

  /**
   * Write the fractional-index `order_key` on a single `byline_documents`
   * row. Used by the reorder server fn for `orderable: true` collections.
   *
   * This is a single-column metadata update — it does NOT create a new
   * document version and does NOT touch `documentVersions`. `updated_at`
   * on the row is refreshed so list-view caches can invalidate cleanly.
   */
  setOrderKey(params: { document_id: string; order_key: string }): Promise<void>

  /**
   * Place or move a document within its collection's single-parent ordered
   * tree (the `tree: true` document-tree primitive). Upserts the node's edge
   * row in `byline_document_relationships`: sets `parentDocumentId` (or NULL
   * for a root node) and mints a per-parent fractional `order_key` between the
   * resolved in-group neighbours. Covers place, reorder, and re-parent — they
   * differ only in whether `parentDocumentId` changes.
   *
   * Document-grain and unversioned: writes the edge table only — no new
   * document version, no status change, no user-field write (exactly like
   * `setOrderKey` / `updateDocumentPath`).
   *
   * Two invariants the DB cannot hold are enforced in the same transaction as
   * the write, so concurrent cross-moves cannot race them:
   *   - **cycle guard** — rejects a move that would make the node its own
   *     ancestor (walks the new parent's ancestor chain).
   *   - **same-collection guard** — both endpoints must belong to
   *     `collectionId` (the tree is self-referential within one collection).
   *
   * Neighbour semantics match `reorderCollectionDocument`: `beforeDocumentId`
   * is the sibling the placed node should land immediately **after** (its left
   * neighbour) and `afterDocumentId` is the sibling it should land immediately
   * **before** (its right neighbour). Either may be null — `{}` appends as the
   * only/last child, `beforeDocumentId` alone appends after it, `afterDocumentId`
   * alone prepends before it. Both are resolved within the *target* parent
   * group. See docs/04-collections/04-document-trees.md.
   */
  placeTreeNode(params: {
    collectionId: string
    documentId: string
    parentDocumentId: string | null
    beforeDocumentId?: string | null
    afterDocumentId?: string | null
    /** Internal create/self-heal guard: leave an already-placed node untouched. */
    ifUnplaced?: boolean
  }): Promise<TreeMutationResult>

  /**
   * Remove a document's edge row, returning it to the *unplaced* state (in the
   * collection, but not in the tree). Distinct from document deletion — the
   * document and its content are untouched. No-op when the node is already
   * unplaced. See docs/04-collections/04-document-trees.md.
   */
  removeFromTree(params: {
    collectionId: string
    documentId: string
    /** Capture the authoritative pre-removal subtree under the tree lock. */
    includeSubtree?: boolean
  }): Promise<TreeMutationResult>

  /**
   * Atomically promote a node's direct children to roots and remove its edge,
   * returning locked before/after states for parent and child audit rows. This
   * capability is required by the canonical adapter contract and is also
   * validated at runtime for untyped JavaScript adapters.
   */
  promoteChildrenAndRemoveFromTree(params: {
    collectionId: string
    documentId: string
  }): Promise<TreeDeleteMutationResult>
}

export interface ICollectionQueries {
  getAllCollections(): Promise<any[]>
  getCollectionByPath(path: string): Promise<any>
  getCollectionById(id: string): Promise<any>
}

export interface IDocumentQueries {
  /** Internal observation; expose only alongside source data from the same snapshot. */
  getDocumentRevision(params: {
    collection_id: string
    document_id: string
  }): Promise<number | null>
  /** Scheduled-publication reads; callers resolve collection abilities above storage. */
  publishSchedules: IDocumentPublishScheduleQueries

  /**
   * Lock a logical document as the transaction mutex for its non-versioned
   * system fields, then return their authoritative current values. Must be
   * called inside `IDbAdapter.withTransaction`. Canonical adapters must support
   * this locked read so system-field audit rows use an authoritative snapshot.
   */
  getDocumentSystemFieldsForUpdate(params: {
    collection_id: string
    document_id: string
  }): Promise<{
    source_locale: string
    path: string | null
    availableLocales: string[]
  } | null>

  getDocumentById(params: {
    collection_id: string
    document_id: string
    locale?: string
    reconstruct?: boolean
    /** See `ReadMode`. Defaults to `'any'`. */
    readMode?: ReadMode
    /**
     * Additional WHERE-clause predicates ANDed onto the query. Used by
     * `CollectionHandle` to apply `beforeRead`-hook scoping; when the
     * predicate excludes the row, the method returns `null` (the same
     * shape as "document does not exist").
     */
    filters?: DocumentFilter[]
    /**
     * Request-scoped auth context. Adapters thread it through to
     * `assertActorCanPerform` for ability assertion and to `beforeRead`
     * hooks for query scoping. See docs/07-auth-and-security/01-authn-authz.md.
     */
    requestContext?: RequestContext
    /**
     * "Best-effort" reconstruction. When `true`, schema-mismatch warnings
     * (orphan rows, unrecognised block paths, etc. — typically the result
     * of editing a `CollectionDefinition` while older documents linger in
     * the store) are surfaced on the returned object as `restoreWarnings`
     * instead of being thrown as `ERR_DATABASE`. Reserved for the admin
     * edit path; public reads should leave this `false` so partial data
     * never silently leaks into a live site.
     */
    lenient?: boolean
    /** See `MissingLocalePolicy`. `'omit'` returns `null` when the document
     *  is not available in the requested locale. Omitted ⇒ `'empty'`. */
    onMissingLocale?: MissingLocalePolicy
    /**
     * See `LocaleVisibility`. Omitted ⇒ `'editorial'`: direct adapter reads are
     * trusted primitives and keep their exact editing behaviour. `@byline/client`
     * always passes the resolved value. Under `'public'`, `'fallback'` skips
     * ineligible locales, `'omit'` excludes documents whose requested locale is
     * ineligible, and an exact read of an ineligible locale withholds localized
     * values. A reconstructed result reports its decision as `resolved_locale`.
     */
    localeVisibility?: LocaleVisibility
  }): Promise<any | null>

  /**
   * Fetch only the current version's metadata row (no field reconstruction).
   *
   * Use this when the caller only needs `{document_version_id, status,
   * created_at, updated_at}` — for example, workflow transitions that read
   * the current status and version ID before mutating. Skipping
   * reconstruction avoids the full 7-way UNION ALL and the meta-row fetch.
   *
   * `path` is intentionally not returned: callers that need it should
   * use `getDocumentById` (which projects the locale-resolved path).
   *
   * Returns `null` when the document does not exist (or has been soft-deleted).
   */
  getCurrentVersionMetadata(params: { collection_id: string; document_id: string }): Promise<{
    document_version_id: string
    document_id: string
    collection_id: string
    status: string
    created_at: Date
    updated_at: Date
  } | null>

  /**
   * Resolve a document's canonical (source-locale) routing path.
   *
   * Returns the `byline_document_paths` row for the document under its own
   * `source_locale` anchor (falling back to the configured default content
   * locale for rows predating `source_locale`). Narrow by design — used by
   * the lifecycle to populate `path` on the status-change / unpublish hook
   * contexts without widening `getCurrentVersionMetadata`.
   *
   * Returns `null` when the document has no path row (or does not exist).
   *
   * Source-locale only: this resolves the single canonical slug, which is the
   * only path row a document has today. When per-locale paths land (see
   * docs/04-collections/05-document-paths.md → "Phase — per-locale paths"), the write-side hook
   * contexts that consume this must be enriched to carry the locale each path
   * was derived under (or the full `locale → path` set) — a single canonical
   * `path` is no longer sufficient for per-localised-URL cache/CDN purges.
   */
  getCurrentPath(params: { collection_id: string; document_id: string }): Promise<string | null>

  /**
   * List a version's distinct stored `(field_path, locale)` pairs across every
   * value store table (`store_meta` excluded), shared `'all'` rows included.
   * Order is unspecified. Used to detect rows written under a previous
   * `localized` flag before a single-locale save (see `findLocalizationMismatches`).
   */
  listVersionFieldLocales(params: { document_version_id: string }): Promise<VersionFieldLocale[]>

  getDocumentByPath(params: {
    collection_id: string
    path: string
    locale?: string
    reconstruct: boolean
    /** See `ReadMode`. Defaults to `'any'`. */
    readMode?: ReadMode
    /** See `getDocumentById.filters`. */
    filters?: DocumentFilter[]
    /** See `getDocumentById.requestContext`. */
    requestContext?: RequestContext
    /** See `MissingLocalePolicy`. `'omit'` returns `null` when the document
     *  is not available in the requested locale. Omitted ⇒ `'empty'`. */
    onMissingLocale?: MissingLocalePolicy
    /** See `getDocumentById.localeVisibility`. */
    localeVisibility?: LocaleVisibility
  }): Promise<any | null>

  getDocumentByVersion(params: {
    document_version_id: string
    /** Optional logical-document ownership gate for singleton historical reads. */
    document_id?: string
    locale?: string
    /** Optional collection ownership gate for client-facing historical reads. */
    collection_id?: string
    /** Historical-row `beforeRead` predicates compiled against this version. */
    filters?: DocumentFilter[]
  }): Promise<any | null>

  getDocumentsByVersionIds(params: {
    document_version_ids: string[]
    locale?: string
  }): Promise<any[]>

  /**
   * Batch-fetch current versions for a list of logical document IDs.
   *
   * Used by the client API's relationship populate pass: `store_relation`
   * rows carry `target_document_id` values (not version IDs), so populate
   * collects those IDs and resolves them to fully reconstructed documents
   * in a single round trip. Supports selective field loading via `fields`.
   *
   * Only returns current (non-soft-deleted) versions. Missing IDs are
   * silently omitted from the result.
   */
  getDocumentsByDocumentIds(params: {
    collection_id: string
    document_ids: string[]
    locale?: string
    fields?: string[]
    /** See `ReadMode`. Defaults to `'any'`. */
    readMode?: ReadMode
    /** See `getDocumentById.filters`. Used by populate to apply each target
     *  collection's `beforeRead` predicate to its batch fetch. */
    filters?: DocumentFilter[]
    /** See `getDocumentById.requestContext`. */
    requestContext?: RequestContext
    /** See `getDocumentById.localeVisibility`. Each document resolves under
     *  its own source locale, completeness ledger and checkbox set. */
    localeVisibility?: LocaleVisibility
  }): Promise<any[]>

  getDocumentHistory(params: {
    collection_id: string
    document_id: string
    locale?: string
    page?: number
    page_size?: number
    order?: string
    desc?: boolean
    query?: string
    /** Historical-row `beforeRead` predicates applied before count/pagination. */
    filters?: DocumentFilter[]
  }): Promise<{
    documents: any[]
    meta: {
      total: number
      page: number
      page_size: number
      total_pages: number
      order: string
      desc: boolean
    }
  }>

  /**
   * Find the latest version of a document that has a specific status.
   *
   * This queries `document_versions` directly (not the current_documents view)
   * so it can find a published version even when a newer draft exists.
   *
   * Returns minimal version metadata (not reconstructed content).
   */
  getPublishedVersion(params: {
    collection_id: string
    document_id: string
    status?: string
  }): Promise<{
    document_version_id: string
    document_id: string
    status: string
    created_at: Date
    updated_at: Date
  } | null>

  /**
   * Return the set of document IDs (from the provided list) that have at
   * least one version with the given status. Used to efficiently annotate
   * list views with a "published version exists" flag.
   */
  getPublishedDocumentIds(params: {
    collection_id: string
    document_ids: string[]
    status?: string
  }): Promise<Set<string>>

  /**
   * Return a count of current documents grouped by status for a given
   * collection. Uses the `current_documents` view so each logical document
   * is counted once at its latest version.
   */
  getDocumentCountsByStatus(params: {
    collection_id: string
    /** See `getDocumentById.filters`. Used by `CollectionHandle.countByStatus`
     *  to apply `beforeRead`-hook scoping so per-status counts reflect only
     *  the rows the actor can see. */
    filters?: DocumentFilter[]
    /** See `getDocumentById.requestContext`. */
    requestContext?: RequestContext
  }): Promise<Array<{ status: string; count: number }>>

  /**
   * Execute a filtered, sorted, paginated query against current documents
   * using field-level EAV filters and optional field-level sorting.
   *
   * Used by the client API's query builder (Phase 2). Each FieldFilter
   * becomes an EXISTS subquery against the appropriate store table; a
   * RelationFilter becomes a nested EXISTS that joins through
   * `store_relation` to the target collection's current-documents view
   * and recurses into its own filters. A FieldSort becomes a LATERAL
   * JOIN to pull the sort value into the outer query.
   */
  findDocuments(params: {
    collection_id: string
    filters?: DocumentFilter[]
    /**
     * Exact-match filter on the current version's `status` column. Used by
     * admin UIs that filter the list view by a specific status ("show me
     * all drafts"). Distinct from `readMode`, which selects the *source
     * view* — see `ReadMode`.
     */
    status?: string
    pathFilter?: { operator: FieldFilterOperator; value: string }
    /** Text search across the collection's configured search fields. */
    query?: string
    sort?: FieldSort
    /** Document-level sort column (`created_at`, `updated_at`). Used when `sort` is not a field-level sort. */
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
    locale?: string
    page?: number
    pageSize?: number
    fields?: string[]
    /** See `ReadMode`. Defaults to `'any'`. */
    readMode?: ReadMode
    /** See `getDocumentById.requestContext`. */
    requestContext?: RequestContext
    /** See `MissingLocalePolicy`. `'omit'` excludes documents not available
     *  in the requested locale (filtered at the SQL layer so pagination stays
     *  correct). Omitted ⇒ `'empty'`. */
    onMissingLocale?: MissingLocalePolicy
    /** See `getDocumentById.localeVisibility`. Under `'public'` with `'omit'`,
     *  the checkbox gate is compiled into SQL before count and pagination. */
    localeVisibility?: LocaleVisibility
    /**
     * A hint that the caller needs the page alone, such as the client's
     * `findOne`. An adapter may then skip its count query. A caller that sets
     * it must not rely on `total`: an adapter may still return the full match
     * count, and the built-in PostgreSQL and MySQL adapters return the number
     * of documents in the page. Omitted ⇒ `total` is the full match count.
     */
    skipTotal?: boolean
  }): Promise<{
    documents: any[]
    total: number
  }>

  /**
   * Return the largest `order_key` currently in use for the given collection,
   * or `null` if there are no keyed rows yet. Used at create-time on
   * `orderable: true` collections to append the new row to the end.
   *
   * Ignores `is_deleted` rows (soft-deleted documents) and rows with a
   * NULL `order_key`. If every document in the collection is unkeyed,
   * returns `null` and the caller seeds the first key from scratch.
   */
  getLastOrderKey(params: { collection_id: string }): Promise<string | null>

  /**
   * Resolve the `order_key` values immediately bracketing a target gap.
   *
   * Called by the reorder server fn. The caller passes the IDs of the
   * documents the dragged row should land **between** (`before` is the doc
   * that should come immediately before, `after` immediately after). Either
   * can be `null` to mean "the end" (`after: null`) or "the start"
   * (`before: null`); both null is "append to a collection with no rows."
   *
   * Resolving keys in one query (instead of two round-trips that read
   * each neighbor separately) keeps the read consistent with the moment
   * the next-key computation runs, so concurrent reorders don't race into
   * a degenerate gap.
   */
  getNeighborOrderKeys(params: {
    collection_id: string
    before_document_id: string | null
    after_document_id: string | null
  }): Promise<{ left: string | null; right: string | null }>

  /**
   * Return every document in the collection in its canonical list-view
   * order: `order_key ASC NULLS LAST, created_at DESC`. Keyed rows come
   * first (in key order), then any unkeyed rows fall through to newest-
   * first by creation time — exactly what the editor sees in the list
   * view today.
   *
   * Used by the reorder server fn to lazily backfill unkeyed rows AND to
   * detect / recover from pathological key state (duplicates, descending
   * runs) by re-keying the entire collection in displayed order. Collection
   * sizes for `orderable` use cases are small by design (bios, FAQs,
   * sections), so the full read is cheap.
   */
  getCanonicalDocumentOrder(params: {
    collection_id: string
  }): Promise<Array<{ id: string; order_key: string | null }>>

  /**
   * Walk a document's ancestor chain upward through the document tree
   * (`byline_document_relationships`). Returns the ancestors ordered
   * **root-first** with a 1-based `depth` (1 = the document's immediate
   * parent, increasing toward the root). Empty for a root or unplaced node.
   *
   * Backs breadcrumbs and the read-time hierarchical-URL canonicalization
   * (docs/04-collections/04-document-trees.md). Depth-bounded as a backstop against pathological
   * key state even though the write-path cycle guard prevents true cycles.
   *
   * **Status-at-edge.** `readMode: 'published'` joins
   * `byline_current_published_documents` at each hop and **stops at the first
   * unpublished ancestor** — it does *not* skip past it. So an unpublished
   * mid-spine node truncates the returned chain, which the hierarchical-URL
   * splat handler turns into a 404 (the "unpublished node hides its subtree"
   * decision, enforced at the URL layer). Optional `filters` apply the same
   * edge rule for `beforeRead`, including visibility of the queried node.
   * `readMode: 'any'` (the default) otherwise walks current non-deleted rows.
   */
  getTreeAncestors(params: {
    document_id: string
    maxDepth?: number
    readMode?: ReadMode
    locale?: string
    filters?: DocumentFilter[]
    /**
     * The read's resolved locale visibility. When supplied, localized
     * `filters` evaluate each node in the locale hydration shows (fallback
     * under this visibility). Omitted ⇒ exact requested-locale matching, as
     * editing reads expect.
     */
    localeVisibility?: LocaleVisibility
  }): Promise<Array<{ document_id: string; depth: number }>>

  /**
   * List the immediate children of a tree node, ordered by the per-parent
   * `order_key`. `parentDocumentId: null` returns the collection's root nodes.
   * Scoped to `collectionId` so root reads (which have no parent to scope by)
   * stay within the collection. One level only — the recursive subtree read is
   * a separate query. See docs/04-collections/04-document-trees.md.
   */
  getTreeChildren(params: {
    collectionId: string
    parentDocumentId: string | null
  }): Promise<Array<{ document_id: string; order_key: string }>>

  /**
   * Resolve a single node's placement state in the tree, distinguishing the
   * three tri-states (docs/04-collections/04-document-trees.md → "Node placement"):
   *
   *   - **Unplaced** (no edge row) → `{ placed: false, parentDocumentId: null }`
   *   - **Root** (edge row, null parent) → `{ placed: true,  parentDocumentId: null }`
   *   - **Child** (edge row, parent set) → `{ placed: true,  parentDocumentId: <id> }`
   *
   * `getTreeAncestors` returns `[]` for *both* a root and an unplaced node, so it
   * cannot tell them apart; this primitive can. Backs the update-time self-heal
   * (re-root a stray doc) and the authoring widget's "Add to tree" vs "Top level"
   * distinction. With visibility filters, a hidden queried node reports
   * unplaced; a hidden parent is redacted to null while `placed` remains true.
   */
  getTreeParent(params: {
    document_id: string
    readMode?: ReadMode
    locale?: string
    filters?: DocumentFilter[]
    /**
     * The read's resolved locale visibility. When supplied, localized
     * `filters` evaluate each node in the locale hydration shows (fallback
     * under this visibility). Omitted ⇒ exact requested-locale matching, as
     * editing reads expect.
     */
    localeVisibility?: LocaleVisibility
  }): Promise<{ placed: boolean; parentDocumentId: string | null; parentRedacted?: true }>

  /**
   * Read a node's subtree as a flat, **pre-order (depth-first)** list — each
   * node immediately followed by its descendants, siblings in `order_key`
   * order, with a 0-based `depth` (the requested root / the collection roots
   * are depth 0). Drives the authoring tree, server-rendered navigation, and
   * the prev/next spine flatten.
   *
   * `rootDocumentId: null` (the default) reads the whole tree from the
   * collection's roots; a value reads the subtree rooted at (and including)
   * that node.
   *
   * **Status-at-edge.** `readMode: 'published'` joins
   * `byline_current_published_documents` and drops any node without a current
   * published version; because the walk only recurses through *included*
   * nodes, an unpublished node's entire subtree is omitted — the spine is
   * broken and descendants are not promoted (see docs/04-collections/04-document-trees.md).
   * `readMode: 'any'` (the default) includes every current, non-deleted node.
   * Optional `filters` enforce `beforeRead` at every edge with the same
   * no-promotion semantics. Depth-bounded by `maxDepth` as a backstop.
   *
   * Returns structure only; hydrate content via `getDocumentsByDocumentIds`.
   */
  getTreeSubtree(params: {
    collectionId: string
    rootDocumentId?: string | null
    maxDepth?: number
    readMode?: ReadMode
    locale?: string
    filters?: DocumentFilter[]
    /**
     * The read's resolved locale visibility. When supplied, localized
     * `filters` evaluate each node in the locale hydration shows (fallback
     * under this visibility). Omitted ⇒ exact requested-locale matching, as
     * editing reads expect.
     */
    localeVisibility?: LocaleVisibility
  }): Promise<
    Array<{
      document_id: string
      parent_document_id: string | null
      depth: number
      order_key: string
    }>
  >
}
