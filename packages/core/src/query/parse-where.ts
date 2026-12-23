/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { ERR_VALIDATION } from '../lib/errors.js'
import { fieldTypeToStore } from '../storage/field-store-map.js'
import { DOCUMENT_SORT_COLUMNS, resolveStorageSortColumn } from './document-sort-columns.js'
import type {
  CombinatorFilter,
  DocumentColumnFilter,
  DocumentFilter,
  FieldFilter,
  FieldFilterOperator,
  FieldSort,
  RelationFilter,
} from '../@types/db-types.js'
import type { CollectionDefinition } from '../@types/index.js'
import type {
  FilterOperators,
  PredicateValue,
  QueryPredicate,
  SortSpec,
} from '../@types/query-predicate.js'
import type { BylineLogger } from '../lib/logger.js'

// Internal aliases — `parse-where` was originally written against the
// client's `WhereClause` / `WhereValue` types, now back-compat aliases
// for `QueryPredicate` / `PredicateValue`. Keeping the names lets the
// existing function bodies stay unchanged.
type WhereClause = QueryPredicate
type WhereValue = PredicateValue

// ---------------------------------------------------------------------------
// Document-level reserved keys
// ---------------------------------------------------------------------------

/** Where clause keys that map to document-level columns, not EAV stores. */
const DOCUMENT_LEVEL_KEYS = new Set(['status', 'path', 'query', 'id'])

// ---------------------------------------------------------------------------
// Parse context
// ---------------------------------------------------------------------------

/**
 * Optional context used to resolve cross-collection relation filters.
 *
 * When the `where` clause traverses a relation field with a nested
 * sub-clause (e.g. `{ category: { path: 'news' } }`), the parser needs
 * (a) the target collection's definition to resolve nested field types
 * and (b) the target collection's DB row id to emit the adapter-facing
 * `RelationFilter.targetCollectionId`.
 *
 * When `ctx` is omitted, nested relation sub-clauses are silently
 * skipped — bare-value or operator-object values on relation fields
 * still produce ordinary `$eq`-style filters against
 * `store_relation.target_document_id`.
 */
export interface ParseContext {
  /** All registered collection definitions. */
  collections: readonly CollectionDefinition[]
  /** Resolve a collection path → DB row id. */
  resolveCollectionId: (path: string) => Promise<string>
  /**
   * Optional logger. When provided, dropped nested relation sub-clauses
   * (unknown target collection, misconfigured relation field) emit a
   * `debug` line so a regression is observable. Safe to omit.
   */
  logger?: BylineLogger
}

// ---------------------------------------------------------------------------
// Parsed result
// ---------------------------------------------------------------------------

export interface ParsedWhere {
  /** Filter on document_versions.status (exact match). */
  status?: string
  /** Text search query (for collection-configured search fields). */
  query?: string
  /**
   * Filter on a document's `path` (resolved against `byline_document_paths`
   * via the locale priority chain) with an operator.
   */
  pathFilter?: { operator: FieldFilterOperator; value: string }
  /**
   * Adapter-facing filter list: ordinary field filters and cross-collection
   * relation filters, intermixed. Consumed by
   * `IDocumentQueries.findDocuments({ filters })`.
   */
  filters: DocumentFilter[]
}

/**
 * How a caller's `where` and `sort` are validated. `strict` refuses input
 * the parser cannot honour; without it such input is dropped, which is the
 * permissive behaviour of earlier releases. Security predicates from
 * `beforeRead` have their own rule set and do not use this option.
 */
/** How client reads validate a caller's `where` and `sort`. */
export type QueryValidationMode = 'permissive' | 'strict'

interface QueryValidationOptions {
  strict?: boolean
}

export interface ParsedSort {
  /** Field-level sort descriptor (when sorting by a collection field). */
  fieldSort?: FieldSort & { localized: boolean }
  /** Document-level sort column (when sorting by created_at, updated_at, path). */
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
}

// ---------------------------------------------------------------------------
// Document-level sort columns
// ---------------------------------------------------------------------------

// The list lives in `document-sort-columns.ts`, shared with validation, the
// host and the storage adapters.

// ---------------------------------------------------------------------------
// Parse functions
// ---------------------------------------------------------------------------

