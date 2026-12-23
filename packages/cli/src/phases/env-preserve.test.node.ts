import { readFileSync, rmSync, writeFileSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { findMissingEnvKeys } from '../commands/setup-checks.js'
import { createTestContext } from '../test-helpers.js'
import { envPhase } from './env.js'
import type { Context } from '../context.js'

const contexts: Context[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) rmSync(ctx.cwd, { recursive: true, force: true })
})

function context(): Context {
  const ctx = createTestContext({
    dbAdapter: 'postgres',
    dbHost: '127.0.0.1',
    dbPort: 5432,
    dbName: 'byline_dev',
    dbUser: 'byline',
  })
  contexts.push(ctx)
  ctx.secrets.dbPassword = 'password'
  return ctx
}

async function runEnv(ctx: Context): Promise<void> {
  expect((await envPhase.apply(await envPhase.plan(ctx), ctx)).state).toBe('done')
}

const PUBLIC_FIXTURE = [
  '# Host application settings',
  'export VITE_SERVER_URL=https://cms.example.test/ # public origin',
  'vite_feature_flag=on',
  '',
].join('\n')

// A commented-out key, an `export` line, a lowercase key, a quoted
// multi-line value whose continuation looks like an assignment, and an
// inline comment.
const SECRET_FIXTURE = [
  '# Local secrets',
  '',
  '# BYLINE_JWT_SECRET=commented-out',
  'export BYLINE_SUPERADMIN_EMAIL=owner@example.test',
  'lowercase_key=value',
  'PRIVATE_KEY="-----BEGIN KEY-----',
  'BYLINE_SUPERADMIN_PASSWORD=inside-a-multi-line-value',
  '-----END KEY-----"',
  "SINGLE='keep # this' # trailing note",
  'API_TOKEN=abc123 # inline comment',
].join('\n')

