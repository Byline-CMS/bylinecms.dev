/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Measurement harness.
 *
 * Usage (from the repository root):
 *   pnpm --filter @byline/bench-storage bench -- --engine postgres|mysql --scale 10000
 *
 * Assumes `seed.ts` has been run at the same scale on the same engine. Runs a
 * fixed query mix against the seeded bench collections and reports median /
 * p95 per query across 50 measured iterations (after 10 discarded warmup
 * iterations). Emits markdown to stdout — pipe to `results/` to publish.
 *
 * The July harness also explained three hand-written statements. Those
 * omitted the count, locale lookups and reconstruction the adapter actually
 * runs, so they were removed; plans for the statements the adapter issues
 * come from the separate diagnostic pass.
 */

import { execSync } from 'node:child_process'
import os from 'node:os'

import { populateDocuments } from '@byline/core'

import { BENCH_ARTICLES_PATH, BENCH_MEDIA_PATH, benchCollections } from './collections.js'
import { argValue, assertBenchTarget, connectionFor, openEngine, parseEngine } from './engine.js'

// ---------------------------------------------------------------------------
// CLI + env
// ---------------------------------------------------------------------------

const args = process.argv.slice(2)
const USAGE = 'run-bench.ts --engine postgres|mysql --scale N [--warmup 10] [--iterations 50]'
const engine = parseEngine(args, USAGE)

const scale = Number(argValue(args, '--scale') ?? 0)
const warmup = Number(argValue(args, '--warmup') ?? 10)
const iterations = Number(argValue(args, '--iterations') ?? 50)

if (!Number.isFinite(scale) || scale <= 0) {
  console.error(`usage: ${USAGE}`)
  process.exit(1)
}

const connectionString = connectionFor(engine)

// ---------------------------------------------------------------------------
// Timing helpers
// ---------------------------------------------------------------------------

interface Stats {
  median: number
  p95: number
  min: number
  max: number
  samples: number
}

function summarise(samples: number[]): Stats {
  const sorted = [...samples].sort((a, b) => a - b)
  const pick = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!
  return {
    median: pick(0.5),
    p95: pick(0.95),
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    samples: sorted.length,
  }
}

async function time(fn: () => Promise<unknown>): Promise<number> {
  const t0 = performance.now()
  await fn()
  return performance.now() - t0
}