/**
 * Parse a client API `where` clause into document-level conditions and
 * adapter-facing DocumentFilter descriptors. When `ctx` is provided,
 * nested relation sub-clauses (e.g. `{ category: { path: 'news' } }`)
 * are resolved into `RelationFilter` entries; otherwise only
 * direct/operator predicates against the relation's own
 * `target_document_id` are emitted.
 *
 * Reserved-key rules inside a nested sub-clause: `status` and `path`
 * downshift to `DocumentColumnFilter` entries against the target
 * version's `document_versions` columns (the adapter wires these to
 * `td${depth}.status` / `td${depth}.path` via the inner relation scope);
 * `query` is dropped with a debug log because text search has no
 * sensible composition through a relation hop.
 */
export async function parseWhere(
  where: WhereClause | undefined,
  definition: CollectionDefinition,
  ctx?: ParseContext,
  options: QueryValidationOptions = {}
): Promise<ParsedWhere> {
  return parseWhereInternal(where, definition, ctx, {
    isNested: false,
    inCombinator: false,
    strict: options.strict === true,
  })
}

/**
 * Compile a predicate wholly to adapter `DocumentFilter`s. Unlike
 * `parseWhere`, top-level `status` and `path` are emitted as document-column
 * filters rather than scalar list-query options. This is the form used by
 * `beforeRead` on detail, populate, count, and tree reads.
 */
export async function parsePredicateFilters(
  where: QueryPredicate | undefined,
  definition: CollectionDefinition,
  ctx?: ParseContext,
  options: { strict?: boolean } = {}
): Promise<DocumentFilter[]> {
  if (options.strict) {
    await validateSecurityPredicate(where, definition, ctx)
  }
  const parsed = await parseWhereInternal(where, definition, ctx, {
    isNested: false,
    inCombinator: true,
    strict: false,
  })
  return parsed.filters
}

const FILTER_OPERATORS = new Set([
  '$eq',
  '$ne',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$contains',
  '$in',
  '$nin',
])

