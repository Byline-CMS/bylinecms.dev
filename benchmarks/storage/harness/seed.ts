/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Seed harness.
 *
 * Usage (from the repository root):
 *   pnpm --filter @byline/bench-storage seed -- --engine postgres --scale 10000
 *   pnpm --filter @byline/bench-storage seed -- --engine mysql --teardown
 *
 * Idempotent: on start, drops existing bench collections (cascade to all
 * documents and store rows via the FK graph) and recreates them before
 * seeding. Safe to rerun.
 *
 * The connection comes from BYLINE_BENCH_POSTGRES_URL or BYLINE_BENCH_MYSQL_URL
 * (see engine.ts). Nothing is read or written until the server confirms the
 * connection is on `byline_bench_dev`.
 */

import { BENCH_ARTICLES_PATH, BENCH_MEDIA_PATH, BenchArticles, BenchMedia } from './collections.js'
import {
  argValue,
  assertBenchTarget,
  BENCH_DATABASE,
  connectionFor,
  openEngine,
  parseEngine,
} from './engine.js'

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2)
const USAGE =
  'seed.ts --engine postgres|mysql --scale N [--chunk 40] | --engine postgres|mysql --teardown'
const engine = parseEngine(args, USAGE)

const teardownOnly = args.includes('--teardown')
const scale = Number(argValue(args, '--scale') ?? 1000)
const chunkSize = Number(argValue(args, '--chunk') ?? 40)

if (!teardownOnly && (!Number.isFinite(scale) || scale <= 0)) {
  console.error(`usage: ${USAGE}`)
  process.exit(1)
}

const connectionString = connectionFor(engine)

// ---------------------------------------------------------------------------
// Deterministic content generators
//
// We seed deterministically so two runs at the same scale produce the same
// fixture — important for comparing results across sessions or machines.
// ---------------------------------------------------------------------------

const TOPICS = [
  'architecture',
  'caching',
  'data model',
  'indexing',
  'latency',
  'migrations',
  'partitioning',
  'performance',
  'reliability',
  'scaling',
  'search',
  'storage',
  'throughput',
  'versioning',
  'workflow',
]

const ADJECTIVES = [
  'Adaptive',
  'Canonical',
  'Deterministic',
  'Elastic',
  'Hybrid',
  'Immutable',
  'Layered',
  'Native',
  'Observable',
  'Persistent',
  'Responsive',
  'Scalable',
  'Typed',
  'Unified',
  'Versioned',
]

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0')
}

