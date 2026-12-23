/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Guards the production dependency graph of the database adapters.
 *
 * An adapter needs the administrative repository contracts, which live in
 * `@byline/auth/admin-store`. It must not depend on `@byline/admin`, which
 * owns the admin user interface and brings the editor dependencies and a
 * React peer with it. Installing an adapter for a headless deployment or a
 * migration job should not pull any of that in.
 *
 * The graph is read from the workspace manifests: starting at each adapter,
 * follow `dependencies`, `peerDependencies` and `optionalDependencies`
 * through every workspace package they name. That is what a registry install
 * of the published adapter resolves, without needing the packages to be
 * published first. `devDependencies` are not followed: the adapters' own
 * tests may use `@byline/admin`.
 *
 * Run with `pnpm test:scripts`.
 */

import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGES = join(ROOT, 'packages')

const ADAPTERS = ['@byline/db-postgres', '@byline/db-mysql']

/** Packages that must not appear anywhere in an adapter's production graph. */
const FORBIDDEN = [
  /^@byline\/admin$/,
  /^@byline\/ui$/,
  /^@byline\/richtext-lexical$/,
  /^react$/,
  /^react-dom$/,
  /^@codemirror\//,
  /^react-diff-viewer-continued$/,
]

const PRODUCTION_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies']

function workspacePackages() {
  const byName = new Map()
  for (const entry of readdirSync(PACKAGES)) {
    const manifestPath = join(PACKAGES, entry, 'package.json')
    let manifest
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch {
      continue
    }
    byName.set(manifest.name, { dir: join(PACKAGES, entry), manifest })
  }
  return byName
}

/** Every package name reachable from `start`, mapped to the chain that reaches it. */
function productionGraph(start, workspace) {
  const reached = new Map([[start, [start]]])
  const queue = [start]
  while (queue.length > 0) {
    const name = queue.shift()
    const pkg = workspace.get(name)
    // An external package: its own dependencies are not in this repository.
    if (pkg == null) continue
    for (const field of PRODUCTION_FIELDS) {
      for (const dependency of Object.keys(pkg.manifest[field] ?? {})) {
        if (reached.has(dependency)) continue
        reached.set(dependency, [...reached.get(name), dependency])
        queue.push(dependency)
      }
    }
  }
  return reached
}

function sourceFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) {
      if (entry !== 'tests' && entry !== 'node_modules') out.push(...sourceFiles(path))
    } else if (/\.tsx?$/.test(entry) && !/\.test\./.test(entry)) {
      out.push(path)
    }
  }
  return out
}

describe('database adapter production dependencies', () => {
  const workspace = workspacePackages()

  for (const adapter of ADAPTERS) {
    it(`${adapter} does not reach the admin interface or its editor dependencies`, () => {
      assert.ok(workspace.has(adapter), `${adapter} is not a workspace package`)
      const graph = productionGraph(adapter, workspace)
      const found = [...graph.entries()]
        .filter(([name]) => FORBIDDEN.some((pattern) => pattern.test(name)))
        .map(([, chain]) => chain.join(' -> '))
      assert.deepEqual(found, [])
    })

    it(`${adapter} source imports nothing from @byline/admin`, () => {
      const { dir } = workspace.get(adapter)
      const importing = sourceFiles(join(dir, 'src')).filter((file) =>
        /from\s+['"]@byline\/admin(\/[^'"]*)?['"]/.test(readFileSync(file, 'utf8'))
      )
      assert.deepEqual(
        importing.map((file) => file.slice(ROOT.length + 1)),
        []
      )
    })

    it(`${adapter} declares every @byline package its source imports`, () => {
      const { dir, manifest } = workspace.get(adapter)
      const declared = new Set(PRODUCTION_FIELDS.flatMap((f) => Object.keys(manifest[f] ?? {})))
      const imported = new Set()
      for (const file of sourceFiles(join(dir, 'src'))) {
        for (const match of readFileSync(file, 'utf8').matchAll(
          /from\s+['"](@byline\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g
        )) {
          imported.add(match[1])
        }
      }
      imported.delete(adapter)
      assert.deepEqual(
        [...imported].filter((name) => !declared.has(name)),
        []
      )
    })
  }
})
