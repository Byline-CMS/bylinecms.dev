/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type {
  PasskeyRequestProtection,
  PasswordSignInProtection,
  SessionProvider,
} from '@byline/auth'

import type { QueryValidationMode } from '../query/parse-where.js'
import type { RecurringTaskDefinition } from '../scheduler/types.js'
import type { SlugifierFn } from '../utils/slugify.js'
import type { FilenameSlugifierFn } from '../utils/slugify-filename.js'
import type {
  AdminResourceConfig,
  BlockAdminConfig,
  CollectionGroupDefinition,
} from './admin-types.js'
import type {
  CollectionDefinition,
  CollectionHooks,
  CollectionHooksLoader,
  SingletonHooks,
  SingletonHooksLoader,
  UploadHooks,
  UploadHooksLoader,
} from './collection-types.js'
import type { IDbAdapter } from './db-types.js'
import type {
  Field,
  RichTextEditorComponent,
  RichTextEmbedFn,
  RichTextPopulateFn,
  RichTextToMarkdownFn,
  RichTextToTextFn,
  SlotComponent,
} from './field-types.js'
import type { SearchProvider } from './search-types.js'
import type { IStorageProvider } from './storage-types.js'

export type DbAdapterFn = (args: { connectionString: string }) => IDbAdapter

/**
 * Resolved client-safe URL paths for Byline-owned routes. All paths may contain
 * multiple segments when their route trees remain separate.
 */
export interface RoutesConfig {
  readonly admin: string
  readonly api: string
  readonly signIn: string
}

/** Partial route values accepted at configuration boundaries. */
export interface RoutesConfigInput {
  admin?: string
  api?: string
  signIn?: string
}

/**
 * Common live configuration shared by the server and admin client. This is an
 * in-process runtime contract, not a JSON or transport representation.
 */
export interface BaseConfig {
  i18n: {
    admin: {
      defaultLocale: string
      locales: string[]
      /**
       * Optional display names for the admin language switcher. Each
       * entry pairs a permitted locale code with the label users see
       * in the menu — `Français` rather than the lowercase `français`
       * that CLDR's `Intl.DisplayNames` returns for romance languages.
       *
       * Hosts that omit this fall back to `Intl.DisplayNames` per
       * code; hosts that provide it for some codes still fall back
       * for the rest. Entries for codes outside `locales` are silently
       * ignored.
       */
      localeDefinitions?: ReadonlyArray<{ code: string; nativeName: string }>
    }
    content: {
      /**
       * The default **content** locale: the locale new documents are authored
       * in, and the locale served for a request that doesn't specify one.
       *
       * As of the source_locale work this is **no longer the per-document data
       * anchor.** Each document records its own `source_locale` at creation
       * (= this value at that moment) and rides it for the read fallback floor,
       * its path locale, and the completeness ledger — so changing this value
       * is safe for existing data: they keep reading against the locale they
       * were authored in. New documents created after the change anchor to the
       * new value. See docs/08-internationalization/index.md.
       *
       * (Switching this on a live system still needs the one-time
       * `backfillSourceLocales()` maintenance step to have stamped any rows
       * that predate the `source_locale` column.)
       */
      defaultLocale: string
      locales: string[]
      /**
       * Optional display names for the content locales a document can be
       * published in. Mirrors `admin.localeDefinitions`, but for the
       * *content* dimension rather than the admin chrome.
       *
       * Byline itself does not render these — the content-locale set has
       * no admin switcher. They exist so a host frontend can advertise
       * content languages (hreflang clusters, "read this in…" affordances,
       * sitemap alternates) with author-controlled labels — `Français`
       * rather than the lowercase `français` that CLDR's
       * `Intl.DisplayNames` returns for romance languages — read straight
       * off `getServerConfig().i18n.content.localeDefinitions` instead of
       * maintaining a parallel label map.
       *
       * Hosts that omit this can resolve labels per-code via
       * `Intl.DisplayNames`; hosts that provide it for some codes still
       * fall back for the rest. Entries for codes outside `locales` are
       * silently ignored.
       */
      localeDefinitions?: ReadonlyArray<{ code: string; nativeName: string }>
    }
    /**
     * Admin interface translation registry — a `TranslationBundle`
     * produced by `@byline/i18n`'s `mergeTranslations(...)`. Locale →
     * namespace → key → ICU MessageFormat-encoded string.
     *
     * Optional at the type level so `BaseConfig` stays loose for tests
     * and seed scripts; required at runtime via `validateTranslations`
     * whenever `admin.locales` is non-empty. See
     * `docs/08-internationalization/index.md` for the design.
     *
     * The shape is declared inline (rather than imported from
     * `@byline/i18n`) so `@byline/core` stays a leaf-ish package. The
     * `TranslationBundle` type from `@byline/i18n` is structurally
     * assignable to this slot.
     */
    translations?: TranslationBundleShape
  }
  collections: readonly CollectionDefinition[]
  /**
   * Client-safe admin, API, and sign-in route input. Registration applies
   * defaults and canonicalization before exposing the config to consumers.
   */
  routes?: RoutesConfigInput
}