function articleContent(
  i: number,
  mediaIds: Array<{ document_id: string; collection_id: string }>
) {
  const topic = TOPICS[i % TOPICS.length]!
  const adj = ADJECTIVES[(i * 7) % ADJECTIVES.length]!
  const title = `${adj} ${topic.replace(/\b\w/g, (c) => c.toUpperCase())} ${pad(i, 6)}`
  const path = `bench-article-${pad(i, 6)}`
  const slug = path
  const summary = `A deterministic summary about ${topic}. Document number ${i + 1}. Used to exercise text search and textArea storage under realistic scale.`
  const bodyText = `Paragraph ${i + 1} concerning ${topic}. The ${adj.toLowerCase()} approach to this problem is well documented. See also related notes on ${TOPICS[(i + 1) % TOPICS.length]} and ${TOPICS[(i + 2) % TOPICS.length]}.`
  const body = {
    root: {
      children: [
        {
          children: [
            {
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text: bodyText,
              type: 'text',
              version: 1,
            },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          type: 'paragraph',
          version: 1,
          textFormat: 0,
          textStyle: '',
        },
      ],
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  }

  // Deterministic spread: views 0-999, rating 0.0-5.0, published over 2 years.
  const views = (i * 37) % 1000
  const rating = Number((((i * 13) % 51) / 10).toFixed(1))
  const publishedAt = new Date(Date.UTC(2024, 0, 1) + ((i * 86400000) % (730 * 86400000)))
  const featured = i % 11 === 0

  const base: Record<string, unknown> = {
    title,
    path,
    slug,
    summary,
    body,
    views,
    rating,
    published_at: publishedAt,
    featured,
  }

  // Every 3rd article gets a hero image; cycle through the media pool.
  // Omit the key entirely rather than passing null — the relation field is
  // optional, so a missing key stores no row in `store_relation`.
  if (i % 3 === 0 && mediaIds.length > 0) {
    const m = mediaIds[i % mediaIds.length]!
    base.hero = {
      targetDocumentId: m.document_id,
      targetCollectionId: m.collection_id,
    }
  }

  return base
}

function mediaContent(i: number) {
  const title = `Bench Media ${pad(i, 6)}`
  const path = `bench-media-${pad(i, 6)}`
  const caption = `Caption text for media item ${i + 1}.`
  return { title, path, caption }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const bench = openEngine(engine, connectionString)
  await assertBenchTarget(bench)
  const db = bench.db

  console.log(`${engine}: connected to ${BENCH_DATABASE}`)

  // --- Teardown any pre-existing bench collections (cascade removes docs).
  for (const path of [BENCH_ARTICLES_PATH, BENCH_MEDIA_PATH]) {
    const existing = await db.queries.collections.getCollectionByPath(path)
    if (existing) {
      console.log(`tearing down existing collection '${path}' (id=${existing.id})`)
      await db.commands.collections.delete(existing.id as string)
    }
  }

  if (teardownOnly) {
    console.log('teardown complete')
    await bench.close()
    process.exit(0)
  }

  // --- Register fresh bench collections.
  const mediaCreated = await db.commands.collections.create(BENCH_MEDIA_PATH, BenchMedia)
  const mediaCollectionId = mediaCreated[0]!.id as string
  const mediaCollectionVersion = (mediaCreated[0]!.version as number | undefined) ?? 1
  const articlesCreated = await db.commands.collections.create(BENCH_ARTICLES_PATH, BenchArticles)
  const articlesCollectionId = articlesCreated[0]!.id as string
  const articlesCollectionVersion = (articlesCreated[0]!.version as number | undefined) ?? 1

  console.log(
    `created collections: ${BENCH_MEDIA_PATH}=${mediaCollectionId} ${BENCH_ARTICLES_PATH}=${articlesCollectionId}`
  )

  // --- Seed media pool (size = scale / 50, min 20).
  const mediaCount = Math.max(20, Math.floor(scale / 50))
  console.log(`seeding ${mediaCount} media documents…`)
  const mediaIds: Array<{ document_id: string; collection_id: string }> = []
  const mediaStart = performance.now()
  for (let i = 0; i < mediaCount; i += chunkSize) {
    const batch = Array.from({ length: Math.min(chunkSize, mediaCount - i) }, (_, j) => i + j)
    const results = await Promise.all(
      batch.map((idx) => {
        const data = mediaContent(idx)
        return db.commands.documents.createDocumentVersion({
          collectionId: mediaCollectionId,
          collectionVersion: mediaCollectionVersion,
          collectionConfig: BenchMedia,
          action: 'create',
          documentData: data,
          path: data.path,
          locale: 'en',
        })
      })
    )
    for (const r of results) {
      mediaIds.push({
        document_id: r.document.document_id as string,
        collection_id: mediaCollectionId,
      })
    }
  }
  const mediaElapsed = performance.now() - mediaStart
  console.log(`media seeded: ${mediaCount} in ${(mediaElapsed / 1000).toFixed(1)}s`)

  // --- Seed articles.
  console.log(`seeding ${scale} article documents (chunk=${chunkSize})…`)
  const articleStart = performance.now()
  let completed = 0
  const progressInterval = Math.max(500, Math.floor(scale / 20))

  for (let i = 0; i < scale; i += chunkSize) {
    const batch = Array.from({ length: Math.min(chunkSize, scale - i) }, (_, j) => i + j)
    await Promise.all(
      batch.map((idx) => {
        const data = articleContent(idx, mediaIds)
        return db.commands.documents.createDocumentVersion({
          collectionId: articlesCollectionId,
          collectionVersion: articlesCollectionVersion,
          collectionConfig: BenchArticles,
          action: 'create',
          documentData: data,
          path: data.path as string,
          locale: 'en',
        })
      })
    )
    completed += batch.length
    if (completed % progressInterval < chunkSize || completed === scale) {
      const elapsed = (performance.now() - articleStart) / 1000
      const rate = completed / elapsed
      const eta = (scale - completed) / rate
      console.log(
        `  ${completed}/${scale} (${rate.toFixed(0)} docs/s, eta ${eta.toFixed(0)}s, elapsed ${elapsed.toFixed(0)}s)`
      )
    }
  }
  const articleElapsed = performance.now() - articleStart
  console.log(
    `articles seeded: ${scale} in ${(articleElapsed / 1000).toFixed(1)}s (${(scale / (articleElapsed / 1000)).toFixed(0)} docs/s)`
  )

  // Steady state before anyone measures (see BenchEngine.analyze).
  const analyzeStart = performance.now()
  await bench.analyze()
  console.log(`analyzed in ${((performance.now() - analyzeStart) / 1000).toFixed(1)}s`)

  await bench.close()
  process.exit(0)
}

main().catch((err) => {
  console.error('seed failed:', err)
  process.exit(1)
})