const DOCUMENT_COLUMN_OPERATORS: Record<'status' | 'path' | 'id', ReadonlySet<string>> = {
  status: new Set(['$eq', '$ne', '$in', '$nin']),
  path: new Set(['$eq', '$ne', '$contains', '$in', '$nin']),
  id: new Set(['$eq', '$ne', '$in', '$nin']),
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Fail-closed validation used only for security predicates from hooks. */
async function validateSecurityPredicate(
  predicate: QueryPredicate | undefined,
  definition: CollectionDefinition,
  ctx: ParseContext | undefined,
  allowEmpty = false
): Promise<void> {
  if (predicate == null || typeof predicate !== 'object' || Array.isArray(predicate)) {
    throw invalidSecurityPredicate(definition.path, 'predicate must be an object')
  }
  const entries = Object.entries(predicate).filter(([, value]) => value !== undefined)
  if (entries.length === 0 && !allowEmpty) {
    throw invalidSecurityPredicate(definition.path, 'predicate must contain at least one clause')
  }

  for (const [key, value] of entries) {
    if (key === '$and' || key === '$or') {
      if (!Array.isArray(value) || value.length === 0) {
        throw invalidSecurityPredicate(definition.path, `${key} must be a non-empty array`)
      }
      for (const child of value) {
        await validateSecurityPredicate(child as QueryPredicate, definition, ctx)
      }
      continue
    }
    if (key === 'query') {
      throw invalidSecurityPredicate(
        definition.path,
        '`query` is not supported in beforeRead security predicates'
      )
    }
    if (key === 'status' || key === 'path' || key === 'id') {
      validateDocumentColumnPredicate(value, definition.path, key)
      continue
    }

    const field = definition.fields.find((candidate) => candidate.name === key)
    if (field == null) {
      throw invalidSecurityPredicate(definition.path, `unknown field '${key}'`)
    }

    if (field.type === 'relation' && (isQuantifierObject(value) || isPlainSubWhere(value))) {
      const targetPath = (field as { targetCollection?: string }).targetCollection
      const target = targetPath
        ? ctx?.collections.find((candidate) => candidate.path === targetPath)
        : null
      if (target == null) {
        throw invalidSecurityPredicate(
          definition.path,
          `cannot resolve target collection for relation field '${key}'`
        )
      }
      if (isQuantifierObject(value)) {
        for (const [quantifier, nested] of Object.entries(value)) {
          await validateSecurityPredicate(
            nested as QueryPredicate,
            target,
            ctx,
            quantifier === '$none'
          )
        }
      } else {
        await validateSecurityPredicate(value as QueryPredicate, target, ctx)
      }
      continue
    }

    if (fieldTypeToStore[field.type] == null) {
      throw invalidSecurityPredicate(
        definition.path,
        `field '${key}' cannot be used as a predicate`
      )
    }
    validateSecurityOperator(value, definition.path, key)
  }
}

function validateDocumentColumnPredicate(
  value: unknown,
  collectionPath: string,
  column: 'status' | 'path' | 'id'
): void {
  validateSecurityOperator(value, collectionPath, column)
  for (const parsed of normaliseToOperators(value as WhereValue, collectionPath, column)) {
    validateDocumentColumnOperator(parsed, collectionPath, column)
  }
}

function validateDocumentColumnOperator(
  parsed: NormalisedOperator,
  collectionPath: string,
  column: 'status' | 'path' | 'id'
): void {
  if (!DOCUMENT_COLUMN_OPERATORS[column].has(parsed.operator)) {
    throw invalidSecurityPredicate(
      collectionPath,
      `operator '${parsed.operator}' is not supported for '${column}'`
    )
  }

  const values = Array.isArray(parsed.value) ? parsed.value : [parsed.value]
  if ((parsed.operator === '$in' || parsed.operator === '$nin') && !Array.isArray(parsed.value)) {
    throw invalidSecurityPredicate(
      collectionPath,
      `${parsed.operator} for '${column}' requires an array`
    )
  }
  if (parsed.operator !== '$in' && parsed.operator !== '$nin' && Array.isArray(parsed.value)) {
    throw invalidSecurityPredicate(
      collectionPath,
      `${parsed.operator} for '${column}' requires a string`
    )
  }
  if (values.some((item) => typeof item !== 'string')) {
    throw invalidSecurityPredicate(
      collectionPath,
      `predicate for '${column}' requires string values`
    )
  }
  if (column === 'id' && values.some((item) => !UUID_RE.test(item as string))) {
    throw invalidSecurityPredicate(
      collectionPath,
      `predicate for 'id' requires UUID values; use { id: { $in: [] } } to deny all rows`
    )
  }
}

function validateSecurityOperator(value: unknown, collectionPath: string, fieldName: string): void {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw invalidSecurityPredicate(collectionPath, `invalid predicate for '${fieldName}'`)
  }
  const entries = Object.entries(value)
  if (entries.length === 0 || entries.some(([operator]) => !FILTER_OPERATORS.has(operator))) {
    throw invalidSecurityPredicate(
      collectionPath,
      `predicate for '${fieldName}' must contain only supported operators`
    )
  }
  // Every operator in the object applies (ANDed), so every one is checked.
  for (const [operator, operand] of entries) {
    if ((operator === '$in' || operator === '$nin') && !Array.isArray(operand)) {
      throw invalidSecurityPredicate(
        collectionPath,
        `${operator} for '${fieldName}' requires an array`
      )
    }
    if (operator === '$contains' && typeof operand !== 'string') {
      throw invalidSecurityPredicate(
        collectionPath,
        `$contains for '${fieldName}' requires a string`
      )
    }
    if (operand === undefined) {
      throw invalidSecurityPredicate(collectionPath, `operator for '${fieldName}' requires a value`)
    }
  }
}

function invalidSecurityPredicate(collectionPath: string, reason: string) {
  return ERR_VALIDATION({
    message: `invalid beforeRead predicate for '${collectionPath}': ${reason}`,
    details: { collectionPath, reason },
  })
}

/**
 * Combine a `beforeRead` hook predicate with a caller-supplied where
 * clause using implicit AND. Returns whichever side is non-empty, or
 * wraps both in `$and` when both are present.
 *
 * Defined at the predicate level (rather than merging two `ParsedWhere`
 * outputs) so the result still flows through `parseWhere` once — there
 * is one normalisation pass and one place where reserved keys, relation
 * lookups, and combinator flattening happen. `null` is treated the same
 * as `undefined` (the cache value `null` records "hook ran and applied
 * no scoping").
 */
