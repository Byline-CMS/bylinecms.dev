/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Checks what each publishable package would put in its tarball.
 *
 * `tsc` compiles test files along with everything else, and a `files` entry
 * of `dist` or `src` then publishes them. Each package excludes them with
 * negated globs; this check packs every package without writing a tarball
 * and fails if a test or story file is still listed, so a new package or a
 * rewritten `files` array cannot bring them back.
 *
 * Run it after a build (`pnpm build:packages`): a package that lists `dist`
 * and has none is reported, because an empty `dist` would pass for the wrong
 * reason.
 *
 *   node scripts/check-package-contents.mjs
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGES = join(ROOT, 'packages')

const TEST_FILE = /\.(test|stories)\./

/**
 * Files that match the pattern and are shipped on purpose. The CLI copies its
 * templates into the host application, and two of them are the tests that
 * belong to the scaffolded documentation importer.
 */
const ALLOWED = {
  '@byline/cli': [
    /^dist\/templates\/byline-examples\/scripts\/lib\/mdast-to-lexical\.test\.node\.ts$/,
    /^dist\/templates\/byline-examples\/scripts\/lib\/strip-leading-h1\.test\.node\.ts$/,
  ],
}

const problems = []
let checked = 0

for (const entry of readdirSync(PACKAGES).sort()) {
  const dir = join(PACKAGES, entry)
  let manifest
  try {
    manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  } catch {
    continue
  }
  if (manifest.private === true) continue
  checked++

  const packed = JSON.parse(
    execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString()
  )
  const files = packed[0].files.map((file) => file.path)

  const listsDist = (manifest.files ?? []).some((pattern) => /^dist\/?$/.test(pattern))
  if (listsDist && !files.some((file) => file.startsWith('dist/'))) {
    problems.push(`${manifest.name}: lists dist but has no build output; build before checking`)
    continue
  }

  const allowed = ALLOWED[manifest.name] ?? []
  const unwanted = files.filter(
    (file) => TEST_FILE.test(file) && !allowed.some((pattern) => pattern.test(file))
  )
  if (unwanted.length > 0) {
    const shown = unwanted.slice(0, 5).join(', ')
    const more = unwanted.length > 5 ? `, and ${unwanted.length - 5} more` : ''
    problems.push(`${manifest.name}: ${unwanted.length} test or story file(s): ${shown}${more}`)
  }
}

if (problems.length > 0) {
  console.error('Package contents check failed:')
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error(
    '\nAdd "!**/*.test.*" and "!**/*.stories.*" to the package\'s "files" array, or list a deliberate exception in scripts/check-package-contents.mjs.'
  )
  process.exit(1)
}
console.log(`Package contents check passed: ${checked} package(s), no test or story files.`)
