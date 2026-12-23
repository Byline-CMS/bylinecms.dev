import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { shouldHaltInit } from '../commands/init.js'
import { findBylineDependencyIssues, findMissingBylineDeps } from '../commands/setup-checks.js'
import { checkDependencyVersion, isDependencyVersionCompatible } from '../lib/dependency-version.js'
import { BYLINE_RELEASE_POLICY } from '../lib/release-policy.js'
import {
  BYLINE_ADAPTER_VERSION,
  BYLINE_VERSION,
  DEP_SPECS,
  dependencySpecsFor,
} from '../manifest/deps.js'
import { createTestContext, createTestContextAt } from '../test-helpers.js'
import { depsPhase, validateDependencyPlan, validateDependencyPostconditions } from './deps.js'
import type { Context } from '../context.js'

const contexts: Context[] = []
const roots: string[] = []
const CURRENT_VERSION = BYLINE_VERSION.slice(1)
const [CURRENT_MAJOR, CURRENT_MINOR, CURRENT_PATCH] = CURRENT_VERSION.split('.').map(Number) as [
  number,
  number,
  number,
]
const NEXT_MAJOR_VERSION = `${CURRENT_MAJOR + 1}.0.0`
const SAME_MAJOR_LATER_VERSION = `${CURRENT_MAJOR}.${CURRENT_MINOR}.${CURRENT_PATCH + 1}`
/**
 * Genuinely outside the supported range. The CLI accepts its whole major
 * line, so only a previous major is below the floor — an earlier release
 * within the same major is supported (see EARLIER_SAME_MAJOR_VERSION).
 */