async function measure(name: string, fn: () => Promise<unknown>): Promise<Stats> {
  for (let i = 0; i < warmup; i++) await fn()
  const samples: number[] = []
  for (let i = 0; i < iterations; i++) {
    samples.push(await time(fn))
  }
  const s = summarise(samples)
  // stderr so it doesn't pollute the markdown report written to stdout
  console.error(`  ${name.padEnd(52)} median=${s.median.toFixed(2)}ms p95=${s.p95.toFixed(2)}ms`)
  return s
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const bench = openEngine(engine, connectionString)
  await assertBenchTarget(bench)
  const db = bench.db

  // Resolve collection IDs.
  const articlesCol = await db.queries.collections.getCollectionByPath(BENCH_ARTICLES_PATH)
  const mediaCol = await db.queries.collections.getCollectionByPath(BENCH_MEDIA_PATH)
  if (!articlesCol || !mediaCol) {
    throw new Error('bench collections not found — run seed.ts --scale N first')
  }
  const articlesCollectionId = articlesCol.id as string
  const mediaCollectionId = mediaCol.id as string

  // Actual fixture counts, so a partial or mismatched seed is visible in the report.
  const countOf = async (collection_id: string) =>
    (await db.queries.documents.findDocuments({ collection_id, page: 1, pageSize: 1 }))
      .total as number
  const articleCount = await countOf(articlesCollectionId)
  const mediaCount = await countOf(mediaCollectionId)
  if (articleCount !== scale) {
    throw new Error(
      `seeded article count ${articleCount} does not match --scale ${scale}; reseed first`
    )
  }

  // Sample a fixture document — pick the 5th from most-recent (arbitrary
  // but reproducible) so the timing target is a real document, not a
  // best-case one.
  const sampleList = await db.queries.documents.findDocuments({
    collection_id: articlesCollectionId,
    page: 1,
    pageSize: 5,
    orderBy: 'created_at',
    orderDirection: 'desc',
  })
  const sampleDoc = sampleList.documents[4] ?? sampleList.documents[0]
  if (!sampleDoc) throw new Error('no seeded articles found')
  const sampleDocumentId = sampleDoc.document_id as string

  // Sample batch: 50 known ids, pulled in one shot from find.
  const batchList = await db.queries.documents.findDocuments({
    collection_id: articlesCollectionId,
    page: 1,
    pageSize: 50,
    orderBy: 'created_at',
    orderDirection: 'desc',
  })
  const batchIds = batchList.documents.map((d: any) => d.document_id as string)

  // Sample population set: 20 docs with hero relations present.
  const populateSourceList = await db.queries.documents.findDocuments({
    collection_id: articlesCollectionId,
    page: 1,
    pageSize: 20,
    orderBy: 'created_at',
    orderDirection: 'desc',
  })

  // ---------------------------------------------------------------------------
  // Fixture sanity checks (untimed). Each engine must return the same shape of
  // results for the timed calls, or the comparison is meaningless.
  // ---------------------------------------------------------------------------

  const titleFilter = {
    kind: 'field',
    fieldName: 'title',
    storeType: 'text',
    valueColumn: 'value',
    operator: '$contains',
    value: 'storage',
  } as const
  const viewsSort = {
    fieldName: 'views',
    storeType: 'numeric',
    valueColumn: 'value_integer',
    direction: 'desc',
  } as const

  const sanity: string[] = []
  function check(label: string, ok: boolean, detail: string) {
    sanity.push(`- ${ok ? 'PASS' : 'FAIL'} — ${label}: ${detail}`)
    if (!ok) throw new Error(`sanity check failed: ${label}: ${detail}`)
  }

  // Seed: topic index 11 of 15 is 'storage', so every i ≡ 11 (mod 15) matches.
  const expectedMatches = scale > 11 ? Math.floor((scale - 1 - 11) / 15) + 1 : 0
  const filtered = await db.queries.documents.findDocuments({
    collection_id: articlesCollectionId,
    page: 1,
    pageSize: 20,
    filters: [titleFilter],
    sort: viewsSort,
    orderBy: 'created_at',
    orderDirection: 'desc',
    locale: 'en',
  })
  check(
    'filter matches',
    filtered.total === expectedMatches,
    `total=${filtered.total}, expected=${expectedMatches}`
  )
  const views = filtered.documents.map((d: any) => d.fields?.views as number)
  check(
    'filter page sorted by views desc',
    filtered.documents.length === Math.min(20, expectedMatches) &&
      views.every((v: number, i: number) => i === 0 || views[i - 1]! >= v),
    `${filtered.documents.length} rows, views=${views.slice(0, 5).join(',')}…`
  )

  const page = await db.queries.documents.findDocuments({
    collection_id: articlesCollectionId,
    page: 1,
    pageSize: 20,
    orderBy: 'created_at',
    orderDirection: 'desc',
    locale: 'en',
  })
  const created = page.documents.map((d: any) => new Date(d.created_at).getTime())
  check(
    'page of 20 ordered by created_at desc',
    page.documents.length === 20 &&
      created.every((t: number, i: number) => i === 0 || created[i - 1]! >= t),
    `${page.documents.length} rows`
  )

  const batch = await db.queries.documents.getDocumentsByDocumentIds({
    collection_id: articlesCollectionId,
    document_ids: batchIds,
    locale: 'en',
  })
  check('batch of 50', batch.length === 50, `returned ${batch.length}`)

  const populateProbe = populateSourceList.documents.map((d: any) =>
    JSON.parse(JSON.stringify(d))
  ) as Array<Record<string, any>>
  await populateDocuments({
    db,
    collections: benchCollections,
    collectionId: articlesCollectionId,
    documents: populateProbe,
    populate: true,
    depth: 2,
    locale: 'en',
  })
  const withHero = populateProbe.filter((d) => d.fields?.hero != null)
  const resolvedHero = withHero.filter(
    (d) => d.fields.hero?._resolved === true && d.fields.hero.document != null
  )
  check(
    'populate resolves hero relations',
    withHero.length > 0 && resolvedHero.length === withHero.length,
    `${resolvedHero.length}/${withHero.length} of ${populateProbe.length} source docs resolved`
  )

  // ---------------------------------------------------------------------------
  // Run the query mix
  // ---------------------------------------------------------------------------

  console.error(`running bench at scale ${scale} (warmup=${warmup}, iters=${iterations})…`)

  const results: Array<{ name: string; stats: Stats }> = []

  results.push({
    name: 'getDocumentById (full reconstruct)',
    stats: await measure('getDocumentById (full)', () =>
      db.queries.documents.getDocumentById({
        collection_id: articlesCollectionId,
        document_id: sampleDocumentId,
        locale: 'en',
        reconstruct: true,
      })
    ),
  })

  results.push({
    name: "getDocumentById (select=['title'])",
    stats: await measure('getDocumentById (title-only)', () =>
      db.queries.documents.getDocumentsByDocumentIds({
        collection_id: articlesCollectionId,
        document_ids: [sampleDocumentId],
        locale: 'en',
        fields: ['title'],
      })
    ),
  })

  results.push({
    name: 'findDocuments (page 1, size 20)',
    stats: await measure('findDocuments (page size 20)', () =>
      db.queries.documents.findDocuments({
        collection_id: articlesCollectionId,
        page: 1,
        pageSize: 20,
        orderBy: 'created_at',
        orderDirection: 'desc',
        locale: 'en',
      })
    ),
  })

  results.push({
    name: "findDocuments (where title $contains 'storage', sort by views desc)",
    stats: await measure('findDocuments (filter+sort)', () =>
      db.queries.documents.findDocuments({
        collection_id: articlesCollectionId,
        page: 1,
        pageSize: 20,
        filters: [
          {
            kind: 'field',
            fieldName: 'title',
            storeType: 'text',
            valueColumn: 'value',
            operator: '$contains',
            value: 'storage',
          },
        ],
        sort: {
          fieldName: 'views',
          storeType: 'numeric',
          valueColumn: 'value_integer',
          direction: 'desc',
        },
        orderBy: 'created_at',
        orderDirection: 'desc',
        locale: 'en',
      })
    ),
  })

  results.push({
    name: 'getDocumentsByDocumentIds (batch of 50)',
    stats: await measure('getDocumentsByDocumentIds (×50)', () =>
      db.queries.documents.getDocumentsByDocumentIds({
        collection_id: articlesCollectionId,
        document_ids: batchIds,
        locale: 'en',
      })
    ),
  })

  results.push({
    name: 'populateDocuments (depth 2, 20 source docs × 1 relation)',
    stats: await measure('populateDocuments (depth 2)', async () => {
      // Clone so each iteration sees fresh, non-populated inputs.
      const docs = populateSourceList.documents.map((d: any) =>
        JSON.parse(JSON.stringify(d))
      ) as Array<Record<string, any>>
      await populateDocuments({
        db,
        collections: benchCollections,
        collectionId: articlesCollectionId,
        documents: docs,
        populate: true,
        depth: 2,
        locale: 'en',
      })
    }),
  })

  // ---------------------------------------------------------------------------
  // Emit markdown report to stdout
  // ---------------------------------------------------------------------------

  const now = new Date().toISOString()
  const cpu = os.cpus()[0]?.model ?? 'unknown'
  const mem = `${Math.round(os.totalmem() / 1024 ** 3)} GB`

  const serverVersion = await bench.serverVersion()
  let revision = 'unknown'
  try {
    revision = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    // Top-level pathspec: the package script's cwd is benchmarks/storage.
    if (execSync("git status --porcelain -- ':/packages'", { encoding: 'utf8' }).trim()) {
      revision += ' (packages/ has uncommitted changes)'
    }
  } catch {
    // not a git checkout
  }

  const out: string[] = []
  out.push(`# Storage benchmark — ${engine}, scale ${scale.toLocaleString()}`)
  out.push('')
  out.push(`- Run at: ${now}`)
  out.push(`- Byline revision: ${revision}`)
  out.push(`- Engine: ${serverVersion}`)
  out.push(`- Platform: ${os.platform()} ${os.arch()} / ${cpu} / ${mem} RAM`)
  out.push(`- Node: ${process.version}`)
  out.push(`- Warmup: ${warmup}, measured iterations: ${iterations}`)
  out.push(
    `- Fixture: ${articleCount.toLocaleString()} articles, ${mediaCount.toLocaleString()} media`
  )
  out.push('')
  out.push('## Fixture sanity checks (untimed)')
  out.push('')
  for (const line of sanity) out.push(line)
  out.push('')
  out.push('## Query timings')
  out.push('')
  out.push('| Query | Median (ms) | p95 (ms) | Min | Max |')
  out.push('|---|---:|---:|---:|---:|')
  for (const { name, stats } of results) {
    out.push(
      `| ${name} | ${stats.median.toFixed(2)} | ${stats.p95.toFixed(2)} | ${stats.min.toFixed(2)} | ${stats.max.toFixed(2)} |`
    )
  }
  out.push('')
  process.stdout.write(out.join('\n') + '\n')
  await bench.close()
  process.exit(0)
}

main().catch((err) => {
  console.error('bench failed:', err)
  process.exit(1)
})
