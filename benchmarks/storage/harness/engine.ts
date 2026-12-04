/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Engine selection and benchmark-target guard, shared by every harness command.
 *
 * Every command takes `--engine postgres|mysql` (no default) and reads that
 * engine's connection from `BYLINE_BENCH_POSTGRES_URL` or
 * `BYLINE_BENCH_MYSQL_URL` (optionally from `benchmarks/storage/.env`).
 *
 * `assertBenchTarget()` asks the server which database the connection actually
 * landed in and refuses anything other than `byline_bench_dev`. It checks the
 * server's answer, not the URL text, so a mistyped variable, a proxy or a
 * default database cannot route a seed or teardown into a development or test
 * database.
 */

import { mysqlAdapter } from '@byline/db-mysql'
import { pgAdapter } from '@byline/db-postgres'

import { benchCollections } from './collections.js'

export const BENCH_DATABASE = 'byline_bench_dev'

export type Engine = 'postgres' | 'mysql'

export const ENGINE_URL_VARIABLE: Record<Engine, string> = {
  postgres: 'BYLINE_BENCH_POSTGRES_URL',
  mysql: 'BYLINE_BENCH_MYSQL_URL',
}

export function argValue(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name)
  return idx >= 0 ? args[idx + 1] : undefined
}

/** Parse `--engine`. Exits with usage on a missing or unknown value. */
export function parseEngine(args: string[], usage: string): Engine {
  const engine = argValue(args, '--engine')
  if (engine !== 'postgres' && engine !== 'mysql') {
    console.error(`--engine postgres|mysql is required\nusage: ${usage}`)
    process.exit(1)
  }
  return engine
}

/** The engine's benchmark connection string. Exits if the variable is unset. */
export function connectionFor(engine: Engine): string {
  const variable = ENGINE_URL_VARIABLE[engine]
  const value = process.env[variable]
  if (!value) {
    console.error(`${variable} is not set (see benchmarks/storage/.env.example)`)
    process.exit(1)
  }
  return value
}

/** One row-returning raw query, independent of the adapter's query builder. */
export type RawQuery = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>

export interface BenchEngine {
  engine: Engine
  connectionString: string
  // biome-ignore lint/suspicious/noExplicitAny: the two adapters share IDbAdapter; the harness uses the common surface
  db: any
  /** Raw SQL on the adapter's own pool. `?` placeholders on MySQL, `$n` on PostgreSQL. */
  raw: RawQuery
  /** Server product and version, for the report header. */
  serverVersion(): Promise<string>
  /**
   * Bring the database to steady state after seeding: fresh planner statistics,
   * and on PostgreSQL a vacuum of the dead rows the previous teardown left, so
   * autovacuum is not catching up during the timed samples. Measuring straight
   * after a bulk seed doubled PostgreSQL's 10k filter+sort time.
   */
  analyze(): Promise<void>
  close(): Promise<void>
}

export function openEngine(engine: Engine, connectionString: string): BenchEngine {
  if (engine === 'postgres') {
    const db = pgAdapter({
      connectionString,
      collections: benchCollections,
      defaultContentLocale: 'en',
    })
    const raw: RawQuery = async (sql, params = []) => (await db.pool.query(sql, params)).rows
    return {
      engine,
      connectionString,
      db,
      raw,
      async serverVersion() {
        const [row] = await raw('SHOW server_version')
        return `PostgreSQL ${String(row?.server_version)}`
      },
      async analyze() {
        await raw('VACUUM ANALYZE')
      },
      close: () => db.pool.end(),
    }
  }
  const db = mysqlAdapter({
    connectionString,
    collections: benchCollections,
    defaultContentLocale: 'en',
  })
  const raw: RawQuery = async (sql, params = []) => {
    const [rows] = await db.pool.query(sql, params)
    return rows as Record<string, unknown>[]
  }
  return {
    engine,
    connectionString,
    db,
    raw,
    async serverVersion() {
      const [row] = await raw('SELECT VERSION() AS v')
      return `MySQL ${String(row?.v)}`
    },
    async analyze() {
      const tables = await raw(
        `SELECT table_name AS name FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name LIKE 'byline\\_%'`
      )
      const names = tables.map((t) => `\`${String(t.name)}\``).join(', ')
      if (names) await raw(`ANALYZE TABLE ${names}`)
    },
    close: () => db.pool.end(),
  }
}

/**
 * Refuse to continue unless the server reports `byline_bench_dev` as the
 * connected database. Call before the first read or write.
 */
export async function assertBenchTarget(bench: BenchEngine): Promise<void> {
  const sql =
    bench.engine === 'postgres' ? 'SELECT current_database() AS name' : 'SELECT DATABASE() AS name'
  const [row] = await bench.raw(sql)
  const name = row?.name == null ? null : String(row.name)
  if (name !== BENCH_DATABASE) {
    await bench.close()
    throw new Error(
      `refusing to run: ${bench.engine} connection is on database ${JSON.stringify(name)}, not ${JSON.stringify(BENCH_DATABASE)}`
    )
  }
}