const BELOW_FLOOR_VERSION = `${CURRENT_MAJOR - 1}.0.0`
/** The oldest release this CLI still supports: its own major's baseline. */
const EARLIER_SAME_MAJOR_VERSION = `${CURRENT_MAJOR}.0.0`
afterEach(() => {
  for (const ctx of contexts.splice(0)) rmSync(ctx.cwd, { recursive: true, force: true })
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('Byline dependency compatibility', () => {
  const core = DEP_SPECS.find((spec) => spec.name === '@byline/core')
  if (!core) throw new Error('@byline/core dependency spec is missing')

  it('keeps common Byline packages ranged and database adapters exact', () => {
    expect(BYLINE_VERSION).toBe(BYLINE_RELEASE_POLICY.dependencyRange)
    expect(
      DEP_SPECS.filter((spec) => spec.group === 'byline' && spec.versionPolicy !== 'exact').every(
        (spec) => spec.version === BYLINE_RELEASE_POLICY.dependencyRange
      )
    ).toBe(true)
    const adapters = DEP_SPECS.filter((spec) => spec.versionPolicy === 'exact')
    expect(adapters.map((spec) => spec.name).sort()).toEqual([
      '@byline/db-mysql',
      '@byline/db-postgres',
    ])
    expect(adapters.every((spec) => spec.version === BYLINE_ADAPTER_VERSION)).toBe(true)
  })

  it('selects only the chosen adapter and includes its search provider only with examples', () => {
    const postgresMinimal = dependencySpecsFor({
      dbAdapter: 'postgres',
      examples: false,
    }).map((spec) => spec.name)
    expect(postgresMinimal).toContain('@byline/db-postgres')
    expect(postgresMinimal).not.toContain('@byline/db-mysql')
    expect(postgresMinimal).not.toContain('@byline/search-postgres')
    expect(postgresMinimal).not.toContain('@byline/search-mysql')

    const mysqlExamples = dependencySpecsFor({
      dbAdapter: 'mysql',
      examples: true,
    }).map((spec) => spec.name)
    expect(mysqlExamples).toContain('@byline/db-mysql')
    expect(mysqlExamples).toContain('@byline/search-mysql')
    expect(mysqlExamples).not.toContain('@byline/db-postgres')
    expect(mysqlExamples).not.toContain('@byline/search-postgres')
  })

  it('requires an exact adapter declaration and exact resolved workspace version', () => {
    const adapter = DEP_SPECS.find((spec) => spec.name === '@byline/db-postgres')
    if (!adapter) throw new Error('@byline/db-postgres dependency spec is missing')

    expect(checkDependencyVersion(adapter, BYLINE_ADAPTER_VERSION).status).toBe('compatible')
    for (const declaration of [
      `^${BYLINE_ADAPTER_VERSION}`,
      `~${BYLINE_ADAPTER_VERSION}`,
      `>=${BYLINE_ADAPTER_VERSION} <${CURRENT_MAJOR + 1}`,
      `${CURRENT_MAJOR}.${CURRENT_MINOR}.x`,
      SAME_MAJOR_LATER_VERSION,
      'latest',
    ]) {
      expect(checkDependencyVersion(adapter, declaration).status).toBe('incompatible')
    }
    expect(checkDependencyVersion(adapter, 'workspace:*', BYLINE_ADAPTER_VERSION).status).toBe(
      'compatible'
    )
    expect(checkDependencyVersion(adapter, 'workspace:*', SAME_MAJOR_LATER_VERSION).status).toBe(
      'incompatible'
    )
  })

  it.each([
    [BYLINE_VERSION, true],
    [`~${CURRENT_VERSION}`, true],
    [CURRENT_VERSION, true],
    [SAME_MAJOR_LATER_VERSION, true],
    [`>=${CURRENT_VERSION} <${CURRENT_MAJOR + 1}`, true],
    ['workspace:*', false],
    ['workspace:^', false],
    ['workspace:~', false],
    [`workspace:${BYLINE_VERSION}`, true],
    [`workspace:~${CURRENT_VERSION}`, true],
    [`workspace:${CURRENT_VERSION}`, true],
    [`workspace:^${BELOW_FLOOR_VERSION}`, false],
    [`^${BELOW_FLOOR_VERSION}`, false],
    // An app one release behind this CLI is still supported. `npx` always
    // fetches the newest CLI, so gating on the CLI's own version rejected
    // every app that was not on the latest release.
    [`^${EARLIER_SAME_MAJOR_VERSION}`, true],
    [`workspace:^${EARLIER_SAME_MAJOR_VERSION}`, true],
    [`~${EARLIER_SAME_MAJOR_VERSION}`, true],
    [EARLIER_SAME_MAJOR_VERSION, true],
    [`>=${CURRENT_VERSION}`, false],
    [`^${NEXT_MAJOR_VERSION}`, false],
    [`${BYLINE_VERSION} || ^${NEXT_MAJOR_VERSION}`, false],
    [`npm:@byline/core@${BYLINE_VERSION}`, true],
    [`npm:@byline/core@^${NEXT_MAJOR_VERSION}`, false],
    [`npm:@byline/admin@${BYLINE_VERSION}`, false],
    ['latest', false],
  ])('classifies %s as compatible=%s', (range, compatible) => {
    expect(isDependencyVersionCompatible(core, range)).toBe(compatible)
  })

  it.each(['workspace:*', 'workspace:^', 'workspace:~'])(
    'never replaces the local workspace shorthand %s',
    async (workspaceRange) => {
      const ctx = createTestContext({ examples: false })
      contexts.push(ctx)
      const dependencies = compatibleDependencies()
      dependencies['@byline/core'] = workspaceRange
      writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies }, null, 2)}\n`)
      writeFileSync(ctx.resolve('pnpm-workspace.yaml'), completeWorkspaceYaml())
      const plan = await depsPhase.plan(ctx)
      expect(plan.commands.flatMap((command) => command.args).join(' ')).not.toContain(
        '@byline/core@'
      )
    }
  )

  it('plans upgrades for incompatible declarations and leaves compatible ranges untouched', async () => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = `^${BELOW_FLOOR_VERSION}`
    dependencies['@byline/admin'] = BYLINE_VERSION
    dependencies['@byline/ai'] = `workspace:${BYLINE_VERSION}`
    dependencies['@byline/ui'] = `^${NEXT_MAJOR_VERSION}`
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies }, null, 2)}\n`)

    const plan = await depsPhase.plan(ctx)
    const command = plan.commands.flatMap((item) => item.args).join(' ')
    expect(command).toContain(`@byline/core@${BYLINE_VERSION}`)
    expect(command).not.toContain('@byline/admin@')
    expect(command).not.toContain('@byline/ai@')
    expect(command).toContain(`@byline/ui@${BYLINE_VERSION}`)
    ctx.state.markPhaseComplete('deps')
    expect(await depsPhase.detect(ctx)).toBe('pending')
    expect(findMissingBylineDeps(ctx)?.map((spec) => spec.name)).toContain('@byline/core')
    expect(findMissingBylineDeps(ctx)?.map((spec) => spec.name)).not.toContain('@byline/admin')
    expect(findMissingBylineDeps(ctx)?.map((spec) => spec.name)).not.toContain('@byline/ai')
    expect(findMissingBylineDeps(ctx)?.map((spec) => spec.name)).toContain('@byline/ui')
  })

  it('plans replacement of a pre-existing adapter caret with the exact CLI version', async () => {
    const ctx = createTestContext({ dbAdapter: 'postgres', examples: false })
    contexts.push(ctx)
    const dependencies = compatibleDependencies()
    dependencies['@byline/db-postgres'] = BYLINE_VERSION
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies }, null, 2)}\n`)

    const plan = await depsPhase.plan(ctx)
    expect(plan.commands.flatMap((command) => command.args)).toContain(
      `@byline/db-postgres@${BYLINE_ADAPTER_VERSION}`
    )
  })

  it('writes its pinned nitro version only into a host that declares none', async () => {
    const pinned = DEP_SPECS.find((spec) => spec.name === 'nitro')?.version
    expect(pinned).toBeDefined()

    const fresh = createTestContext({ examples: false })
    contexts.push(fresh)
    writeFileSync(fresh.resolve('package.json'), '{"dependencies":{}}\n')
    const freshPlan = await depsPhase.plan(fresh)
    expect(freshPlan.commands.flatMap((command) => command.args)).toContain(`nitro@${pinned}`)

    // A host created by TanStack Start declares its own nitro. That spec is
    // the host's choice and stays as it is.
    for (const own of ['npm:nitro-nightly@latest', '3.0.1-alpha.2']) {
      const ctx = createTestContext({ examples: false })
      contexts.push(ctx)
      writeFileSync(
        ctx.resolve('package.json'),
        `${JSON.stringify({ dependencies: { nitro: own } }, null, 2)}\n`
      )
      const plan = await depsPhase.plan(ctx)
      const args = plan.commands.flatMap((command) => command.args)
      expect(args.filter((arg) => arg.startsWith('nitro@'))).toEqual([])
      expect(findMissingBylineDeps(ctx)?.map((spec) => spec.name)).not.toContain('nitro')
    }
  })

  it('plans only MySQL database packages for a MySQL example installation', async () => {
    const ctx = createTestContext({ dbAdapter: 'mysql', examples: true })
    contexts.push(ctx)
    writeFileSync(ctx.resolve('package.json'), '{"dependencies":{}}\n')

    const plan = await depsPhase.plan(ctx)
    const planText = plan.commands.flatMap((command) => command.args).join(' ')
    expect(planText).toContain(`@byline/db-mysql@${BYLINE_ADAPTER_VERSION}`)
    expect(planText).toContain(`@byline/search-mysql@${BYLINE_VERSION}`)
    expect(planText).not.toContain('@byline/db-postgres@')
    expect(planText).not.toContain('@byline/search-postgres@')
  })

  it.each([
    [BELOW_FLOOR_VERSION, 'incompatible'],
    [CURRENT_VERSION, 'compatible'],
    [SAME_MAJOR_LATER_VERSION, 'compatible'],
    [NEXT_MAJOR_VERSION, 'incompatible'],
  ] as const)('checks bare workspace links against resolved version %s', async (actual, status) => {
    const ctx = linkedWorkspaceContext(actual)
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = 'workspace:*'
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies }, null, 2)}\n`)

    const plan = await depsPhase.plan(ctx)
    const coreCommand = plan.commands.flatMap((command) => command.args).join(' ')
    expect(coreCommand).not.toContain('@byline/core@')
    expect(await depsPhase.detect(ctx)).toBe(status === 'compatible' ? 'done' : 'pending')
    expect(
      findBylineDependencyIssues(ctx)?.find((issue) => issue.spec.name === '@byline/core')
        ?.compatibility?.status
    ).toBe(status === 'compatible' ? undefined : status)
    const result = await depsPhase.apply(plan, ctx)
    expect(result.state).toBe(status === 'compatible' ? 'done' : 'blocked')
    expect(shouldHaltInit(result.state)).toBe(status !== 'compatible')
  })

  it('keeps an unresolved bare workspace link manual instead of replacing it', async () => {
    const ctx = linkedWorkspaceContext()
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = 'workspace:^'
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies }, null, 2)}\n`)

    const plan = await depsPhase.plan(ctx)
    expect(plan.commands.flatMap((command) => command.args).join(' ')).not.toContain(
      '@byline/core@'
    )
    expect(plan.notes.join('\n')).toContain('could not be resolved locally')
    expect(await depsPhase.detect(ctx)).toBe('pending')
    expect(
      findBylineDependencyIssues(ctx)?.find((issue) => issue.spec.name === '@byline/core')
        ?.compatibility?.status
    ).toBe('unknown')
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
  })

  it('uses included workspace metadata over stale node_modules and ignores excluded duplicates', async () => {
    const ctx = linkedWorkspaceContext(BELOW_FLOOR_VERSION)
    const root = ctx.workspaceRoot
    mkdirSync(join(root, 'packages/excluded-core'), { recursive: true })
    writeFileSync(
      join(root, 'packages/excluded-core/package.json'),
      `${JSON.stringify({ name: '@byline/core', version: NEXT_MAJOR_VERSION })}\n`
    )
    writeFileSync(
      join(root, 'pnpm-workspace.yaml'),
      'packages:\n  - apps/*\n  - packages/*\n  - "!packages/excluded-*"\n'
    )
    mkdirSync(ctx.resolve('node_modules/@byline/core'), { recursive: true })
    writeFileSync(
      ctx.resolve('node_modules/@byline/core/package.json'),
      `${JSON.stringify({ name: '@byline/core', version: SAME_MAJOR_LATER_VERSION })}\n`
    )
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = 'workspace:*'
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies })}\n`)
    expect(await depsPhase.detect(ctx)).toBe('pending')
    const plan = await depsPhase.plan(ctx)
    expect(plan.notes.join('\n')).toContain(
      `resolves to ${BELOW_FLOOR_VERSION}, expected ${BYLINE_RELEASE_POLICY.supportedRange}`
    )
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
  })

  it('does not resolve a package that exists only in an excluded workspace', async () => {
    const ctx = linkedWorkspaceContext()
    mkdirSync(join(ctx.workspaceRoot, 'packages/excluded-core'), { recursive: true })
    writeFileSync(
      join(ctx.workspaceRoot, 'packages/excluded-core/package.json'),
      `${JSON.stringify({ name: '@byline/core', version: SAME_MAJOR_LATER_VERSION })}\n`
    )
    writeFileSync(
      join(ctx.workspaceRoot, 'pnpm-workspace.yaml'),
      'packages:\n  - apps/*\n  - packages/*\n  - "!packages/excluded-*"\n'
    )
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = 'workspace:*'
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies })}\n`)
    const plan = await depsPhase.plan(ctx)
    expect(plan.notes.join('\n')).toContain('could not be resolved locally')
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
  })

  it('treats duplicate included workspace package names as unknown', async () => {
    const ctx = linkedWorkspaceContext(CURRENT_VERSION)
    mkdirSync(join(ctx.workspaceRoot, 'packages/core-copy'), { recursive: true })
    writeFileSync(
      join(ctx.workspaceRoot, 'packages/core-copy/package.json'),
      `${JSON.stringify({ name: '@byline/core', version: SAME_MAJOR_LATER_VERSION })}\n`
    )
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = 'workspace:*'
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies })}\n`)
    const plan = await depsPhase.plan(ctx)
    expect(plan.notes.join('\n')).toContain('could not be resolved locally')
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
  })

  it('detects and applies settings-only allowBuilds changes from planned writes', async () => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    writeFileSync(
      ctx.resolve('package.json'),
      `${JSON.stringify({ dependencies: compatibleDependencies() }, null, 2)}\n`
    )
    writeFileSync(ctx.resolve('pnpm-workspace.yaml'), 'packages:\n  - .\n')

    expect(await depsPhase.detect(ctx)).toBe('pending')
    const plan = await depsPhase.plan(ctx)
    expect(plan.commands).toEqual([])
    expect(plan.writes.map((write) => write.path)).toContain(ctx.resolve('pnpm-workspace.yaml'))
    expect((await depsPhase.apply(plan, ctx)).state).toBe('done')
    expect(readFileSync(ctx.resolve('pnpm-workspace.yaml'), 'utf8')).toContain('allowBuilds:')
    expect(await depsPhase.detect(ctx)).toBe('done')
  })

  it('detects stale package settings and atomically rejects a stale plan', async () => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    const packagePath = ctx.resolve('package.json')
    writeFileSync(
      packagePath,
      `${JSON.stringify(
        {
          dependencies: compatibleDependencies(),
          pnpm: { onlyBuiltDependencies: ['sharp'] },
        },
        null,
        2
      )}\n`
    )
    writeFileSync(ctx.resolve('pnpm-workspace.yaml'), completeWorkspaceYaml())

    expect(await depsPhase.detect(ctx)).toBe('pending')
    const plan = await depsPhase.plan(ctx)
    expect(plan.writes).toHaveLength(1)
    const changed = `${readFileSync(packagePath, 'utf8').trimEnd()}\n `
    writeFileSync(packagePath, changed)
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
    expect(readFileSync(packagePath, 'utf8')).toBe(changed)
  })

  it.each([
    [
      'workspace link',
      (deps: Record<string, string>): void => {
        deps['@byline/core'] = 'workspace:*'
      },
    ],
    [
      'compatible range',
      (deps: Record<string, string>): void => {
        deps['@byline/core'] = BYLINE_VERSION
      },
    ],
    [
      'removed dependency',
      (deps: Record<string, string>): void => {
        delete deps['@byline/core']
      },
    ],
    [
      'added dependency',
      (deps: Record<string, string>): void => {
        deps.clsx = '^2.1.1'
      },
    ],
  ] as const)('blocks stale install candidates after a %s change', async (_name, mutate) => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    ctx.pm = 'npm'
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = `^${BELOW_FLOOR_VERSION}`
    delete dependencies.clsx
    const packagePath = ctx.resolve('package.json')
    writeFileSync(packagePath, `${JSON.stringify({ dependencies }, null, 2)}\n`)
    const plan = await depsPhase.plan(ctx)

    mutate(dependencies)
    const changed = `${JSON.stringify({ dependencies }, null, 2)}\n`
    writeFileSync(packagePath, changed)
    expect(validateDependencyPlan(plan, ctx)).toMatchObject({ valid: false })
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
    expect(readFileSync(packagePath, 'utf8')).toBe(changed)
  })

  it('blocks package-manager changes before settings writes or install commands', async () => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = `^${BELOW_FLOOR_VERSION}`
    writeFileSync(ctx.resolve('package.json'), `${JSON.stringify({ dependencies })}\n`)
    const plan = await depsPhase.plan(ctx)
    expect(plan.writes.some((write) => write.path.endsWith('pnpm-workspace.yaml'))).toBe(true)

    ctx.pm = 'npm'
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
    expect(existsSync(ctx.resolve('pnpm-workspace.yaml'))).toBe(false)
  })

  it('blocks workspace-target changes before root settings writes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'byline-stale-target-'))
    roots.push(root)
    const app = join(root, 'apps/webapp')
    mkdirSync(app, { recursive: true })
    writeFileSync(join(root, 'package.json'), '{"private":true,"workspaces":["apps/*"]}\n')
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n')
    const dependencies = compatibleDependencies()
    dependencies['@byline/core'] = `^${BELOW_FLOOR_VERSION}`
    writeFileSync(join(app, 'package.json'), `${JSON.stringify({ dependencies })}\n`)
    const ctx = createTestContextAt(app, { examples: false })
    contexts.push(ctx)
    ctx.pm = 'pnpm'
    const plan = await depsPhase.plan(ctx)

    const changedWorkspace = 'packages:\n  - other/*\n'
    writeFileSync(join(root, 'pnpm-workspace.yaml'), changedWorkspace)
    expect((await depsPhase.apply(plan, ctx)).state).toBe('blocked')
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toBe(changedWorkspace)
    expect(existsSync(join(app, 'pnpm-workspace.yaml'))).toBe(false)
  })

  it.each(['false', 'null', '"yes"'])('repairs non-true allowBuilds values (%s)', async (value) => {
    const ctx = createTestContext({ examples: false })
    contexts.push(ctx)
    writeFileSync(
      ctx.resolve('package.json'),
      `${JSON.stringify({ dependencies: compatibleDependencies() }, null, 2)}\n`
    )
    writeFileSync(
      ctx.resolve('pnpm-workspace.yaml'),
      [
        'allowBuilds:',
        `  "@google/genai": ${value}`,
        '  esbuild: true',
        '  protobufjs: true',
        '  sharp: true',
        '',
      ].join('\n')
    )
    expect(await depsPhase.detect(ctx)).toBe('pending')
    const plan = await depsPhase.plan(ctx)
    expect(
      plan.writes.find((write) => write.path.endsWith('pnpm-workspace.yaml'))?.contents
    ).toContain('"@google/genai": true')
    expect((await depsPhase.apply(plan, ctx)).state).toBe('done')
    expect(await depsPhase.detect(ctx)).toBe('done')
  })

  it('blocks missing postconditions and manual invalid settings', async () => {
    const missing = createTestContext({ examples: false })
    contexts.push(missing)
    missing.pm = 'npm'
    writeFileSync(missing.resolve('package.json'), '{"dependencies":{}}\n')
    expect(validateDependencyPostconditions(missing)).toMatchObject({ valid: false })

    const incomplete = createTestContext({ examples: false })
    contexts.push(incomplete)
    writeFileSync(
      incomplete.resolve('package.json'),
      `${JSON.stringify({ dependencies: compatibleDependencies() })}\n`
    )
    writeFileSync(incomplete.resolve('pnpm-workspace.yaml'), 'allowBuilds: false\n')
    expect(validateDependencyPostconditions(incomplete)).toEqual({
      valid: false,
      reason: 'required dependency settings remain incomplete',
    })
    const plan = await depsPhase.plan(incomplete)
    expect((await depsPhase.apply(plan, incomplete)).state).toBe('blocked')
  })

  it('includes mdast-util-to-string only for import-docs installs', async () => {
    const without = createTestContext({ importDocs: false })
    contexts.push(without)
    writeFileSync(without.resolve('package.json'), '{"dependencies":{}}\n')
    expect(JSON.stringify(await depsPhase.plan(without))).not.toContain('mdast-util-to-string')

    const withDocs = createTestContext({ importDocs: true })
    contexts.push(withDocs)
    writeFileSync(withDocs.resolve('package.json'), '{"dependencies":{}}\n')
    expect(JSON.stringify(await depsPhase.plan(withDocs))).toContain('mdast-util-to-string')
  })
})