export function mergePredicates(
  hookPredicate: QueryPredicate | null | undefined,
  userWhere: WhereClause | undefined
): WhereClause | undefined {
  if (!hookPredicate && !userWhere) return undefined
  if (!hookPredicate) return userWhere
  if (!userWhere) return hookPredicate
  return { $and: [hookPredicate, userWhere] }
}

/**
 * Recursion entry point. `isNested: true` rewires the document-level
 * reserved keys: `status` / `path` downshift to `DocumentColumnFilter`
 * entries against the target version's columns (the adapter resolves
 * those via the inner relation scope, e.g. `td${depth}.status`); `query`
 * is dropped with a debug log because text search has no sensible
 * composition through a relation hop. Reserved keys still take precedence
 * over field lookups — a target collection that happens to declare a
 * `path` or `status` field will not see those clauses resolve as field
 * filters; rename the offending field if that conflict matters.
 */
async function parseWhereInternal(
  where: WhereClause | undefined,
  definition: CollectionDefinition,
  ctx: ParseContext | undefined,
  { isNested, inCombinator, strict }: { isNested: boolean; inCombinator: boolean; strict: boolean }
): Promise<ParsedWhere> {
  const result: ParsedWhere = { filters: [] }

  // A clause the parser cannot honour. Permissive mode drops it, which is
  // the long-standing behaviour; strict mode refuses the query, because a
  // dropped clause widens the result without telling the caller.
  const unsupported = (reason: string): void => {
    if (strict) throw invalidWhere(definition.path, reason)
  }

  if (!where) return result

  for (const [key, rawValue] of Object.entries(where)) {
    // The shared `QueryPredicate` index signature includes `undefined` so it
    // can coexist with the optional `$and` / `$or` combinator properties;
    // skip explicit-undefined entries up front so the rest of this loop can
    // assume a concrete value.
    if (rawValue === undefined) continue

    // --- Boolean combinators ---------------------------------------------
    // `$and` / `$or` carry an array of child predicates. Each child is
    // parsed in its own scope (an `$or` child is itself an implicit AND of
    // its keys); the resulting `DocumentFilter[]` is wrapped in a
    // CombinatorFilter and added to the outer filter list.
    //
    // Top-level `$and` is structurally redundant with the implicit AND
    // across `result.filters`, so we flatten it: parse each child and
    // splice its filters in. The combinator only earns its keep when
    // nested under `$or` (or vice versa). Document-level reserved-key
    // results (status / query / pathFilter) inside combinators are
    // intentionally dropped — they don't compose with OR semantics and
    // belong at the top level of the where clause.
    if (key === '$and' || key === '$or') {
      if (!Array.isArray(rawValue)) {
        throw invalidWhere(definition.path, `${key} must be an array of predicates`)
      }

      const childFilters: DocumentFilter[][] = []
      for (const child of rawValue as QueryPredicate[]) {
        // Children parse with `inCombinator: true` so reserved keys
        // (`status`, `path`) become `DocumentColumnFilter` predicates
        // rather than being intercepted as top-level scalar parameters
        // — they need to compose with the combinator's OR/AND, which
        // the top-level scalar form cannot do.
        const childParsed = await parseWhereInternal(child, definition, ctx, {
          isNested,
          inCombinator: true,
          strict,
        })
        childFilters.push(childParsed.filters)
      }
      if (key === '$or') {
        if (childFilters.length === 0) unsupported('$or must contain at least one predicate')
        if (childFilters.some((group) => group.length === 0)) {
          unsupported('a $or child predicate contains no clause')
        }
      }

      if (key === '$and') {
        // Flatten: AND over [[a, b], [c]] becomes [a, b, c] at the outer
        // level since the outer scope is itself implicit-AND.
        for (const group of childFilters) result.filters.push(...group)
      } else {
        // `$or`: each child group is itself implicit-AND, so wrap each
        // group in an inner `and` combinator (when it has more than one
        // filter) and emit a single outer `or` combinator over the lot.
        // Empty child groups (parsed to nothing) are skipped — keeping
        // them would change semantics ("OR with always-true").
        const orChildren: DocumentFilter[] = []
        for (const group of childFilters) {
          if (group.length === 0) continue
          if (group.length === 1) {
            orChildren.push(group[0]!)
          } else {
            orChildren.push({ kind: 'and', children: group } satisfies CombinatorFilter)
          }
        }
        if (orChildren.length > 0) {
          result.filters.push({ kind: 'or', children: orChildren } satisfies CombinatorFilter)
        }
      }
      continue
    }

    // --- Document-level reserved keys --------------------------------------
    // `status` / `path` / `query` are reserved on every collection — they
    // never resolve to a field of the same name (no field-shadow exception),
    // mirroring the consumer-intuitive rule that these names refer to the
    // document version's metadata columns.
    //
    // Where they compile depends on scope:
    //
    //   • Top level (not nested in a relation, not inside a combinator):
    //     map to direct adapter scalar parameters
    //     (`ParsedWhere.status` / `query` / `pathFilter`) which compile to
    //     the outermost WHERE clause.
    //
    //   • Inside a combinator, OR inside a relation sub-clause: the scalar-
    //     parameter mapping no longer composes (the predicate needs to OR
    //     with siblings, or anchor against the *target's* doc version), so
    //     `status` / `path` downshift to a `DocumentColumnFilter`. The SQL
    //     compiler reads `outerScope.status` / `outerScope.path`, which the
    //     adapter rewires per-scope (`d.path` at the top level,
    //     `td${depth}.path` inside a relation hop).
    //
    //   • `query` is dropped with a debug log in both downshift cases —
    //     text search has no sensible OR-composing form, and a per-target
    //     EXISTS over `store_text` is intentionally deferred.
    if (key === 'status') {
      // A bare string at the top level keeps the scalar `status` form. An
      // operator object takes the `DocumentColumnFilter` form at any scope.
      if (isNested || inCombinator || typeof rawValue !== 'string') {
        for (const parsed of normaliseToOperators(rawValue, definition.path, key)) {
          result.filters.push({
            kind: 'docColumn',
            column: 'status',
            operator: parsed.operator,
            value: stringifyDocumentColumnValue(parsed.value),
          } satisfies DocumentColumnFilter)
        }
        continue
      }
      result.status = rawValue
      continue
    }

    if (key === 'query') {
      if (isNested) {
        unsupported('`query` cannot be used inside a relation sub-clause')
        ctx?.logger?.debug(
          { collection: definition.path },
          'parse-where: dropping `query` inside a relation sub-clause — text search does not compose through a relation hop'
        )
        continue
      }
      if (inCombinator) {
        unsupported('`query` cannot be used inside $and or $or')
        ctx?.logger?.debug(
          { collection: definition.path },
          'parse-where: dropping `query` inside a combinator — text search does not compose with OR/AND'
        )
        continue
      }
      if (typeof rawValue === 'string') {
        result.query = rawValue
      } else {
        unsupported('`query` must be a string')
      }
      continue
    }

    if (key === 'path') {
      const operators = normaliseToOperators(rawValue, definition.path, key)
      // `pathFilter` holds one operator and a string value. Several
      // operators on a top-level `path`, and an operator with an array
      // operand (`$in` / `$nin`), take the `DocumentColumnFilter` form
      // instead, which the adapter resolves against the top-level scope just
      // as well. Stringifying an array for `pathFilter` would join it into
      // one value.
      if (
        isNested ||
        inCombinator ||
        operators.length > 1 ||
        operators.some((parsed) => Array.isArray(parsed.value))
      ) {
        for (const parsed of operators) {
          result.filters.push({
            kind: 'docColumn',
            column: 'path',
            operator: parsed.operator,
            value: stringifyDocumentColumnValue(parsed.value),
          } satisfies DocumentColumnFilter)
        }
        continue
      }
      const [parsed] = operators
      if (parsed) {
        result.pathFilter = {
          operator: parsed.operator,
          value: String(parsed.value),
        }
      }
      continue
    }

    // `id` always downshifts to a `DocumentColumnFilter` — no top-level
    // scalar form. Unlike `status` (single equality, used in many non-filter
    // call sites) and `path` (needs the `pathProjection` join), `id` is a
    // plain column on the current-documents view comparable directly at any
    // scope. Unifying all three scopes through the same downshift keeps the
    // surface area small. Note: the value is passed through verbatim — we
    // don't `String(...)` it the way status/path do, because the headline
    // use case is `$in` / `$nin` carrying an array of document ids.
    if (key === 'id') {
      for (const parsed of normaliseToOperators(rawValue, definition.path, key)) {
        result.filters.push({
          kind: 'docColumn',
          column: 'id',
          operator: parsed.operator,
          value: parsed.value,
        } satisfies DocumentColumnFilter)
      }
      continue
    }

    // --- Field-level keys --------------------------------------------------
    const field = definition.fields.find((f) => f.name === key)
    if (!field) {
      // Unknown field. Permissive mode skips it silently.
      unsupported(`unknown field '${key}'`)
      continue
    }

    // Relation field with a quantifier object (`$some` / `$every` / `$none`)
    // or a plain-object sub-clause → cross-collection filter(s).
    //
    //   - `{ gallery: { $some: { … } } }` — explicit quantifier(s) over the
    //     relation's target set; multiple quantifier keys AND together.
    //   - `{ category: { path: 'news' } }` — a plain object with no
    //     $-prefixed top-level keys is unambiguously a nested where,
    //     shorthand for `$some`.
    //
    // Anything else (bare value, operator object) stays in the ordinary
    // field-filter path below and matches the relation's
    // target_document_id column directly.
    if (field.type === 'relation' && (isQuantifierObject(rawValue) || isPlainSubWhere(rawValue))) {
      if (!ctx) {
        // No way to resolve the target without a ParseContext. Direct
        // callers of `parseWhere` (tests, tooling) can legitimately hit
        // this path; CollectionHandle always provides one.
        unsupported(`relation sub-clause on '${key}' needs a parse context`)
        continue
      }

      const relation = field as { targetCollection?: string; hasMany?: boolean }
      const targetPath = relation.targetCollection
      if (!targetPath) {
        unsupported(`relation field '${key}' has no target collection`)
        ctx.logger?.debug(
          { fieldName: key, collection: definition.path },
          'parse-where: dropping nested relation sub-clause — relation field has no targetCollection'
        )
        continue
      }

      const targetDef = ctx.collections.find((c) => c.path === targetPath)
      if (!targetDef) {
        unsupported(`target collection '${targetPath}' of '${key}' is not registered`)
        ctx.logger?.debug(
          { fieldName: key, targetPath, collection: definition.path },
          'parse-where: dropping nested relation sub-clause — target collection not registered'
        )
        continue
      }

      const targetCollectionId = await ctx.resolveCollectionId(targetPath)

      // Normalise both forms to a list of (quantifier, sub-where) pairs —
      // the plain sub-where is shorthand for a single `$some`.
      const quantified: Array<{ quantifier: 'some' | 'every' | 'none'; sub: WhereClause }> =
        isQuantifierObject(rawValue)
          ? Object.entries(rawValue).map(([qKey, sub]) => ({
              quantifier: qKey.slice(1) as 'some' | 'every' | 'none',
              sub: sub as WhereClause,
            }))
          : [{ quantifier: 'some', sub: rawValue as WhereClause }]

      for (const { quantifier, sub } of quantified) {
        const nested = await parseWhereInternal(sub, targetDef, ctx, {
          isNested: true,
          inCombinator: false,
          strict,
        })

        // Splice nested filters straight in. The nested parse runs with
        // `isNested: true`, which promotes `status` / `path` into
        // `DocumentColumnFilter` entries the adapter resolves against the
        // target version's columns (`td${depth}.status` / `td${depth}.path`)
        // via the inner relation scope. `query` is dropped one level up.
        // `hasMany: false` / `quantifier: 'some'` are the adapter defaults —
        // omit them so the plain single-relation filter shape is unchanged.
        result.filters.push({
          kind: 'relation',
          fieldName: key,
          targetCollectionId,
          nested: nested.filters,
          ...(relation.hasMany === true ? { hasMany: true } : {}),
          ...(quantifier === 'some' ? {} : { quantifier }),
        } satisfies RelationFilter)
      }
      continue
    }

    const storeInfo = fieldTypeToStore[field.type]
    if (!storeInfo) {
      // Structure fields can't be filtered directly.
      unsupported(`field '${key}' cannot be used as a filter`)
      continue
    }

    for (const parsed of normaliseToOperators(rawValue, definition.path, key)) {
      result.filters.push({
        kind: 'field',
        fieldName: key,
        storeType: storeInfo.storeType,
        valueColumn: storeInfo.valueColumn,
        operator: parsed.operator,
        value: parsed.value,
        // Always explicit: an omitted flag selects the adapters' legacy arms.
        localized: isLocalized(field),
      } satisfies FieldFilter)
    }
  }

  return result
}

