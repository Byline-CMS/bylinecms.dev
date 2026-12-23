/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { ERR_UNAUTHENTICATED, type RequestContext } from '@byline/auth'
import type {
  BylineLogger,
  CollectionDefinition,
  CollectionRegistry,
  IDbAdapter,
  IStorageProvider,
  QueryValidationMode,
  RichTextPopulateFn,
  RichTextToTextFn,
  SearchProvider,
  SlugifierFn,
} from '@byline/core'
import { ERR_NOT_FOUND, ERR_VALIDATION, getLogger, isSingleton } from '@byline/core'

import { CollectionHandle } from './collection-handle.js'
import { zoneSearch } from './search.js'
import { SingletonHandle } from './singleton-handle.js'
import type { RegisteredCollections, RegisteredSingletons } from './register.js'
import type { BylineClientConfig, ClientSearchResults, ZoneSearchOptions } from './types.js'

/**
 * Resolve a logger for the client in priority order:
 *   1. explicit `config.logger`
 *   2. `getLogger()` if `initBylineCore()` registered one
 *   3. silent no-op fallback
 *
 * The silent fallback is deliberate: `@byline/client` is also the path
 * by which migration scripts, seeders, and one-off tests talk to the
 * storage layer, and those contexts don't run `initBylineCore()`.
 * Throwing here (or logging a warning every time) would force every
 * such script to register a logger they don't care about. Fully-wired
 * runtimes still get the real logger via step 2; callers that want
 * loud logging in a script just pass `config.logger` explicitly.
 */
function resolveLogger(provided: BylineLogger | undefined): BylineLogger {
  if (provided) return provided
  try {
    return getLogger()
  } catch {
    return silentLogger
  }
}

const noop = () => {}
const silentLogger: BylineLogger = {
  log: noop,
  fatal: noop,
  error: noop,
  warn: noop,
  info: noop,
  debug: noop,
  trace: noop,
  silent: noop,
}

/**
 * The main Byline client instance. Holds the database adapter, collection
 * definitions, and optional storage provider. Use `collection(path)` to get
 * a scoped handle for querying and mutating documents.
 */
export class BylineClient<
  TCollections extends CollectionRegistry = RegisteredCollections,
  TSingletons extends CollectionRegistry = RegisteredSingletons,
