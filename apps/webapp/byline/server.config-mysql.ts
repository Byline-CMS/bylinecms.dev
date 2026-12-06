/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { getRequestIP } from '@tanstack/react-start/server'

/**
 * Inactive MySQL provider comparison kept for maintainers who test both
 * built-in SQL adapters. No application entry point imports this file;
 * `server.config.ts` is the only canonical, feature-complete bootstrap.
 *
 * Do not rename this file over the canonical config or treat it as a second
 * production profile: optional subsystems can be added to `server.config.ts`
 * without being duplicated here. To switch the reference app, follow the
 * coordinated database, search, and analytics substitutions documented in
 * `server.config.ts`. This file exists only to make MySQL-specific core wiring
 * easy to compare with `server.config-pg.ts`.
 */
import { type AdminStore, registerAdminAbilities } from '@byline/admin'
import { createPasswordSignInLimiter, JwtSessionProvider } from '@byline/admin/auth'
import { registerAiAbilities } from '@byline/ai'
import { getAdminBylineClient } from '@byline/client/server'
import { type BylineCore, initBylineCore } from '@byline/core'
// ── MySQL adapter (end-to-end testing) ────────────────────────────────────────
import { mysqlAdapter } from '@byline/db-mysql'
import { createAdminStore } from '@byline/db-mysql/admin'
import { createClientIpResolver } from '@byline/host-tanstack-start/integrations/client-ip'
import { registerTanstackStartHostBridge } from '@byline/host-tanstack-start/integrations/host-bridge'
import {
  lexicalEditorEmbedServer,
  lexicalEditorPopulateServer,
  lexicalEditorToMarkdownServer,
  lexicalEditorToTextServer,
} from '@byline/richtext-lexical/server'
import { migrate, mysqlSearch } from '@byline/search-mysql'
import { localStorageProvider } from '@byline/storage-local'

import { collections } from './collections/index.js'
import { serverHooks } from './collections/server-hooks.js'
import { i18n } from './i18n.js'
import { routes } from './routes.js'

// HMR-safe singleton. Vite's program reload re-evaluates this module
// without disposing the previous module's resources — every reload
// would otherwise allocate a fresh MySQL pool inside `mysqlAdapter`.
// The previous pool would remain alive, and enough HMR cycles would
// exhaust the server's connections. Stashing the resolving `Promise`
// (so concurrent reloads converge on one build) lets module reloads
// reuse the same pool.
// Production has no HMR so this guard is a no-op there.
declare global {
  // biome-ignore lint: globalThis augmentation requires `var` rather than `let`
  var __bylineCoreSingleton__: Promise<BylineCore<AdminStore>> | undefined
}