/**
 * Parse a client API `sort` spec into either a field-level sort descriptor
 * or a document-level order column.
 *
 * In permissive mode, the default, only the first key is used and a key the
 * collection cannot sort by falls back to creation order. In strict mode
 * those cases throw `ERR_VALIDATION`.
 */
export function parseSort(
  sort: SortSpec | undefined,
  definition: CollectionDefinition,
  options: QueryValidationOptions = {}
): ParsedSort {
  const fallback: ParsedSort = { orderBy: 'created_at', orderDirection: 'desc' }
  const unsupported = (reason: string): ParsedSort => {
    if (options.strict === true) throw invalidSort(definition.path, reason)
    return fallback
  }

  if (!sort) return fallback

  const entries = Object.entries(sort)
  if (entries.length === 0) return fallback
  if (entries.length > 1 && options.strict === true) {
    throw invalidSort(
      definition.path,
      `sort accepts one key; received ${entries.map(([name]) => `'${name}'`).join(', ')}`
    )
  }

  const [fieldName, direction] = entries[0]!
  if (options.strict === true && direction !== 'asc' && direction !== 'desc') {
    throw invalidSort(definition.path, `direction for '${fieldName}' must be 'asc' or 'desc'`)
  }

  // Check if it's a document-level column
  const docColumn = Object.hasOwn(DOCUMENT_SORT_COLUMNS, fieldName)
    ? DOCUMENT_SORT_COLUMNS[fieldName]
    : undefined
  if (docColumn) {
    // `path` is a known name that storage cannot order by.
    if (options.strict === true && resolveStorageSortColumn(docColumn) !== docColumn) {
      throw invalidSort(definition.path, `documents cannot be sorted by '${fieldName}'`)
    }
    return { orderBy: docColumn, orderDirection: direction }
  }

  // Check if it's a collection field
  const field = definition.fields.find((f) => f.name === fieldName)
  if (!field) return unsupported(`unknown field '${fieldName}'`)

  const storeInfo = fieldTypeToStore[field.type]
  if (!storeInfo) return unsupported(`field '${fieldName}' cannot be sorted`)

  return {
    fieldSort: {
      fieldName,
      storeType: storeInfo.storeType,
      valueColumn: storeInfo.valueColumn,
      direction,
      localized: isLocalized(field),
    },
  }
}

