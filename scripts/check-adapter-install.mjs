/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Installs each SQL storage adapter from a packed tarball, on its own, and
 * checks what a consumer actually receives.
 *
 * `scripts/adapter-dependency-graph.test.mjs` reads the workspace manifests,
 * so it stops at the first external package and never loads a published
 * entry point. This check packs the adapter and every `@byline/*` package it
 * depends on, installs only those tarballs into an empty project with
 * production dependencies, and then:
 *
 *   - fails if the installed tree holds the admin user interface, the UI
 *     kit, the rich text editor, React or an editor dependency;
 *   - imports the adapter's root and `/admin` entry points from the
 *     installed copy, so a missing file or an unresolved import fails here
 *     and not in a host application.
 *
 * Run it after a build (`pnpm build:packages`). The install reads external
 * packages from the local pnpm store and the registry; the `@byline` scope
 * points at an unreachable registry so a workspace package can only come
 * from a tarball packed here.
 *
 *   node scripts/check-adapter-install.mjs
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGES = join(ROOT, 'packages')

const ADAPTERS = ['@byline/db-postgres', '@byline/db-mysql']
const ENTRY_POINTS = ['', '/admin']

const FORBIDDEN = [
  /^@byline\/admin$/,
  /^@byline\/ui$/,
  /^@byline\/richtext-lexical$/,
  /^react$/,
  /^react-dom$/,
  /^@codemirror\//,
  /^react-diff-viewer-continued$/,
  /^lexical$/,
  /^@lexical\//,
]

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** `@scope+name@1.2.3_peer` and `name@1.2.3` directory names to package names. */
function packageNameOf(storeEntry) {
  const at = storeEntry.indexOf('@', 1)
  return (at === -1 ? storeEntry : storeEntry.slice(0, at)).replace('+', '/')
}

function checkAdapter(adapter, temp) {
  const work = join(temp, adapter.split('/')[1])
  const consumer = join(work, 'consumer')
  mkdirSync(consumer, { recursive: true })

  const archives = new Map()
  const pack = (name) => {
    if (archives.has(name)) return
    const dir = join(PACKAGES, name.slice('@byline/'.length))
    const manifest = readJson(join(dir, 'package.json'))
    assert.equal(manifest.name, name)
    const destination = join(work, `pack-${name.split('/')[1]}`)
    mkdirSync(destination)
    execFileSync('pnpm', ['pack', '--pack-destination', destination], { cwd: dir, stdio: 'pipe' })
    const files = readdirSync(destination)
    assert.equal(files.length, 1, `${name} packed ${files.length} files`)
    archives.set(name, join(destination, files[0]))
    for (const dependency of Object.keys({
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    })) {
      if (dependency.startsWith('@byline/')) pack(dependency)
    }
  }
  pack(adapter)

  const overrides = Object.fromEntries(
    Array.from(archives, ([name, file]) => [name, `file:${file}`])
  )
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({
      name: 'adapter-install-consumer',
      private: true,
      type: 'module',
      dependencies: { [adapter]: overrides[adapter] },
    })
  )
  // JSON is valid YAML, which keeps this script free of a YAML dependency.
  writeFileSync(
    join(consumer, 'pnpm-workspace.yaml'),
    JSON.stringify({ overrides, minimumReleaseAge: 0, autoInstallPeers: true })
  )
  writeFileSync(join(consumer, '.npmrc'), '@byline:registry=http://127.0.0.1:1/\n')
  execFileSync(
    'pnpm',
    ['install', '--prod', '--prefer-offline', '--ignore-scripts', '--no-frozen-lockfile'],
    { cwd: consumer, stdio: 'pipe' }
  )

  const store = join(consumer, 'node_modules', '.pnpm')
  const installed = readdirSync(store)
    .filter((entry) => existsSync(join(store, entry, 'node_modules')))
    .map(packageNameOf)
  const unwanted = [...new Set(installed)].filter((name) =>
    FORBIDDEN.some((pattern) => pattern.test(name))
  )
  assert.deepEqual(unwanted, [], `${adapter} installed ${unwanted.join(', ')}`)

  for (const entry of ENTRY_POINTS) {
    const specifier = `${adapter}${entry}`
    const exported = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const m = await import(${JSON.stringify(specifier)}); console.log(Object.keys(m).length)`,
      ],
      { cwd: consumer, stdio: ['ignore', 'pipe', 'inherit'] }
    )
      .toString()
      .trim()
    assert.ok(Number(exported) > 0, `${specifier} exported nothing`)
  }

  const workspacePackages = [...archives.keys()].sort().join(', ')
  console.log(
    `${adapter}: ${new Set(installed).size} packages installed from ${workspacePackages}; entry points load.`
  )
}

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'byline-adapter-install-')))
try {
  for (const adapter of ADAPTERS) checkAdapter(adapter, temp)
  console.log('Adapter install check passed.')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