> {
  readonly db: IDbAdapter
  readonly collections: readonly CollectionDefinition[]
  readonly storage: IStorageProvider | undefined
  readonly logger: BylineLogger
  readonly defaultLocale: string
  readonly slugifier: SlugifierFn | undefined
  /** How `find`, `findOne` and `findForEdit` validate `where` and `sort`. */
  readonly queryValidation: QueryValidationMode
  readonly richTextPopulate: RichTextPopulateFn | undefined
  /**
   * The registered `SearchProvider` (`ServerConfig.search`), if any.
   * Renamed from `search` when the cross-collection `search()` *method*
   * landed — the method is the query surface, this is the driver.
   */
  readonly searchProvider: SearchProvider | undefined
  readonly richTextToText: RichTextToTextFn | undefined
  readonly contentLocales: string[]

  /** Cache: collection path → database row id + schema version. */
  private collectionRecordCache = new Map<string, { id: string; version: number }>()

  /** The raw `requestContext` config value, stored for per-call resolution. */
  private readonly requestContextSource:
    | RequestContext
    | (() => RequestContext | Promise<RequestContext>)
    | undefined

  constructor(config: BylineClientConfig) {
    // Accept the disaggregated form (`db` / `collections` / `storage` /
    // `slugifier` / `defaultLocale`) or the `config` shorthand (a resolved
    // `ServerConfig`). Disaggregated props win when both are provided so
    // tests and migrations can substitute individual pieces.
    const fromConfig = config.config
    const db = config.db ?? fromConfig?.db
    const collections = config.collections ?? fromConfig?.collections
    if (!db) {
      throw new Error('BylineClient requires `db` (or a `config` containing `db`).')
    }
    if (!collections) {
      throw new Error(
        'BylineClient requires `collections` (or a `config` containing `collections`).'
      )
    }

    this.db = db
    this.collections = collections
    this.storage = config.storage ?? fromConfig?.storage
    this.logger = resolveLogger(config.logger)
    this.defaultLocale = config.defaultLocale ?? fromConfig?.i18n?.content?.defaultLocale ?? 'en'
    this.slugifier = config.slugifier ?? fromConfig?.slugifier
    this.queryValidation = config.queryValidation ?? fromConfig?.queryValidation ?? 'permissive'
    this.richTextPopulate =
      config.richTextPopulate ?? fromConfig?.fields?.richText?.populate ?? undefined
    this.searchProvider = config.search ?? fromConfig?.search ?? undefined
    this.richTextToText = config.richTextToText ?? fromConfig?.fields?.richText?.toText ?? undefined
    this.contentLocales = config.contentLocales ??
      fromConfig?.i18n?.content?.locales ?? [this.defaultLocale]
    this.requestContextSource = config.requestContext
  }

  /**
   * Resolve the current `RequestContext`, awaiting the factory form when
   * configured. Throws `ERR_UNAUTHENTICATED` when no context is
   * configured — every read and write on the client requires one.
   */
  async resolveRequestContext(): Promise<RequestContext> {
    const source = this.requestContextSource
    if (source == null) {
      throw ERR_UNAUTHENTICATED({
        message:
          'no requestContext configured on BylineClient. Pass createSuperAdminContext() ' +
          'from @byline/auth for scripts/tests, or supply a factory that returns a ' +
          'session-derived context for each call.',
      })
    }
    if (typeof source === 'function') {
      return await source()
    }
    return source
  }

  /**
   * Cross-collection (zone) search — heterogeneous hits ranked together
   * across every collection indexed into the named zone. Collections the
   * actor cannot `read` are excluded; `beforeRead` row scoping applies per
   * collection; `hydrate: true` attaches a shaped `ClientDocument` per hit.
   * A public search (the default `status: 'published'`) also re-checks each
   * hit's locale against the advertised-locale policy. The provider `total`
   * and facets pass through unless an actor-specific restriction applies
   * (unreadable members or `beforeRead` scoping), as `CollectionHandle.search()`
   * does.
   * For homogeneous, single-collection search use
   * `client.collection(path).search()`.
   */
  async search(options: ZoneSearchOptions): Promise<ClientSearchResults> {
    return zoneSearch(this, options)
  }

  /**
   * Get a handle scoped to a single collection. All subsequent read/write
   * operations on the handle are performed against this collection.
   */
  collection<TPath extends keyof TCollections & string>(
    path: TPath
  ): CollectionHandle<TCollections[TPath]> {
    const definition = this.collections.find((c) => c.path === path)
    if (!definition) {
      throw ERR_NOT_FOUND({
        message: `Collection not found: '${path}'`,
        details: {
          collectionPath: path,
          available: this.collections
            .filter((definition) => !isSingleton(definition))
            .map((c) => c.path),
        },
      })
    }
    if (isSingleton(definition)) {
      throw ERR_VALIDATION({
        message: `'${path}' is a singleton; use client.singleton('${path}')`,
        details: { path, actualKind: 'singleton', expectedKind: 'collection' },
      })
    }
    return new CollectionHandle<TCollections[TPath]>(this, definition)
  }

  /** Get the deliberately narrow, document-ID-free handle for a singleton slot. */
  singleton<TPath extends keyof TSingletons & string>(
    path: TPath
  ): SingletonHandle<TSingletons[TPath]> {
    const definition = this.collections.find((c) => c.path === path)
    if (!definition) {
      throw ERR_NOT_FOUND({
        message: `Singleton not found: '${path}'`,
        details: {
          singletonPath: path,
          available: this.collections.filter(isSingleton).map((c) => c.path),
        },
      })
    }
    if (!isSingleton(definition)) {
      throw ERR_VALIDATION({
        message: `'${path}' is a collection; use client.collection('${path}')`,
        details: { path, actualKind: 'collection', expectedKind: 'singleton' },
      })
    }
    return new SingletonHandle<TSingletons[TPath]>(this, definition)
  }

  /**
   * Resolve a collection path to its database row id and current schema
   * version. Cached for the lifetime of this client instance. The version
   * is required to stamp `documentVersions.collection_version` on writes.
   */
  async resolveCollectionRecord(path: string): Promise<{ id: string; version: number }> {
    const cached = this.collectionRecordCache.get(path)
    if (cached) return cached

    const row = await this.db.queries.collections.getCollectionByPath(path)
    if (!row) {
      throw ERR_NOT_FOUND({
        message: `Collection '${path}' not found in database`,
        details: { collectionPath: path },
      })
    }

    const record = { id: row.id as string, version: (row.version as number) ?? 1 }
    this.collectionRecordCache.set(path, record)
    return record
  }

  /**
   * Resolve a collection path to its database row ID. Convenience wrapper
   * over `resolveCollectionRecord` — reads still care only about the id.
   */
  async resolveCollectionId(path: string): Promise<string> {
    const { id } = await this.resolveCollectionRecord(path)
    return id
  }
}

/**
 * Create a new Byline client instance. Both registry generics default through
 * `Register`, so an app's generated collection and singleton types make the
 * returned client fully typed with no explicit generic.
 */
export function createBylineClient<
  TCollections extends CollectionRegistry = RegisteredCollections,
  TSingletons extends CollectionRegistry = RegisteredSingletons,
>(config: BylineClientConfig): BylineClient<TCollections, TSingletons> {
  return new BylineClient<TCollections, TSingletons>(config)
}