describe('env phase with existing files', () => {
  it('keeps existing content byte for byte and appends only the missing keys', async () => {
    const ctx = context()
    writeFileSync(ctx.resolve('.env'), PUBLIC_FIXTURE)
    writeFileSync(ctx.resolve('.env.local'), SECRET_FIXTURE)

    await runEnv(ctx)

    // Nothing was missing from `.env`: the `export` form counts as present.
    expect(readFileSync(ctx.resolve('.env'), 'utf8')).toBe(PUBLIC_FIXTURE)

    const secret = readFileSync(ctx.resolve('.env.local'), 'utf8')
    // The fixture has no trailing newline; one is added before the append.
    expect(secret.startsWith(`${SECRET_FIXTURE}\n\n`)).toBe(true)
    expect(secret.endsWith('\n')).toBe(true)

    const appended = secret.slice(SECRET_FIXTURE.length)
    const appendedKeys = [...appended.matchAll(/^([A-Z_]+)=/gm)].map((m) => m[1])
    expect(appendedKeys).toEqual([
      'BYLINE_JWT_SECRET',
      'BYLINE_SUPERADMIN_PASSWORD',
      'BYLINE_DB_POSTGRES_CONNECTION_STRING',
    ])
    // The exported key was detected, not duplicated or overwritten.
    expect(secret.match(/BYLINE_SUPERADMIN_EMAIL=/g)).toHaveLength(1)
    expect(findMissingEnvKeys(ctx)).toEqual([])
  })

  it('is idempotent', async () => {
    const ctx = context()
    writeFileSync(ctx.resolve('.env'), PUBLIC_FIXTURE)
    writeFileSync(ctx.resolve('.env.local'), SECRET_FIXTURE)

    await runEnv(ctx)
    const first = {
      public: readFileSync(ctx.resolve('.env'), 'utf8'),
      secret: readFileSync(ctx.resolve('.env.local'), 'utf8'),
    }
    await runEnv(ctx)

    expect(readFileSync(ctx.resolve('.env'), 'utf8')).toBe(first.public)
    expect(readFileSync(ctx.resolve('.env.local'), 'utf8')).toBe(first.secret)
  })

  it('fills a declared but empty key on its own line', async () => {
    const ctx = context()
    writeFileSync(ctx.resolve('.env'), 'VITE_SERVER_URL=http://localhost:3000/\n')
    const lines = [
      '# header',
      'export BYLINE_SUPERADMIN_EMAIL= # set me',
      'BYLINE_JWT_SECRET=existing-secret',
      'BYLINE_SUPERADMIN_PASSWORD=existing-password',
      'BYLINE_DB_POSTGRES_CONNECTION_STRING=postgres://existing',
      'trailing=kept',
      '',
    ]
    writeFileSync(ctx.resolve('.env.local'), lines.join('\n'))

    await runEnv(ctx)

    lines[1] = 'export BYLINE_SUPERADMIN_EMAIL=admin@byline.local # set me'
    expect(readFileSync(ctx.resolve('.env.local'), 'utf8')).toBe(lines.join('\n'))
  })

  it('treats a key as set or missing by its last declaration', async () => {
    const complete = [
      'BYLINE_JWT_SECRET=existing-secret',
      'BYLINE_SUPERADMIN_PASSWORD=existing-password',
      'BYLINE_DB_POSTGRES_CONNECTION_STRING=postgres://existing',
    ]

    // A value followed by an empty declaration loads as empty.
    const cleared = context()
    writeFileSync(cleared.resolve('.env'), 'VITE_SERVER_URL=http://localhost:3000/\n')
    const clearedLines = [
      'BYLINE_SUPERADMIN_EMAIL=first@byline.local',
      ...complete,
      'BYLINE_SUPERADMIN_EMAIL=',
      '',
    ]
    writeFileSync(cleared.resolve('.env.local'), clearedLines.join('\n'))
    expect(findMissingEnvKeys(cleared)).toContain('BYLINE_SUPERADMIN_EMAIL')

    await runEnv(cleared)
    // Only the final, empty declaration is filled; the earlier one is kept.
    clearedLines[4] = 'BYLINE_SUPERADMIN_EMAIL=admin@byline.local'
    const filled = readFileSync(cleared.resolve('.env.local'), 'utf8')
    expect(filled).toBe(clearedLines.join('\n'))
    expect(findMissingEnvKeys(cleared)).not.toContain('BYLINE_SUPERADMIN_EMAIL')
    await runEnv(cleared)
    expect(readFileSync(cleared.resolve('.env.local'), 'utf8')).toBe(filled)

    // An empty declaration followed by a value loads with the value.
    const set = context()
    writeFileSync(set.resolve('.env'), 'VITE_SERVER_URL=http://localhost:3000/\n')
    const setContents = [
      'BYLINE_SUPERADMIN_EMAIL=',
      ...complete,
      'BYLINE_SUPERADMIN_EMAIL=last@byline.local',
      '',
    ].join('\n')
    writeFileSync(set.resolve('.env.local'), setContents)
    expect(findMissingEnvKeys(set)).not.toContain('BYLINE_SUPERADMIN_EMAIL')
    await runEnv(set)
    expect(readFileSync(set.resolve('.env.local'), 'utf8')).toBe(setContents)
  })

  it('keeps CRLF line endings', async () => {
    const ctx = context()
    writeFileSync(ctx.resolve('.env'), 'VITE_SERVER_URL=http://localhost:3000/\r\n')
    const before = '# header\r\nBYLINE_JWT_SECRET=existing-secret # note\r\nother=1\r\n'
    writeFileSync(ctx.resolve('.env.local'), before)

    await runEnv(ctx)

    const secret = readFileSync(ctx.resolve('.env.local'), 'utf8')
    expect(secret.startsWith(`${before}\r\n`)).toBe(true)
    expect(secret.match(/BYLINE_JWT_SECRET=/g)).toHaveLength(1)
    expect(secret.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })
})
