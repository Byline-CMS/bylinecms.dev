/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Server-side Byline bootstrap for the MySQL example scaffold.
 */

import { type AdminStore, registerAdminAbilities } from '@byline/admin'
import { registerAiAbilities } from '@byline/ai'
import { createAuthMaintenanceTasks, createPasswordSignInLimiter, createPasskeyRequestLimiter, JwtSessionProvider } from '@byline/admin/auth'
import { getRequestIP } from '@tanstack/react-start/server'
import { createClientIpResolver } from '@byline/host-tanstack-start/integrations/client-ip'
import { getAdminBylineClient } from '@byline/client/server'
import { type BylineCore, initBylineCore } from '@byline/core'
import { mysqlAdapter } from '@byline/db-mysql'
import { createAdminStore } from '@byline/db-mysql/admin'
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


// HMR-safe singleton. Reusing the resolving Promise prevents development
// reloads from orphaning MySQL pools and exhausting server connections.
declare global {
  // biome-ignore lint: globalThis augmentation requires `var` rather than `let`
  var __bylineCoreSingleton__: Promise<BylineCore<AdminStore>> | undefined
}

async function buildBylineCore(): Promise<BylineCore<AdminStore>> {
  const db = mysqlAdapter({
    connectionString: process.env.BYLINE_DB_MYSQL_CONNECTION_STRING || '',
    collections,
    defaultContentLocale: i18n.content.defaultLocale,
    // Optional pool tuning. Omit these values to use the adapter defaults:
    // 20 connections, 2s idle timeout, and 30s connection timeout.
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
  const signingSecret = process.env.BYLINE_JWT_SECRET
  if (!signingSecret || signingSecret.length < 32) {
    throw new Error(
      'BYLINE_JWT_SECRET must be set and carry at least 32 bytes of entropy. ' +
        'Generate one with `openssl rand -base64 48` and add it to your .env.local.'
    )
  }

  const signInLimiter = createPasswordSignInLimiter(adminStore.signInRateLimits, signingSecret)

  // Passkeys remain disabled until explicit site trust is configured. Never infer
  // relying-party identity or origins from request headers.
  const passkeys = [process.env.BYLINE_PASSKEY_RP_ID, process.env.BYLINE_PASSKEY_RP_NAME,
    process.env.BYLINE_PASSKEY_ORIGINS, process.env.BYLINE_PASSKEY_ALLOW_HTTP_LOCALHOST]
    .some((value) => value !== undefined) ? {
      rpId: process.env.BYLINE_PASSKEY_RP_ID ?? '',
      rpName: process.env.BYLINE_PASSKEY_RP_NAME ?? '',
      origins: process.env.BYLINE_PASSKEY_ORIGINS?.split(',').map((origin) => origin.trim()) ?? [],
      allowInsecureLocalhost: process.env.BYLINE_PASSKEY_ALLOW_HTTP_LOCALHOST === 'true',
    } : undefined
  const resolveClientIp = createClientIpResolver({
    // Opt in only when the proxy overwrites this header and direct access is blocked.
    trustedProxyHeader: process.env.BYLINE_TRUSTED_CLIENT_IP_HEADER || undefined,
    resolvePeerIp: () => getRequestIP() ??
      (process.env.NODE_ENV === 'development' ? '127.0.0.1' : null),
      })
  const passkeyRequests = passkeys ? {
    limiter: createPasskeyRequestLimiter(adminStore.signInRateLimits, signingSecret),
    resolveClientIp,
  } : undefined

  const sessionProvider = new JwtSessionProvider({
    passkeys,
    store: adminStore,
    signingSecret,
  })

  registerTanstackStartHostBridge()

  const core = await initBylineCore<AdminStore>({
    i18n,
    routes,
    collections,
    hooks: serverHooks,
    db,
    adminStore,
    storage: localStorageProvider({
      uploadDir: './uploads',
      baseUrl: '/uploads',
    }),
    sessionProvider,
    passkeys,
    passkeyRequests,
    recurringTasks: [...createAuthMaintenanceTasks(adminStore), signInLimiter.cleanupTask],
    passwordSignIn: {
      limiter: signInLimiter,
      resolveClientIp,
    },
    fields: {
      richText: {
        embed: lexicalEditorEmbedServer({ getClient: getAdminBylineClient }),
        populate: lexicalEditorPopulateServer({ getClient: getAdminBylineClient }),
        toMarkdown: lexicalEditorToMarkdownServer(),
        toText: lexicalEditorToTextServer(),
      },
    },
    search: mysqlSearch({ pool: db.pool, defaultLocale: i18n.content.defaultLocale }),
  })

  // Search owns its disposable projection and numbered migration stream.
  // Apply it explicitly at startup with the adapter's existing pool. A
  // migration failure degrades search without taking down the application.
  try {
    await migrate(db.pool, { log: (message) => console.log(message) })
  } catch (error) {
    console.error('[search-mysql] migrate failed — search may be unavailable:', error)
  }

  registerAdminAbilities(core.abilities)
  // `ai.use` gates the AI assistant. It is granted per role like any other
  // admin ability; no role holds it by default. The assistant offers the
  // built-in models of every provider that has an API key in the
  // environment; call `configureAiAssist()` from `@byline/ai/server` here
  // to offer a fixed list instead.
  registerAiAbilities(core.abilities)
  return core
}

globalThis.__bylineCoreSingleton__ ??= buildBylineCore()
await globalThis.__bylineCoreSingleton__