/**
 * Whether the collection can sort by this name: a sortable document column
 * or a top-level field with a value store. A host uses this to discard a
 * sort taken from a URL before it reaches a read.
 */
export function isSortableName(definition: CollectionDefinition, name: string): boolean {
  try {
    parseSort({ [name]: 'asc' }, definition, { strict: true })
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * The field's current `localized` declaration as an explicit boolean. Filters
 * and sorts carry it so the adapter matches the rows reconstruction displays
 * after the flag is toggled (spec 4.4).
 */
function isLocalized(field: CollectionDefinition['fields'][number]): boolean {
  return (field as { localized?: boolean }).localized === true
}

interface NormalisedOperator {
  operator: FieldFilterOperator
  value: string | number | boolean | null | Array<string | number>
}

/**
 * Predicate-level combinator keys. These are `$`-prefixed but, unlike
 * operator keys (`$eq`, `$ne`, …), they are valid inside a "plain
 * sub-where" because their value is a list of nested predicates rather
 * than a comparison value.
 */
const COMBINATOR_KEYS = new Set(['$and', '$or'])

/**
 * Relation quantifier keys (`{ gallery: { $some: { … } } }`). Only
 * meaningful on relation fields; each key's value is a nested sub-where
 * evaluated against the relation's targets.
 */
const QUANTIFIER_KEYS = new Set(['$some', '$every', '$none'])

/**
 * A quantifier object is a non-null, non-array object whose keys are *all*
 * quantifier keys (`$some` / `$every` / `$none`), each carrying a nested
 * sub-where object (empty allowed — `$none: {}` means "no targets at all").
 * Mixing quantifier keys with field names or operators is not a recognised
 * shape and falls through to the ordinary operator path (which rejects it).
 */
function isQuantifierObject(raw: unknown): raw is Record<string, Record<string, unknown>> {
  if (raw === null || typeof raw !== 'object') return false
  if (Array.isArray(raw)) return false
  const keys = Object.keys(raw as Record<string, unknown>)
  if (keys.length === 0) return false
  for (const k of keys) {
    if (!QUANTIFIER_KEYS.has(k)) return false
    const v = (raw as Record<string, unknown>)[k]
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  }
  return true
}

/**
 * A "plain sub-where" is a non-null, non-array object whose top-level keys
 * are field names or predicate-level combinators (`$and` / `$or`) — but
 * **not** comparison-operator keys (`$eq`, `$ne`, …). Used to disambiguate
 * `{ category: { path: 'news' } }` (nested where against the target) from
 * `{ category: { $eq: 'abc-id' } }` (operator object on the relation's own
 * `target_document_id`).
 */
function isPlainSubWhere(raw: unknown): raw is Record<string, unknown> {
  if (raw === null || typeof raw !== 'object') return false
  if (Array.isArray(raw)) return false
  const keys = Object.keys(raw as Record<string, unknown>)
  // An empty object is not a meaningful sub-where; treat as non-match
  // (ordinary field-filter path will then reject it via normaliseToOperators).
  if (keys.length === 0) return false
  for (const k of keys) {
    if (k.startsWith('$') && !COMBINATOR_KEYS.has(k)) return false
  }
  return true
}

/**
 * Normalise a WhereValue (bare value or operator object) into a list of
 * operator + value pairs. Every operator in an operator object applies, so
 * `{ $gte: 10, $lte: 20 }` yields two pairs that the caller ANDs together.
 * Operators whose value is `undefined` are skipped, matching how the parser
 * skips `undefined` keys. An object with no operators left, or with an
 * unknown operator, is a validation error rather than a dropped filter.
 */
function normaliseToOperators(
  raw: WhereValue,
  collectionPath: string,
  key: string
): NormalisedOperator[] {
  // Bare value → $eq
  if (
    raw === null ||
    typeof raw === 'string' ||
    typeof raw === 'number' ||
    typeof raw === 'boolean'
  ) {
    return [{ operator: '$eq', value: raw }]
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalidWhere(collectionPath, `invalid value for '${key}'`)
  }

  // Operator object. Names are checked before `undefined` operands are
  // skipped, so an unknown operator throws even when its value is missing.
  const entries = Object.entries(raw as FilterOperators) as [string, unknown][]
  for (const [op] of entries) {
    if (!FILTER_OPERATORS.has(op)) {
      throw invalidWhere(collectionPath, `unknown operator '${op}' for '${key}'`)
    }
  }

  const operatorEntries = entries.filter(([, val]) => val !== undefined)
  if (operatorEntries.length === 0) {
    throw invalidWhere(collectionPath, `operator object for '${key}' is empty`)
  }

  return operatorEntries.map(([op, val]) => ({
    operator: op as FieldFilterOperator,
    value: val as NormalisedOperator['value'],
  }))
}

function invalidSort(collectionPath: string, reason: string) {
  return ERR_VALIDATION({
    message: `invalid sort for '${collectionPath}': ${reason}`,
    details: { collectionPath, reason },
  })
}

function invalidWhere(collectionPath: string, reason: string) {
  return ERR_VALIDATION({
    message: `invalid where clause for '${collectionPath}': ${reason}`,
    details: { collectionPath, reason },
  })
}

function stringifyDocumentColumnValue(
  value: NormalisedOperator['value']
): NormalisedOperator['value'] {
  if (value === null) return null
  return Array.isArray(value) ? value.map(String) : String(value)
}

/** Exported for testing. */
export { DOCUMENT_LEVEL_KEYS, DOCUMENT_SORT_COLUMNS }
