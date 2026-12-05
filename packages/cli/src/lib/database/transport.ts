import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

import { databaseAdapterDefinition } from './adapters.js'
import { parseDbUrl } from './urls.js'
import type { Context } from '../../context.js'
import type { Answers, DatabaseAdapterId } from '../../types.js'

/** The application database identity whose connection settings are being decided. */
export interface ApplicationTarget {
  host: string
  port?: number
  user: string
  database: string
}

/** Connection settings an application URL may carry beyond host, credentials and database. */
export interface ApplicationTransport {
  allowPublicKeyRetrieval?: true
  /** Where the setting came from, for reporting. Never contains a connection string. */
  source?: 'application-url' | 'recorded' | 'loopback-admin-url'
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])

/**
 * Decide the transport settings for the application's own database URL.
 *
 * Only MySQL's `allowPublicKeyRetrieval=true` is ever carried, and only from,
 * in order:
 *
 * 1. an explicit application URL for the same host, port, user and database
 *    (it decides either way);
 * 2. the setting a previous db-init run recorded for this same target; or
 * 3. the administrator URL, when it opts in and points at the same literal
 *    loopback endpoint (`127.0.0.1`, `::1` or `localhost`, same port).
 *
 * Nothing else crosses from the administrator connection to the application
 * connection, and a remote endpoint never inherits the administrator's opt-in.
 * The default is no extra settings. A malformed or refused URL throws rather
 * than falling through to a later source.
 */
export function applicationTransport(
  adapter: DatabaseAdapterId,
  target: ApplicationTarget,
  sources: {
    adminUrl?: string
    applicationUrl?: string
    stored?: Answers['dbApplicationTransport']
  }
): ApplicationTransport {
  if (adapter !== 'mysql') return {}
  const defaultPort = databaseAdapterDefinition(adapter).url.defaultPort
  const targetHost = normalizeHost(target.host)
  const targetPort = target.port ?? defaultPort
  const sameTarget = (candidate: ApplicationTarget) =>
    normalizeHost(candidate.host) === targetHost &&
    (candidate.port ?? defaultPort) === targetPort &&
    candidate.user === target.user &&
    candidate.database === target.database

  const application = sources.applicationUrl
    ? parseDbUrl(sources.applicationUrl, adapter)
    : undefined
  if (application && sameTarget(application)) {
    return application.allowPublicKeyRetrieval === true
      ? { allowPublicKeyRetrieval: true, source: 'application-url' }
      : {}
  }

  if (sources.stored?.allowPublicKeyRetrieval === true && sameTarget(sources.stored)) {
    return { allowPublicKeyRetrieval: true, source: 'recorded' }
  }

  const admin = sources.adminUrl ? parseDbUrl(sources.adminUrl, adapter) : undefined
  if (
    admin?.allowPublicKeyRetrieval === true &&
    LOOPBACK_HOSTS.has(targetHost) &&
    normalizeHost(admin.host) === targetHost &&
    (admin.port ?? defaultPort) === targetPort
  ) {
    return { allowPublicKeyRetrieval: true, source: 'loopback-admin-url' }
  }
  return {}
}

/** The non-secret record db-init keeps so a resumed run writes the same runtime URL. */
export function recordedTransport(
  adapter: DatabaseAdapterId,
  target: ApplicationTarget,
  transport: ApplicationTransport
): Answers['dbApplicationTransport'] {
  if (transport.allowPublicKeyRetrieval !== true) return undefined
  return {
    host: target.host,
    port: target.port ?? databaseAdapterDefinition(adapter).url.defaultPort ?? 0,
    user: target.user,
    database: target.database,
    allowPublicKeyRetrieval: true,
  }
}

/** The administrator URL supplied without prompting: the session's, else the environment's. */
export function suppliedAdminUrl(ctx: Context, adapter: DatabaseAdapterId): string | undefined {
  return (
    ctx.secrets.adminUrl ??
    (adapter === 'postgres'
      ? process.env.BYLINE_CLI_POSTGRES_ADMIN_URL
      : process.env.BYLINE_CLI_MYSQL_ADMIN_URL)
  )
}

/** The application URL already configured for this host: the environment's, else `.env.local`. */
export function configuredApplicationUrl(
  ctx: Context,
  adapter: DatabaseAdapterId
): string | undefined {
  const key = databaseAdapterDefinition(adapter).connectionEnvKey
  if (process.env[key]) return process.env[key]
  const path = ctx.resolve('.env.local')
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8'))[key] : undefined
}

/** Report an applied setting without printing any connection string. */
export function reportApplicationTransport(ctx: Context, transport: ApplicationTransport): void {
  if (transport.allowPublicKeyRetrieval !== true) return
  ctx.logger.info(
    transport.source === 'application-url'
      ? 'MySQL application connection keeps allowPublicKeyRetrieval=true from its configured URL'
      : transport.source === 'recorded'
        ? 'MySQL application connection uses allowPublicKeyRetrieval=true, as recorded when core storage was installed'
        : 'MySQL application connection uses allowPublicKeyRetrieval=true, inherited from the loopback administrator URL'
  )
}

function normalizeHost(host: string): string {
  return host.replace(/^\[|\]$/g, '').toLowerCase()
}
