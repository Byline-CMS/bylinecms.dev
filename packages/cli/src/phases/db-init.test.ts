import { rmSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { CLI_PACKAGE_VERSION } from '../lib/release-policy.js'
import { createTestContext } from '../test-helpers.js'
import { dbInitPhase, nativeSqlUpgradeUrl } from './db-init.js'
import type { Context } from '../context.js'
import type {
  BaselineArgs,
  DatabaseProvisionerRegistry,
  DbProvisioner,
  DbTargetInspection,
  ProvisionArgs,
} from '../lib/database/provisioner.js'
import type { DatabaseAdapterId } from '../types.js'
import type { Logger } from '../ui/logger.js'

type RecordedCall =
  | { type: 'inspect'; adminUrl: string; database: string }
  | { type: 'provision'; args: ProvisionArgs }
  | { type: 'baseline'; args: BaselineArgs }

const contexts: Context[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) rmSync(ctx.cwd, { recursive: true, force: true })
})

describe.each([
  ['postgres', 5432, 'postgresql:'],
  ['mysql', 3306, 'mysql:'],
] as const)('%s guarded baseline dispatch', (adapter, port, protocol) => {
  it.each([
    ['missing', { exists: false, objects: [] }],
    ['empty', { exists: true, objects: [] }],
  ] as const)('allows a %s target', async (_label, inspection) => {
    const { ctx, calls } = testContext(
      adapter,
      { exists: inspection.exists, objects: [...inspection.objects] },
      { port }
    )
    ctx.secrets.dbPassword = 'application-password'

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('done')
    expect(calls.map((call) => call.type)).toEqual(['inspect', 'provision', 'baseline'])

    const baseline = calls[2]
    expect(baseline?.type).toBe('baseline')
    if (baseline?.type === 'baseline') {
      expect(baseline.args.applicationUrl).toMatch(new RegExp(`^${protocol}`))
      expect(new URL(baseline.args.applicationUrl).hostname).toBe('application-service.test')
      expect(baseline.args.resumeOnly).toBe(false)
    }
  })

  it('refuses an existing Byline schema before credentials or mutation', async () => {
    const messages: string[] = []
    const { ctx, calls } = testContext(
      adapter,
      { exists: true, objects: ['BYLINE_DOCUMENTS', 'posts'] },
      { port, logger: capturingLogger(messages) }
    )

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('blocked')
    expect(calls.map((call) => call.type)).toEqual(['inspect'])
    expect(ctx.secrets.dbPassword).toBeUndefined()
    expect(messages.join('\n')).toContain('target release')
    expect(messages.join('\n')).toContain(nativeSqlUpgradeUrl(adapter))
    expect(messages.join('\n')).toContain('--force --reset --i-mean-it')
  })

  it('uses registry prerequisites in the plan', async () => {
    const { ctx } = testContext(adapter, { exists: false, objects: [] }, { port })
    const notes = (await dbInitPhase.plan(ctx)).notes.join('\n')

    expect(notes).toContain('inspect the database first')
    expect(notes.includes('pgcrypto')).toBe(adapter === 'postgres')
  })

  it('reset skips inspection and dispatches destructive provisioning', async () => {
    const { ctx, calls } = testContext(
      adapter,
      { exists: true, objects: ['posts'] },
      { port, reset: true }
    )
    ctx.secrets.dbPassword = 'application-password'

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('done')
    expect(calls.map((call) => call.type)).toEqual(['provision', 'baseline'])
    const provision = calls[0]
    expect(provision?.type).toBe('provision')
    if (provision?.type === 'provision') expect(provision.args.reset).toBe(true)
  })
})

it('refuses an unrelated occupied schema even when --force is present', async () => {
  const messages: string[] = []
  const { ctx, calls } = testContext(
    'mysql',
    { exists: true, objects: ['posts', '__drizzle_migrations'] },
    { port: 3306, force: true, logger: capturingLogger(messages) }
  )

  expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('blocked')
  expect(calls.map((call) => call.type)).toEqual(['inspect'])
  expect(ctx.secrets.dbPassword).toBeUndefined()
  expect(messages.join('\n')).toContain('choose a different, empty database name')
  expect(messages.join('\n')).not.toContain('--reset')
})

it.each([
  ['host', { adminHost: 'admin-tunnel.test' }],
  ['port', { adminPort: 15432 }],
] as const)(
  'refuses an administrator %s that differs from the application endpoint',
  async (_difference, endpoint) => {
    const messages: string[] = []
    const { ctx, calls } = testContext(
      'postgres',
      { exists: false, objects: [] },
      { port: 5432, ...endpoint, logger: capturingLogger(messages) }
    )

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('blocked')
    expect(calls).toEqual([])
    expect(ctx.secrets.dbPassword).toBeUndefined()
    expect(messages.join('\n')).toContain(
      'administrator and application connection endpoints must use the same database host and port'
    )
  }
)

it('requires reset confirmation before inspection or mutation', async () => {
  const { ctx, calls } = testContext(
    'postgres',
    { exists: true, objects: ['posts'] },
    { port: 5432, reset: true, confirmed: false }
  )

  expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('blocked')
  expect(calls).toEqual([])
})

it('builds a tag-pinned, adapter-correct native SQL upgrade URL', () => {
  expect(nativeSqlUpgradeUrl('postgres')).toBe(
    `https://github.com/Byline-CMS/bylinecms.dev/blob/v${CLI_PACKAGE_VERSION}/packages/db-postgres/sql/README.md`
  )
  expect(nativeSqlUpgradeUrl('mysql')).toBe(
    `https://github.com/Byline-CMS/bylinecms.dev/blob/v${CLI_PACKAGE_VERSION}/packages/db-mysql/sql/README.md`
  )
})

