import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEP_SPECS } from './deps.js'

/**
 * The installer writes an exact `nitro` version into a host that declares
 * none. Byline's suites, including the built-server status check that guards
 * `bylineNitroFeatures()`, run on the version the reference application
 * declares. This test keeps the two the same, so that a dependency update of
 * the reference application cannot leave new hosts on a version nothing here
 * runs against.
 *
 * `apps/webapp/package.json` is an input of this package's test task in
 * `turbo.json`, so a change to it reruns the test instead of replaying a
 * cached pass.
 */
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function declaredVersion(manifestPath: string, name: string): string | undefined {
  const manifest = JSON.parse(readFileSync(resolve(repositoryRoot, manifestPath), 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  return manifest.dependencies?.[name] ?? manifest.devDependencies?.[name]
}

describe('the nitro version the installer writes', () => {
  const pinned = DEP_SPECS.find((spec) => spec.name === 'nitro')?.version

  it('is an exact version', () => {
    expect(pinned).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)
  })

  it('is the version the reference application runs on', () => {
    const reference = declaredVersion('apps/webapp/package.json', 'nitro')
    expect(reference, 'the reference application no longer declares nitro').toBeDefined()
    expect(
      pinned,
      `the installer writes nitro@${pinned}, and the reference application runs nitro@${reference}. ` +
        'Move the version in packages/cli/src/manifest/deps.ts to match, and run ' +
        '`pnpm --filter @byline/webapp test:built-server-status` on it.'
    ).toBe(reference)
  })

  it('reruns when the reference application changes its dependencies', () => {
    const turbo = JSON.parse(readFileSync(resolve(repositoryRoot, 'turbo.json'), 'utf8')) as {
      tasks: Record<string, { inputs?: string[] }>
    }
    expect(turbo.tasks['@byline/cli#test']?.inputs).toContain(
      '$TURBO_ROOT$/apps/webapp/package.json'
    )
  })
})