function compatibleDependencies(): Record<string, string> {
  return Object.fromEntries(
    DEP_SPECS.filter((spec) => !spec.optional).map((spec) => [spec.name, spec.version])
  )
}

function completeWorkspaceYaml(): string {
  return `allowBuilds:\n${['@google/genai', 'esbuild', 'protobufjs', 'sharp']
    .map((name) => `  ${JSON.stringify(name)}: true`)
    .join('\n')}\n`
}

function linkedWorkspaceContext(version?: string): Context {
  const root = mkdtempSync(join(tmpdir(), 'byline-linked-workspace-'))
  roots.push(root)
  const app = join(root, 'apps/webapp')
  mkdirSync(app, { recursive: true })
  writeFileSync(
    join(root, 'package.json'),
    '{"private":true,"workspaces":["apps/*","packages/*"]}\n'
  )
  writeFileSync(
    join(root, 'pnpm-workspace.yaml'),
    `packages:\n  - apps/*\n  - packages/*\n${completeWorkspaceYaml()}`
  )
  if (version) {
    mkdirSync(join(root, 'packages/core'), { recursive: true })
    writeFileSync(
      join(root, 'packages/core/package.json'),
      `${JSON.stringify({ name: '@byline/core', version })}\n`
    )
  }
  const ctx = createTestContextAt(app, { examples: false })
  contexts.push(ctx)
  ctx.pm = 'pnpm'
  return ctx
}