it('resumes an interrupted MySQL baseline with the existing credentials and skips provisioning', async () => {
  const { ctx, calls } = testContext(
    'mysql',
    { exists: true, objects: ['byline_core_migrations'], interruptedInstall: true },
    { port: 3306 }
  )
  ctx.secrets.dbPassword = 'existing-password'
  expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('done')
  expect(calls.map((call) => call.type)).toEqual(['inspect', 'baseline'])
  expect(calls[1]).toMatchObject({ type: 'baseline', args: { resumeOnly: true } })
})

describe('MySQL application transport', () => {
  const key = 'BYLINE_DB_MYSQL_CONNECTION_STRING'
  const saved = process.env[key]
  afterEach(() => {
    if (saved === undefined) delete process.env[key]
    else process.env[key] = saved
  })

  function loopbackContext(adminQuery: string, logger?: Logger) {
    delete process.env[key]
    const { ctx, calls } = testContext(
      'mysql',
      { exists: false, objects: [] },
      { port: 3306, logger }
    )
    ctx.state.patchAnswers({ dbHost: '127.0.0.1' })
    ctx.secrets.adminUrl = `mysql://admin:secret@127.0.0.1:3306/mysql${adminQuery}`
    ctx.secrets.dbPassword = 'application-password'
    return { ctx, calls }
  }

  it('uses and records the loopback administrator opt-in for the baseline', async () => {
    const { ctx, calls } = loopbackContext('?allowPublicKeyRetrieval=true')

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('done')
    const baseline = calls.find((call) => call.type === 'baseline')
    expect(baseline?.type === 'baseline' && baseline.args.applicationUrl).toMatch(
      /\/byline\?allowPublicKeyRetrieval=true$/
    )
    expect(ctx.state.get().answers.dbApplicationTransport).toEqual({
      host: '127.0.0.1',
      port: 3306,
      user: 'byline',
      database: 'byline',
      allowPublicKeyRetrieval: true,
    })
  })

  it('ignores and clears an earlier recorded opt-in when a new baseline has none', async () => {
    const { ctx, calls } = loopbackContext('')
    ctx.state.patchAnswers({
      dbApplicationTransport: {
        host: '127.0.0.1',
        port: 3306,
        user: 'byline',
        database: 'byline',
        allowPublicKeyRetrieval: true,
      },
    })

    expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('done')
    const baseline = calls.find((call) => call.type === 'baseline')
    expect(baseline?.type === 'baseline' && baseline.args.applicationUrl).not.toContain('?')
    expect(ctx.state.get().answers.dbApplicationTransport).toBeUndefined()
  })

  it.each([
    ['ssl', 'ssl=%7B%22rejectUnauthorized%22%3Atrue%7D'],
    ['serverPublicKey', 'serverPublicKey=pinned'],
  ])(
    'refuses an explicit application URL combining key retrieval with %s before provisioning',
    async (_label, secured) => {
      const messages: string[] = []
      const { ctx, calls } = loopbackContext(
        '?allowPublicKeyRetrieval=true',
        capturingLogger(messages)
      )
      process.env[key] =
        `mysql://byline:pw@127.0.0.1:3306/byline?allowPublicKeyRetrieval=true&${secured}`

      expect((await dbInitPhase.apply(await dbInitPhase.plan(ctx), ctx)).state).toBe('blocked')
      expect(calls.map((call) => call.type)).toEqual(['inspect'])
      expect(messages.join('\n')).toContain('refuses this URL')
    }
  )
})

function testContext(
  adapter: DatabaseAdapterId,
  inspection: DbTargetInspection,
  options: {
    port: number
    reset?: boolean
    confirmed?: boolean
    force?: boolean
    adminHost?: string
    adminPort?: number
    logger?: Logger
  }
): { ctx: Context; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const provisioners = recordingRegistry(adapter, inspection, calls)
  const ctx = createTestContext(
    {
      dbAdapter: adapter,
      dbHost: 'application-service.test',
      dbPort: options.port,
      dbName: 'byline',
      dbUser: 'byline',
    },
    {
      provisioners,
      reset: options.reset,
      resetConfirmed: options.confirmed ?? options.reset,
      cliFlags: options.force ? { force: true } : {},
      logger: options.logger,
    }
  )
  contexts.push(ctx)
  const protocol = adapter === 'postgres' ? 'postgresql' : 'mysql'
  const adminDatabase = adapter === 'postgres' ? 'postgres' : 'mysql'
  const adminHost = options.adminHost ?? 'application-service.test'
  const adminPort = options.adminPort ?? options.port
  ctx.secrets.adminUrl = `${protocol}://admin:secret@${adminHost}:${adminPort}/${adminDatabase}`
  return { ctx, calls }
}

function recordingRegistry(
  selected: DatabaseAdapterId,
  inspection: DbTargetInspection,
  calls: RecordedCall[]
): DatabaseProvisionerRegistry {
  const make = (adapter: DatabaseAdapterId): DbProvisioner => ({
    adapter,
    async verifyAdminConnection() {
      return `${adapter} test version`
    },
    async inspectTarget(adminUrl, database) {
      if (adapter === selected) calls.push({ type: 'inspect', adminUrl, database })
      return inspection
    },
    async provisionTarget(args) {
      if (adapter === selected) calls.push({ type: 'provision', args })
    },
    async applyBaseline(args) {
      if (adapter === selected) calls.push({ type: 'baseline', args })
    },
  })
  return { postgres: make('postgres'), mysql: make('mysql') }
}

function capturingLogger(messages: string[]): Logger {
  const capture = (message: string) => messages.push(message)
  return {
    info: capture,
    warn: capture,
    error: capture,
    success: capture,
    step: capture,
    raw: capture,
  }
}