/**
 * Inline structural shape for the admin translation registry. Kept here
 * (rather than imported from `@byline/i18n`) so `@byline/core` doesn't
 * take a runtime dep on the i18n package. `@byline/i18n`'s
 * `TranslationBundle` is structurally identical and assignable.
 */
export type TranslationBundleShape = Readonly<{
  [locale: string]: Readonly<{
    [namespace: string]: Readonly<{ [key: string]: string }>
  }>
}>

/**
 * Admin configuration. Extends BaseConfig with admin UI presentation
 * config (React components, formatters, column definitions, etc.).
 *
 * Used by `defineAdminConfig()` and consumed by admin UI routes.
 */
export interface AdminConfig extends BaseConfig {
  /** Admin UI configuration for collections and singleton resources (client-side only). */
  admin?: AdminResourceConfig[]

  /**
   * Ordered registry of dashboard resource groups. Array order is display
   * order. A collection or singleton joins a group through its admin config's
   * `group` property. The property name remains `collectionGroups` for
   * backwards compatibility.
   *
   * Omit entirely to keep the flat, ungrouped dashboard grid — this property is
   * purely additive and changes nothing when absent.
   *
   * Boot-validated by `validateAdminConfigs`: duplicate names, blank names or
   * labels, and references to undeclared names all throw.
   *
   * @see CollectionGroupDefinition
   */
  collectionGroups?: CollectionGroupDefinition[]

  /**
   * Admin UI configuration for blocks, keyed by `blockType` — the block-scoped
   * analogue of `admin`. Because blocks are shared across collections, an
   * entry applies wherever its block renders (any collection, any nesting).
   * Boot-validated against the blocks declared in `collections`.
   *
   * @see BlockAdminConfig
   */
  blockAdmin?: BlockAdminConfig[]
  /**
   * Installation-wide slugifier — the **client-side** copy, used by the
   * admin path-widget to render the live `path` preview (create-mode
   * placeholder and the "Regenerate" target) as the editor types.
   *
   * Must be the *same* pure, synchronous function registered on
   * `ServerConfig.slugifier`: the server derivation is authoritative, and a
   * divergent client copy would show a preview that disagrees with what is
   * persisted (and could let "Regenerate" overwrite a correct path). Falls
   * back to the default `slugify` from `@byline/core` when not set — so
   * installations that keep the default slugifier need not set this at all.
   *
   * Lives on `AdminConfig` because only the admin path widget consumes this
   * client-side copy. `ServerConfig` declares the authoritative server copy
   * separately.
   *
   * @see ServerConfig.slugifier
   */
  slugifier?: SlugifierFn
  /**
   * Site-wide field-level UI defaults. Currently surfaces the richtext
   * editor adapter slot — additional field-level defaults (custom
   * widgets, formatters, etc.) can be registered here as the system grows.
   *
   * @example
   * ```ts
   * import { RichTextField } from '@byline/richtext-lexical'
   *
   * defineAdminConfig({
   *   // ...
   *   fields: {
   *     richText: { editor: RichTextField },
   *   },
   * })
   * ```
   */
  fields?: {
    /**
     * Editor component used to render every `type: 'richText'` field. Per-field
     * overrides via `FieldAdminConfig.components.Field` continue to take
     * precedence over this site-wide default.
     */
    richText?: { editor: RichTextEditorComponent }
  }
  /**
   * A form assistant: a panel that works beside the document form, with one
   * opener and a small action on each eligible field. Byline's admin renders
   * these slots and knows nothing else about the assistant; the package that
   * provides it supplies the registration.
   *
   * Omit to render no assistant; nothing in the form layout changes.
   *
   * @see FormAssistantRegistration
   */
  assistant?: FormAssistantRegistration
}

