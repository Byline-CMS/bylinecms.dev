import { mkdirSync, rmSync, writeFileSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { shouldHaltInit } from '../commands/init.js'
import { runPhase } from '../runner.js'
import { createTestContext } from '../test-helpers.js'
import { seedDocsPhase } from './seed-docs.js'
import type { Context } from '../context.js'
import type { Answers } from '../types.js'

const contexts: Context[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) rmSync(ctx.cwd, { recursive: true, force: true })
})

function context(answers: Answers): Context {
  const ctx = createTestContext(answers)
  contexts.push(ctx)
  return ctx
}

describe('seed-docs phase', () => {
  it('skips cleanly when the examples were declined', async () => {
    // No seed entry, no seeds directory and no env files: the state a host is
    // in after scaffolding without the examples overlay.
    const ctx = context({ examples: false })

    expect(await seedDocsPhase.detect(ctx)).toBe('pending')
    expect(await seedDocsPhase.plan(ctx)).toEqual({ writes: [], commands: [], notes: [] })

    const state = await runPhase(seedDocsPhase, ctx)
    expect(state).toBe('done')
    expect(shouldHaltInit(state)).toBe(false)
    expect(ctx.state.isComplete('seed-docs')).toBe(true)
  })

  it.each([
    ['answered yes', { examples: true }],
    ['not yet answered', {}],
  ] as const)('blocks on a failed preflight when examples are %s', async (_label, answers) => {
    const ctx = context(answers)

    expect(await seedDocsPhase.detect(ctx)).toBe('blocked')
    const state = await runPhase(seedDocsPhase, ctx)
    expect(state).toBe('blocked')
    expect(shouldHaltInit(state)).toBe(true)
    expect(ctx.state.isComplete('seed-docs')).toBe(false)
  })

  it('blocks when the examples are installed but no env file exists', async () => {
    const ctx = context({ examples: true })
    mkdirSync(ctx.resolve('byline/seeds'), { recursive: true })
    writeFileSync(ctx.resolve('byline/seed-docs.ts'), '')
    writeFileSync(ctx.resolve('byline/seeds/docs.ts'), '')

    expect(await seedDocsPhase.detect(ctx)).toBe('blocked')

    writeFileSync(ctx.resolve('.env.local'), 'BYLINE_JWT_SECRET=secret\n')
    expect(await seedDocsPhase.detect(ctx)).toBe('pending')
  })
})
