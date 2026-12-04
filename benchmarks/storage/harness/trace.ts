/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Diagnostic statement trace for one adapter call (spec §4.3).
 *
 * `traceCall` temporarily wraps the adapter pool's `query` (and, on MySQL,
 * `execute`) to record every statement the adapter issues during one call:
 * its SQL text, bindings and round-trip time. The wrapper is removed before
 * `traceCall` returns, so timed samples never run through it.
 *
 * Round-trip time is what the driver promise takes to settle: network,
 * server execution and driver row parsing. Everything else in the call's wall
 * time (Drizzle query building, row mapping, `reconstructDocuments`, locale
 * resolution) is reported together as "driver, mapping and reconstruction".
 *
 * `explainStatement` replays one recorded statement under the engine's
 * EXPLAIN on the un-wrapped pool.
 */

import type { BenchEngine } from './engine.js'

export interface TracedStatement {
  sql: string
  params: unknown[]
  ms: number
}

export interface CallTrace {
  wallMs: number
  statements: TracedStatement[]
}

type AnyFn = (...args: any[]) => any

function splitQueryArgs(args: unknown[]): { sql: string; params: unknown[] } {
  const [first, second] = args as [unknown, unknown]
  if (typeof first === 'string') return { sql: first, params: Array.isArray(second) ? second : [] }
  const cfg = first as { text?: string; sql?: string; values?: unknown[] }
  const sql = cfg.text ?? cfg.sql ?? String(first)
  const params = Array.isArray(second) ? second : (cfg.values ?? [])
  return { sql, params }
}

export async function traceCall(
  bench: BenchEngine,
  call: () => Promise<unknown>
): Promise<CallTrace> {
  const pool = bench.db.pool as Record<string, AnyFn>
  const methods = bench.engine === 'mysql' ? ['query', 'execute'] : ['query']
  const originals = new Map<string, AnyFn>()
  const statements: TracedStatement[] = []

  for (const name of methods) {
    const original = pool[name]
    if (typeof original !== 'function') throw new Error(`pool has no ${name}() to trace`)
    originals.set(name, original)
    pool[name] = function (this: unknown, ...args: unknown[]) {
      const t0 = performance.now()
      const result = original.apply(pool, args)
      const record = () => statements.push({ ...splitQueryArgs(args), ms: performance.now() - t0 })
      if (result && typeof result.then === 'function') {
        return result.then(
          (value: unknown) => {
            record()
            return value
          },
          (err: unknown) => {
            record()
            throw err
          }
        )
      }
      record()
      return result
    }
  }

  const t0 = performance.now()
  try {
    await call()
  } finally {
    for (const [name, original] of originals) pool[name] = original
  }
  return { wallMs: performance.now() - t0, statements }
}

export async function explainStatement(
  bench: BenchEngine,
  statement: TracedStatement
): Promise<string[]> {
  if (bench.engine === 'postgres') {
    const rows = await bench.raw(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${statement.sql}`,
      statement.params
    )
    return rows.map((r) => String(r['QUERY PLAN']))
  }
  const rows = await bench.raw(`EXPLAIN ANALYZE ${statement.sql}`, statement.params)
  return String(Object.values(rows[0] ?? {})[0] ?? '').split('\n')
}

/** Classify a list-call statement for the report. */
export function classifyListStatement(sql: string): string {
  const s = sql.replace(/\s+/g, ' ').trim()
  if (/^select (cast\()?count\(\*\)/i.test(s)) return 'count'
  if (/byline_document_version_locales/i.test(s) && !/union all/i.test(s)) return 'locales (ledger)'
  if (/byline_document_available_locales/i.test(s) && !/union all/i.test(s))
    return 'locales (advertised)'
  if (/union all/i.test(s)) return 'field values (store union)'
  if (/byline_store_meta/i.test(s)) return 'meta rows'
  if (/\blimit\b/i.test(s) && /\boffset\b/i.test(s)) return 'page'
  return 'other'
}