/** Identifies the form an assistant is working beside. */
export interface FormAssistantPanelProps {
  collectionPath: string
  /** `null` while the document is being created. */
  documentId: string | null
  /** The content locale being edited. */
  locale: string
  definition: CollectionDefinition
}

export interface FormAssistantFieldActionProps {
  /** Instance path of the field in the form, e.g. `content[id=abc].body`. */
  path: string
  field: Field
}

/**
 * The slots a form assistant registers on `AdminConfig.assistant`.
 *
 * `Provider` is rendered once per form, inside the form's own provider and
 * above its layout, so `Panel`, `Opener` and every `FieldAction` share one
 * ancestor and one assistant state per form. `children` is the form content.
 */
export interface FormAssistantRegistration {
  Provider: SlotComponent<FormAssistantPanelProps & { children?: any }>
  /** The assistant's panel, rendered beside the form. */
  Panel: SlotComponent<FormAssistantPanelProps>
  /** A control that opens and closes the panel, rendered on the form's menu row. */
  Opener: SlotComponent<Record<string, never>>
  /** Rendered beside each `text`, `textArea` and `richText` field that can be written. */
  FieldAction: SlotComponent<FormAssistantFieldActionProps>
}

/** Admin config returned after boundary validation and canonicalization. */
export type ResolvedAdminConfig = Omit<AdminConfig, 'routes'> & { routes: RoutesConfig }

/**
 * Server-only lifecycle hook registry. Collection keys are collection paths;
 * upload keys are `<collectionPath>.<canonical schema path>`. Canonical upload
 * paths contain field names without runtime array indexes, and include a block
 * type segment immediately after a blocks field.
 *
 * @example
 * ```ts
 * hooks: {
 *   collections: { docs: () => import('./collections/docs/hooks.js') },
 *   uploads: {
 *     'documents.files.filesGroup.publicationFile': () => import('./collections/files/hooks.js'),
 *     'pages.content.hero.backgroundImage': () => import('./collections/pages/hero-hooks.js'),
 *   },
 * }
 * ```
 */
export interface ServerHooksConfig {
  collections?: Record<
    string,
    CollectionHooks | CollectionHooksLoader | SingletonHooks | SingletonHooksLoader
  >
  uploads?: Record<string, UploadHooks | UploadHooksLoader>
}

/** Installation-wide switch for Byline's scheduled-publication subsystem. */
export interface ScheduledPublicationConfig {
  /**
   * Register the built-in `documents.publish-scheduled` recurring task and
   * signal host/admin integrations to expose the feature. Registration
   * remains inert until the host explicitly starts the scheduler.
   */
  enabled: boolean
}

/**
 * Server-side configuration. Extends BaseConfig with database and storage
 * adapters. Deliberately does NOT extend AdminConfig — the server has no
 * knowledge of React components or admin UI presentation logic.
 *
 * Generic over `TAdminStore` so installations can thread an adapter-built
 * admin store (users / roles / permissions / refresh tokens) through
 * `initBylineCore()` without `@byline/core` depending on `@byline/admin` —
 * which would invert the package dependency direction. Callers that
 * consume admin functionality pass `AdminStore` from `@byline/admin`;
 * callers that do not leave the default `unknown`.
 */
