/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Install core storage into an existing, empty `byline_bench_dev` database.
 *
 * Usage:
 *   pnpm --filter @byline/bench-storage setup:storage -- --engine postgres|mysql
 *
 * The database itself is created once with the server's admin tooling (see
 * the README). This command never creates or drops databases. It checks the
 * connected database is `byline_bench_dev`, then runs the selected adapter's
 * journaled `installCoreStorage`, which is idempotent on a current install.
 */

import { assertBenchTarget, connectionFor, openEngine, parseEngine } from './engine.js'

const args = process.argv.slice(2)
const engine = parseEngine(args, 'setup.ts --engine postgres|mysql')
const connectionString = connectionFor(engine)

async function main() {
  const bench = openEngine(engine, connectionString)
  await assertBenchTarget(bench)
  await bench.close()

  if (engine === 'postgres') {
    const { installCoreStorage } = await import('@byline/db-postgres/migrations')
    const { applied } = await installCoreStorage(connectionString)
    console.log(
      applied.length
        ? `postgres: installed core storage through ${applied.at(-1)}`
        : 'postgres: core storage is current'
    )
  } else {
    const { installCoreStorage } = await import('@byline/db-mysql/migrations')
    const result = await installCoreStorage(connectionString)
    console.log(`mysql: core storage at version ${result.version}`)
  }
}

main().catch((err) => {
  console.error('setup failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
