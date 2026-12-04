/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Diagnostic pass for the list read path (spec §4.3). Not a timing benchmark.
 *
 * Usage (from the repository root):
 *   pnpm --filter @byline/bench-storage bench:trace -- --engine postgres|mysql --scale 10000 [--plans]
 *
 * For each list shape it warms the call, then traces ONE call: every statement
 * the adapter issues, with its round-trip time. With `--plans` it replays the
 * count and page statements under the engine's EXPLAIN. Shapes:
 *
 *   - `page` and `filter+sort`: exactly the adapter calls `run-bench.ts` times.
 *   - `filter+sort (SDK defaults)`: the same call with the options the client
 *     SDK passes by default to an admin read (`onMissingLocale: 'fallback'`,
 *     `localeVisibility: 'editorial'`) and `localized: false` on the filter and
 *     sort descriptors, which is what `parseWhere`/`parseSort` produce for the
 *     fixture's non-localized fields. The timed benchmark omits these options.
 *     A localized field would use the per-row eligibility expression instead;
 *     the fixture has none, so that path is not traced here.
 *   - `media page (small collection)`: a page of 20 from `bench-media`, which
 *     holds 1/50th as many documents, to show whether list cost follows the
 *     listed collection or every version in the database.
 *
 * Seed at the same scale first. Emits markdown to stdout.
 */

import { BENCH_ARTICLES_PATH, BENCH_MEDIA_PATH } from './collections.js'
import { argValue, assertBenchTarget, connectionFor, openEngine, parseEngine } from './engine.js'
import { classifyListStatement, explainStatement, traceCall } from './trace.js'

const args = process.argv.slice(2)
const USAGE = 'run-trace.ts --engine postgres|mysql --scale N [--plans] [--warmup 10]'
const engine = parseEngine(args, USAGE)
const scale = Number(argValue(args, '--scale') ?? 0)
const warmup = Number(argValue(args, '--warmup') ?? 10)
const withPlans = args.includes('--plans')
if (!Number.isFinite(scale) || scale <= 0) {
  console.error(`usage: ${USAGE}`)
  process.exit(1)
}

async function main() {
  const bench = openEngine(engine, connectionFor(engine))
  await assertBenchTarget(bench)
  const db = bench.db

  const articles = await db.queries.collections.getCollectionByPath(BENCH_ARTICLES_PATH)
  const media = await db.queries.collections.getCollectionByPath(BENCH_MEDIA_PATH)
  if (!articles || !media) throw new Error('bench collections not found — run seed.ts first')

  const page = {
    collection_id: articles.id as string,
    page: 1,
    pageSize: 20,
    orderBy: 'created_at',
    orderDirection: 'desc',
    locale: 'en',
  }
  const titleFilter = {
    kind: 'field',
    fieldName: 'title',
    storeType: 'text',
    valueColumn: 'value',
    operator: '$contains',
    value: 'storage',
  }
  const viewsSort = {
    fieldName: 'views',
    storeType: 'numeric',
    valueColumn: 'value_integer',
    direction: 'desc',
  }
  const shapes: Array<[string, Record<string, unknown>]> = [
    ['page of 20', page],
    ['filter + sort', { ...page, filters: [titleFilter], sort: viewsSort }],
    [
      'filter + sort (SDK defaults)',
      {
        ...page,
        filters: [{ ...titleFilter, localized: false }],
        sort: { ...viewsSort, localized: false },
        onMissingLocale: 'fallback',
        localeVisibility: 'editorial',
      },
    ],
    ['media page of 20 (small collection)', { ...page, collection_id: media.id as string }],
  ]

  const out: string[] = []
  out.push(`## Statement trace — ${engine}, scale ${scale.toLocaleString()}`)
  out.push('')
  out.push(`- Engine: ${await bench.serverVersion()}`)
  out.push(`- One traced call per shape after ${warmup} warmups. Round trip = driver promise time.`)
  out.push('')

  for (const [label, options] of shapes) {
    for (let i = 0; i < warmup; i++) await db.queries.documents.findDocuments(options)
    let total = 0
    const trace = await traceCall(bench, async () => {
      total = (await db.queries.documents.findDocuments(options)).total as number
    })
    const roundTrips = trace.statements.reduce((sum, s) => sum + s.ms, 0)
    out.push(`### ${label}`)
    out.push('')
    out.push(
      `Wall ${trace.wallMs.toFixed(2)} ms · round trips ${roundTrips.toFixed(2)} ms over ${trace.statements.length} statements · driver, mapping and reconstruction ${(trace.wallMs - roundTrips).toFixed(2)} ms · total=${total}`
    )
    out.push('')
    out.push('| # | Statement | Round trip (ms) |')
    out.push('|---:|---|---:|')
    trace.statements.forEach((s, i) => {
      out.push(`| ${i + 1} | ${classifyListStatement(s.sql)} | ${s.ms.toFixed(2)} |`)
    })
    out.push('')

    if (withPlans) {
      for (const s of trace.statements) {
        const kind = classifyListStatement(s.sql)
        if (kind !== 'count' && kind !== 'page') continue
        out.push(`#### ${label} — ${kind} statement`)
        out.push('')
        out.push('```sql')
        out.push(s.sql.trim())
        out.push('```')
        out.push('')
        out.push(`Bindings: \`${JSON.stringify(s.params)}\``)
        out.push('')
        out.push('```')
        for (const line of await explainStatement(bench, s)) out.push(line)
        out.push('```')
        out.push('')
      }
    }
  }

  process.stdout.write(`${out.join('\n')}\n`)
  await bench.close()
  process.exit(0)
}

main().catch((err) => {
  console.error('trace failed:', err)
  process.exit(1)
})