async function buildBylineCore(): Promise<BylineCore<AdminStore>> {
  // Construct the db adapter up-front so we can thread its drizzle handle
  // into the session provider without a second connection pool. The admin
  // store bundles the four admin repositories (users / roles / permissions
  // / refresh tokens) that `JwtSessionProvider`, the admin-user server
  // fns, and the super-admin seed all consume. Built once here and
  // surfaced on `bylineCore.adminStore` so downstream callers talk to
  // `AdminStore` — the interface — rather than casting the adapter.
  //
  // Future approaches, if/when the wiring grows:
  //
  //   Option B — Adapter-owned admin store. Have `mysqlAdapter()` return
  //   `{ ..., adminStore }` directly so the integration point doesn't
  //   need the separate `createAdminStore(db.drizzle)` call or the
  //   `@byline/db-mysql/admin` import. Widens the adapter contract
  //   slightly but removes one more concrete-adapter mention from this
  //   file.
  //
  //   Option C — Full DI via `@byline/core`'s `Registry`. Register
  //   `adminStore` as a typed factory keyed off `db`; adapters
  //   contribute the factory, `initBylineCore()` composes it. Most
  //   flexible (lazy construction, test wiring, multi-store setups) but
  //   heavier until we have a second adapter or a second DI consumer
  //   to justify the ceremony.

  // ── MySQL adapter (end-to-end testing) ──────────────────────────────────────
  //
  // Prerequisites:
  //
  //   • `BYLINE_DB_MYSQL_CONNECTION_STRING` in `apps/webapp/.env.local` — see
  //     `.env.local.example`. The MySQL container is `mysql/docker-compose.yml`
  //     (`cd mysql && ./mysql.sh up -d`).
  //   • a migrated database: `pnpm --filter @byline/db-mysql db:install`
  //   • seed data if you want content to look at: `cd apps/webapp && pnpm tsx
  //     byline/seed.ts` (it reads whichever adapter this file configures)
  //
  const db = mysqlAdapter({
    // MySQL DSN used by the inactive comparison runtime.
    connectionString: process.env.BYLINE_DB_MYSQL_CONNECTION_STRING || '',
    // The same portable schema tuple used by the canonical configuration.
    collections,
    // Keep adapter fallback behavior aligned with document lifecycle policy.
    defaultContentLocale: i18n.content.defaultLocale,
    // Pool tuning. Optional — `mysqlAdapter` ships the same defaults as
    // `pgAdapter` (20 connections, 2s idle, 30s connect), so a managed provider
    // that pauses idle databases gets the same cold-start headroom.
    connectionLimit: process.env.BYLINE_DB_MYSQL_CONNECTION_LIMIT
      ? Number(process.env.BYLINE_DB_MYSQL_CONNECTION_LIMIT)
      : undefined,
    idleTimeout: process.env.BYLINE_DB_MYSQL_IDLE_TIMEOUT_MILLIS
      ? Number(process.env.BYLINE_DB_MYSQL_IDLE_TIMEOUT_MILLIS)
      : undefined,
    connectTimeout: process.env.BYLINE_DB_MYSQL_CONNECTION_TIMEOUT_MILLIS
      ? Number(process.env.BYLINE_DB_MYSQL_CONNECTION_TIMEOUT_MILLIS)
      : undefined,
  })

  const adminStore = createAdminStore(db.drizzle)

  // Built-in JWT session provider. Signing secret comes from the
  // environment — see `.env.local.example`. It uses HS256 with Byline's
  // default TTLs (15-minute access, 30-day refresh). Alternative providers
  // (Lucia, better-auth, WorkOS, Clerk, institutional SSO) can be dropped
  // in here by implementing the `SessionProvider` interface from
  // `@byline/auth`.
  const signingSecret = process.env.BYLINE_JWT_SECRET
  if (!signingSecret || signingSecret.length < 32) {
    throw new Error(
      'BYLINE_JWT_SECRET must be set and carry at least 32 bytes of entropy. ' +
        'Generate one with `openssl rand -base64 48` and add it to your .env.local.'
    )
  }

  const signInLimiter = createPasswordSignInLimiter(adminStore.signInRateLimits, signingSecret)

  const sessionProvider = new JwtSessionProvider({
    // Share the adapter-built repositories with authentication.
    store: adminStore,
    // Server-only token signing key validated immediately above.
    signingSecret,
  })

  // Register the TanStack Start `HostRequestBridge` before any
  // request-bound client getter (`@byline/client/server`) can run. The
  // host adapter also registers it from its own side-effect imports, but
  // doing it here makes registration structural at server boot rather
  // than dependent on which host module happens to load first.
  registerTanstackStartHostBridge()

  const core = await initBylineCore<AdminStore>({
    // Shared locale policy and translation registry.
    i18n,
    // Shared canonical host paths; these values do not mount routes.
    routes,
    // Portable collection schemas.
    collections,
    // Server-only lifecycle hooks.
    hooks: serverHooks,
    // MySQL document adapter selected by this comparison.
    db,
    // MySQL-backed admin repositories.
    adminStore,
    // Site-wide default storage provider — used by any upload collection
    // that does not specify its own `upload.storage` override.
    //
    // To route a specific collection to a different backend, set `storage`
    // inside that collection's `upload` config block instead of (or in
    // addition to) this site-wide default.
    //
    // Local filesystem is suitable for development and self-hosted
    // deployments. The `uploadDir` is served at `baseUrl` by a runtime
    // handler in `src/server.ts` — NOT by the framework's static-asset
    // pipeline. Keeping uploads outside `public/` is what lets newly-
    // uploaded files appear without a rebuild: `vite build` snapshots
    // `public/` into `.output/public/`, but the runtime handler reads
    // `uploadDir` directly on every request. For cloud/production
    // deployments, swap to `@byline/storage-s3` — see the commented
    // example below.
    storage: localStorageProvider({
      // Runtime-writable directory, resolved from the webapp working directory.
      uploadDir: './uploads',
      // Same-origin URL prefix handled by `src/server.ts` for stored files.
      baseUrl: '/uploads',
    }),
    // S3-compatible alternative (AWS S3 / Cloudflare R2 / MinIO). Replace
    // the `localStorageProvider` block above with the call below and add
    // the corresponding `BYLINE_STORAGE_S3_*` entries to your `.env.local`
    // (see `apps/webapp/.env.local.example`).
    //
    // On AWS with an IAM role / instance profile, omit `accessKeyId` and
    // `secretAccessKey` so the SDK resolves credentials via its default
    // provider chain — never bake long-lived keys into a deployed image.
    //
    // import { s3StorageProvider } from '@byline/storage-s3'
    //
    // storage: s3StorageProvider({
    //   bucket: process.env.BYLINE_STORAGE_S3_BUCKET!,
    //   region: process.env.BYLINE_STORAGE_S3_REGION!,
    //   accessKeyId: process.env.BYLINE_STORAGE_S3_ACCESS_KEY_ID,
    //   secretAccessKey: process.env.BYLINE_STORAGE_S3_SECRET_ACCESS_KEY,
    //   publicUrl: process.env.BYLINE_STORAGE_S3_PUBLIC_URL,
    //   endpoint: process.env.BYLINE_STORAGE_S3_ENDPOINT,
    //   forcePathStyle: process.env.BYLINE_STORAGE_S3_FORCE_PATH_STYLE === 'true',
    //   pathPrefix: process.env.BYLINE_STORAGE_S3_PATH_PREFIX,
    //   cacheControl: 'public, max-age=31536000, immutable',
    // }),
    // Built-in JWT authentication over the shared admin store.
    sessionProvider,
    recurringTasks: [signInLimiter.cleanupTask],
    passwordSignIn: {
      limiter: signInLimiter,
      resolveClientIp: createClientIpResolver({
        // Opt in only when the proxy overwrites this header and direct access is blocked.
        trustedProxyHeader: process.env.BYLINE_TRUSTED_CLIENT_IP_HEADER || undefined,
        resolvePeerIp: () =>
          getRequestIP() ?? (process.env.NODE_ENV === 'development' ? '127.0.0.1' : null),
      }),
    },
    fields: {
      // Server-side richtext adapter — refreshes embedded relation
      // envelopes (link `{ title, path }`, inline-image `{ title, altText,
      // image, sizes }`) on every read, gated per-field by
      // `populateRelationsOnRead`. See docs/04-collections/07-rich-text.md for the full design.
      //
      // `getClient` returns a `BylineClient` — the SDK over the storage
      // primitives that the populate visitors use to batch-fetch target
      // documents (e.g. `client.collection('media').find({ where: { id:
      // { $in: [...] } } })`). The client carries the DB adapter, the
      // collection registry, the request-context resolver, and every
      // read-pipeline phase (`beforeRead` → populate → `afterRead`), so
      // populate's nested reads run under the *same* authenticated actor
      // and the *same* `ReadContext` as the request that triggered them.
      // That's what makes A→B→A cycle protection and visited-set dedup
      // work across relation populate, richtext populate, and any user-
      // land `afterRead` hooks.
      //
      // We pass `getAdminBylineClient` (not the public client) because
      // admin server fns are the only call sites that read documents in
      // the admin webapp today — the populate phase inherits whichever
      // actor the request resolved. A future public-facing host would
      // register its own client whose `requestContext` factory resolves
      // an end-user actor instead. See `packages/client/src/server/
      // clients.ts` (`@byline/client/server`) for how the admin client is built.
      //
      // Why a getter, not a value: `getAdminBylineClient()` reads the
      // server config singleton, which is only populated *after*
      // `initBylineCore()` returns. Passing a factory defers resolution
      // to populate-call time so registration order here doesn't matter.
      richText: {
        // Refresh embedded relation envelopes before writes are committed.
        embed: lexicalEditorEmbedServer({ getClient: getAdminBylineClient }),
        // Resolve configured embedded relations in the current read context.
        populate: lexicalEditorPopulateServer({ getClient: getAdminBylineClient }),
        // One-way markdown serializer for the agent-readable export surface
        // (`.md` routes, `llms.txt`). Pure JSON walk — no client needed.
        toMarkdown: lexicalEditorToMarkdownServer(),
        // Plain-text extractor for search indexing — flattens rich-text to
        // indexable text for `buildSearchDocument`'s `body` feed. Pure JSON
        // walk, no client. See docs/06-search/index.md.
        toText: lexicalEditorToTextServer(),
      },
    },
    // Built-in MySQL full-text search provider. Reuses the adapter's pool
    // (no second connection); the search index lives in the same database.
    // Collections opt in via their `search` config; lifecycle
    // hooks maintain the index (see e.g. `collections/docs/hooks.ts`).
    search: mysqlSearch({
      // Reuse the comparison adapter's pool.
      pool: db.pool,
      // Match search fallback behavior to document locale policy.
      defaultLocale: i18n.content.defaultLocale,
    }),

    // Optional document-grain delayed publication. This registers the inert
    // recurring task; the webapp's server entry starts the ticker explicitly
    // so seeds, migrations, and other imports of this config never start one.
    scheduledPublication: {
      // Register the built-in task without starting a scheduler timer.
      enabled: true,
    },
  })

  // Ensure the search-index schema before the provider serves any traffic.
  // The driver owns its schema (numbered SQL in `@byline/search-mysql`);
  // we apply it deliberately here rather than relying on `autoMigrate` so
  // startup is deterministic and DDL is an explicit, awaited step. Reuses the
  // adapter's pool — no second connection. See the package README.
  //
  // Wrapped defensively: a migration failure degrades search but must not take
  // down the whole app at boot — log loudly and continue.
  //
  try {
    await migrate(db.pool, { log: (message) => console.log(message) })
  } catch (error) {
    console.error('[search-mysql] migrate failed — search may be unavailable:', error)
  }

  // Register admin-subsystem abilities (admin.users.*, admin.roles.*) on
  // the shared registry. Collection abilities are auto-registered by
  // `initBylineCore()`; admin abilities are opt-in here so `@byline/core`
  // does not depend on `@byline/admin`.
  registerAdminAbilities(core.abilities)
  // `ai.use` gates the AI assistant. It is granted per role like any other
  // admin ability; no role holds it by default.
  registerAiAbilities(core.abilities)

  return core
}

// Cache the *Promise*, not the resolved value, so concurrent module
// loads during a reload race converge on a single build rather than
// each starting their own. The top-level `await` surfaces init errors
// at module load time; downstream callers retrieve the resolved core
// via `getBylineCore<AdminStore>()` from `@byline/core`.
globalThis.__bylineCoreSingleton__ ??= buildBylineCore()
await globalThis.__bylineCoreSingleton__
