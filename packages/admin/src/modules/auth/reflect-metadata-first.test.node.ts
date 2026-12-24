/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * Copyright (c) Infonomic Company Limited
 */

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * A bundled production server fails on every request when `tsyringe` is
 * evaluated before the `reflect-metadata` polyfill. Three things together keep
 * the polyfill first, and no unit test can observe the failure itself, because
 * it exists only in a bundle. These tests pin the three things instead.
 * `./reflect-metadata-first.ts` explains the cause.
 */
const here = dirname(fileURLToPath(import.meta.url))
const read = (file: string) => readFileSync(resolve(here, file), 'utf8')

/** Module specifiers in the order the file imports them. */
function importedSpecifiers(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  return [...withoutComments.matchAll(/^import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)].map(
    (match) => match[1] as string
  )
}

describe('the reflect-metadata polyfill order', () => {
  it('is the first import of the module that imports @simplewebauthn/server', () => {
    const specifiers = importedSpecifiers(read('./native-passkey-provider.ts'))
    expect(specifiers[0]).toBe('./reflect-metadata-first.js')
    expect(specifiers).toContain('@simplewebauthn/server')
  })

  it('comes from a module that imports nothing else', () => {
    // Any other import would be evaluated before the polyfill in a bundle.
    expect(importedSpecifiers(read('./reflect-metadata-first.ts'))).toEqual(['reflect-metadata'])
  })

  it('is listed as a side effect, so that a bundler keeps the import', () => {
    const manifest = JSON.parse(read('../../../package.json')) as {
      sideEffects: string[]
      dependencies: Record<string, string>
    }
    expect(manifest.sideEffects).toContain('./dist/modules/auth/reflect-metadata-first.js')
    expect(manifest.dependencies['reflect-metadata']).toBeDefined()
  })

  it('is the only production module that imports @simplewebauthn/server at run time', () => {
    // Another importer could be evaluated before the passkey provider, and it
    // would need the same first import. A type-only import is erased and does
    // not count. This reads the admin package's source only: a second package
    // that imported the library would need the same arrangement of its own.
    const importers = sourceFiles(resolve(here, '../..'))
      .filter((file) => !/\.(test|stories)\.|\.test\.node\./.test(file))
      .filter((file) =>
        /^import\s+(?!type\b)[^'"]*from\s+['"]@simplewebauthn\/server['"]|^import\s+['"]@simplewebauthn\/server['"]|import\(\s*['"]@simplewebauthn\/server['"]\s*\)|require\(\s*['"]@simplewebauthn\/server['"]\s*\)/m.test(
          readFileSync(file, 'utf8')
        )
      )
      .map((file) => relative(here, file).split('\\').join('/'))
    expect(importers).toEqual(['native-passkey-provider.ts'])
  })
})

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}