export interface ServerConfig<TAdminStore = unknown> extends BaseConfig {
  db: IDbAdapter
  /**
   * Server-only collection and upload hooks, attached to schema definitions
   * after initialization succeeds. Prefer this registry when hook modules
   * import server-only code; portable schema modules stay host-agnostic and
   * client-safe.
   */
  hooks?: ServerHooksConfig
  /**
   * Site-wide default storage provider for upload-capable image/file
   * fields.
   *
   * This is the fallback used when a field's own `UploadConfig.storage`
   * is not set. Individual fields can override this by specifying
   * `storage` inside their `upload` config block.
   *
   * Resolution order:
   *   1. `field.upload.storage`   — per-field override
   *   2. `ServerConfig.storage`   — site-wide default
   *   3. 500 error if neither is set
   *
   * @example
   * ```ts
   * import { localStorageProvider } from '@byline/storage-local'
   * storage: localStorageProvider({ uploadDir: './uploads', baseUrl: '/uploads' })
   * ```
   */
  storage?: IStorageProvider
  /**
   * Installation-wide slugifier used to derive a document's `path` (stored
   * in `byline_document_paths`) from the field named by
   * `CollectionDefinition.useAsPath`.
   *
   * Falls back to the default `slugify` from `@byline/core` when not set.
   * Must be pure and synchronous — it runs server-side at write time and
   * client-side for live form preview, and the two must agree on output.
   *
   * This is the **server-side** copy (the authoritative one — its output is
   * what gets persisted). For the admin path-widget's live preview to match,
   * register the *same* function on `AdminConfig.slugifier` via
   * `defineAdminConfig`. See {@link AdminConfig.slugifier}.
   */
  slugifier?: SlugifierFn
  /**
   * How client reads validate a caller's `where` and `sort`.
   *
   * `'permissive'`, the default, drops input the query parser cannot
   * honour: a `where` key that names no field is skipped and an unknown
   * `sort` key orders by creation time. `'strict'` throws `ERR_VALIDATION`
   * for such input, so a misspelt filter fails instead of returning the
   * whole collection. Every client created from this configuration uses the
   * setting unless `createBylineClient` overrides it. `beforeRead` security
   * predicates are always validated, whatever this is set to.
   *
   * Strict becomes the default in the next major version.
   */
  queryValidation?: QueryValidationMode
  /**
   * Installation-wide upload defaults.
   *
   * `filenameSlugifier` — the filename parallel of {@link slugifier}: applied
   * to every uploaded file's **base name** (extension split off, lowercased,
   * and reattached by the framework) before the `beforeStore` hook chain and
   * storage-key composition. Falls back to the default `slugifyFilename`
   * from `@byline/core` when not set. Server-only — filenames are derived
   * exclusively at write time, so no client copy is needed.
   *
   * The stored key's basename becomes
   * `<slugified-base>-<6-char suffix>.<ext>` (see the storage providers), so
   * this function decides the human-readable half of every stored filename.
   */
  uploads?: {
    filenameSlugifier?: FilenameSlugifierFn
  }
  /**
   * Session provider for admin authentication. Optional in Phase 3 —
   * installations without a provider configured simply can't sign in
   * (sign-in / verify / refresh / revoke all require one); everything
   * else continues to work. Phase 5 wires the admin server-fn middleware
   * and will tighten this where authentication is required.
   *
   * The built-in `JwtSessionProvider` from `@byline/admin/auth` covers
   * the default case. Alternative providers can adapt Lucia, better-auth,
   * WorkOS, Clerk, or institutional SSO by implementing the
   * `SessionProvider` interface from `@byline/auth` — those adapters
   * should ship as separate packages rather than being added to
   * `@byline/admin`.
   *
   * @example
   * ```ts
   * import { JwtSessionProvider } from '@byline/admin/auth'
   * import { createAdminStore } from '@byline/db-postgres/admin'
   *
   * sessionProvider: new JwtSessionProvider({
   *   store: createAdminStore(drizzleDb),
   *   signingSecret: process.env.BYLINE_JWT_SECRET!,
   * })
   * ```
   */
  sessionProvider?: SessionProvider
  /** Explicit WebAuthn trust configuration; never inferred from request headers. */
  passkeys?: PasskeyConfig
  /** Shared WebAuthn network admission and independent process capacity; required when enabled. */
  passkeyRequests?: PasskeyRequestProtection
  /** Required by the host password sign-in endpoint; shared limiter and trusted IP resolver. */
  passwordSignIn?: PasswordSignInProtection
  /**
   * Adapter-built bundle of admin repositories (users / roles /
   * permissions / refresh tokens). Typically constructed via the
   * adapter's `createAdminStore(...)` factory and shared with the
   * session provider so both sides talk to the same repository
   * instances.
   *
   * Surfaced unchanged as `BylineCore.adminStore` so server fns, seeds,
   * and future admin commands can reach it without holding a second
   * reference or casting the adapter. Optional — installations without
   * admin UI can leave it unset.
   *
   * @example
   * ```ts
   * import type { AdminStore } from '@byline/admin'
   * import { createAdminStore } from '@byline/db-postgres/admin'
   *
   * const db = pgAdapter({ ... })
   * const adminStore = createAdminStore(db.drizzle)
   * const core = await initBylineCore<AdminStore>({ db, adminStore, ... })
   * // core.adminStore is typed as AdminStore
   * ```
   */
  adminStore?: TAdminStore
  /**
   * Site-wide field-level server adapter slots. Mirrors
   * `AdminConfig.fields` for the server side — each entry plugs an
   * adapter package into a framework-managed read or write phase.
   *
   * @example
   * ```ts
   * import {
   *   lexicalEditorEmbedServer,
   *   lexicalEditorPopulateServer,
   * } from '@byline/richtext-lexical/server'
   *
   * defineServerConfig({
   *   fields: {
   *     richText: {
   *       embed: lexicalEditorEmbedServer({ getClient: getAdminBylineClient }),
   *       populate: lexicalEditorPopulateServer({ getClient: getAdminBylineClient }),
   *     },
   *   },
   * })
   * ```
   */
  fields?: {
    /**
     * Richtext server-side adapter slots.
     *
     * `populate` — invoked by the read pipeline for every rich-text field
     * whose effective `populateRelationsOnRead` is `true`. Required when
     * any collection has a `richText` field configured to populate on
     * read; `initBylineCore()` enforces this.
     *
     * `embed` — invoked by the document-lifecycle write path for every
     * rich-text field whose effective `embedRelationsOnSave` is `true`
     * (the default). Walks the editor tree at save time and refreshes
     * embedded relation envelopes (e.g. composing `document.path` via
     * `CollectionDefinition.buildDocumentPath` on internal-link nodes).
     * Required when any collection has a `richText` field with
     * `embedRelationsOnSave: true`; `initBylineCore()` enforces this.
     */
    richText?: {
      populate?: RichTextPopulateFn
      embed?: RichTextEmbedFn
      /**
       * `toMarkdown` — one-way markdown serializer for the agent-readable
       * export surface (`documentToMarkdown`, `.md` routes, `llms.txt`).
       * Optional: only installations that expose a markdown surface need
       * it. Synchronous and read-only — it walks stored editor JSON.
       */
      toMarkdown?: RichTextToMarkdownFn
      /**
       * `toText` — plain-text extractor for search indexing. Flattens a
       * rich-text value to indexable plain text (a recursive text-node
       * accumulator, no markdown). Consumed by `buildSearchDocument` to feed
       * a collection's searchable `body`. Required when any collection's
       * `search.body` includes a `richText` field.
       */
      toText?: RichTextToTextFn
    }
  }
  /**
   * Search provider — the `SearchProvider` seam. Registered top-level
   * beside `db` and `storage`, composed by `initBylineCore()`.
   *
   * Drivers ship as separate packages and are constructed via a factory,
   * mirroring the richText server adapters. The built-in SQL full-text drivers
   * are `@byline/search-postgres` and `@byline/search-mysql`. When any
   * collection opts into search (`CollectionDefinition.search`) but no
   * provider is registered, `initBylineCore()` fails fast.
   *
   * @example
   * ```ts
   * import { postgresSearch } from '@byline/search-postgres'
   *
   * defineServerConfig({
   *   // ...
   *   search: postgresSearch({ pool: db.pool }),
   * })
   * ```
   */
  search?: SearchProvider
  /**
   * Optional delayed-publication subsystem. Enabling it contributes the
   * built-in recurring task to `BylineCore.recurringTasks`; it never starts a
   * timer during `initBylineCore()`.
   */
  scheduledPublication?: ScheduledPublicationConfig
  /**
   * Recurring background tasks (`defineRecurringTask()`), validated and gated
   * against the configured adapter's optional scheduler capability by
   * `initBylineCore()`. Registration is not execution — the validated set is
   * exposed as `BylineCore.recurringTasks` for `runDueTasks()` /
   * `startBylineScheduler()` to consume; nothing here starts a timer.
   */
  recurringTasks?: readonly RecurringTaskDefinition[]
}

/** Server config returned after boundary validation and canonicalization. */
export type ResolvedServerConfig<TAdminStore = unknown> = Omit<
  ServerConfig<TAdminStore>,
  'routes'
> & { routes: RoutesConfig }

/** Server-owned WebAuthn trust configuration. No related-origin expansion is supported. */
export interface PasskeyConfig {
  /** Canonical lowercase DNS name, without scheme, port or path. */
  rpId: string
  rpName: string
  /** Exact canonical origins, including a non-default port when needed. */
  origins: readonly string[]
  /** Explicit local-development exception, restricted to http://localhost origins. */
  allowInsecureLocalhost?: boolean
}
