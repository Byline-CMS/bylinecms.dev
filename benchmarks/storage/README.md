# Storage Benchmarks

Indicative numbers for the EAV-per-type storage layer (7-way `UNION ALL`
over `store_text`, `store_numeric`, `store_boolean`, `store_datetime`,
`store_json`, `store_file`, `store_relation`, plus `store_meta`) at
realistic document counts.

---

## Why these benchmarks exist

Applications can cache content in memory, at a reverse proxy or in the browser. Hit rates vary by host. This harness measures storage calls directly, including list pages whose filters and sort order vary between requests.

That makes these benchmarks less about a production performance gate
and more about three things:

1. **Cold-path latency.** The first unique visitor to a new version
   pays the cost. We want this to feel snappy, not glacial.
2. **Cache stampede behaviour.** Bulk publish / invalidation events
   can briefly push many concurrent misses through storage at once.
   Knowing per-query cold latency bounds cache-stampede blast radius.
3. **List-view cache-miss path.** Single-document reads key cleanly
   on `document_version_id`, but list views with arbitrary
   filter/sort combinations have a combinatorial cache-key space and
   are harder to cache as aggressively — making their raw query
   performance more operationally relevant.

They also serve as a **fit-for-purpose indicator** for users evaluating
Byline: "can this architecture handle my site shape?" Publishing
reproducible numbers lets a prospective user answer that themselves.

A typical Byline deployment is well under 10,000 documents, often
counting versions. We benchmark higher than that deliberately — if
performance only becomes interesting at 50k+, most deployments never
approach the inflection point, and that itself is a useful thing to
publish.

---

## The December 2026 refresh and what remains

The December 2026 refresh measured PostgreSQL and MySQL side by side, which closed the [MySQL comparison (#53)](https://github.com/Byline-CMS/bylinecms.dev/issues/53). It kept the July fixture and query shapes, measured 1k to 20k articles as the realistic range and 100k as a theoretical point, and added a statement trace with query plans. The [Results](#results) section links each file.

The [read-path code review](./results/2026-12-read-path-review.md) turned the trace into proposals. The 5 December sweep and trace ran at revision `e9ae6fc0`. Four list-read changes then shipped in v6.16.0: the count no longer evaluates the sort join, `findOne` skips the count, list reads number only the listed collection's versions, and PostgreSQL returns the page and its total from one statement. A second sweep on 7 December measured v7.0.0 with those changes in place, and compared the two revisions in one session at 10k.

The following work remains open:

- **Deferring the PostgreSQL `byline_documents` join until after `LIMIT`** ([#40](https://github.com/Byline-CMS/bylinecms.dev/issues/40)). The trigger for taking it up is a real large-collection deployment reporting slow admin list pagination.
- **Partitioning the current-version views by collection** ([#114](https://github.com/Byline-CMS/bylinecms.dev/issues/114)).
- **A single-statement page and total on MySQL, concurrent independent reads, and shared query-building SQL** ([#115](https://github.com/Byline-CMS/bylinecms.dev/issues/115)).
- **Writes on MySQL.** `bench:save` runs on PostgreSQL only.

## Scope

**In scope:**

- Cold-query latency against a realistic collection schema that
  exercises 5+ of the 7 store tables.
- Per-query timing distributions (median, p95) under a deterministic
  warmup → measurement protocol.
- `EXPLAIN (ANALYZE, BUFFERS)` output for the primary query shapes,
  so future work can inspect plan stability.
- Scales from 1k to 100k documents, tracking how latency curves
  move.

**Out of scope:**

- Warm-cache / reverse-proxy / browser-cache benchmarks — those
  concern whole-application delivery, not the storage layer.
- Concurrent-client load tests. The root `benchmarks/*.txt` files
  already cover HTTP-tier concurrency with autocannon.
- Multi-host / network-tier numbers — environment-dependent, not
  storage-architecture information.
- Write throughput. Byline writes are editor-driven; bulk-import
  paths are a separate concern.

---

## Platform

The April and July read sweeps ran on an **Apple M1 Pro MacBook Pro**
against local Dockerised PostgreSQL 17. The November save measurement and the
December read sweep used an **Apple M5 Max** with local Dockerised PostgreSQL
18.4 and MySQL 9.7.1. Both ran at image-default settings when checked on 5 December;
MySQL's settings were not re-read for the 7 December sweep. These are developer machines.
They are fast enough to show real performance characteristics, but nothing like
a tuned production database host.

**Treat the absolute numbers here as indicative, not authoritative.**
What matters is:

- the **shape of the curve** as document count scales
- the **relative cost** of each query type at a given scale
- the **ratio** between selective and full-reconstruction reads

Anyone considering a production deployment should re-run these same
harness scripts on their target infrastructure — the methodology
transfers even when the machine doesn't.

---

## Collection schema

A single `bench-articles` collection, plus a small `bench-media`
collection to provide relation targets. The article schema spans five
of the seven store tables so no single store becomes an outlier:

| Field | Type | Store |
|---|---|---|
| `title` | text | `store_text` |
| `slug` | text | `store_text` |
| `summary` | textArea | `store_text` |
| `body` | richText | `store_json` |
| `views` | integer | `store_numeric` |
| `rating` | float | `store_numeric` |
| `published_at` | datetime | `store_datetime` |
| `featured` | checkbox | `store_boolean` |
| `hero` | relation → bench-media | `store_relation` |

That's ~9 store rows per document, plus ~1 media document per 50
articles (for relation targets), plus the row in `document_versions`.

---

## Query mix

Each measured across **10 warmup iterations → 50 measured iterations**,
reported as median and p95:

| Query | What it exercises |
|---|---|
| `getDocumentById` (full) | 7-way `UNION ALL` cold path, full reconstruction |
| `getDocumentById` (select = ['title']) | Selective field loading, one store |
| `findDocuments` (page 1, size 20) | Primary list-view path |
| `findDocuments` with `$contains` + sort by numeric | Field filter + LATERAL sort join |
| `getDocumentsByDocumentIds` (batch of 50) | Populate-style batch fetch |
| `populateDocuments` depth 2, 20 source docs × 1 relation | Cross-collection fan-out |

---

## How to run

The harness runs against PostgreSQL or MySQL. Every command needs `--engine postgres` or `--engine mysql`; there is no default.

### One-time setup

1. **Create `byline_bench_dev` on each server** using the server's own admin tools. The harness never creates or drops databases. With the repository's Docker helpers, run:

   ```sh
   docker exec byline_dev_postgres psql -U postgres -c "CREATE DATABASE byline_bench_dev WITH OWNER byline"
   docker exec byline_dev_postgres psql -U postgres -d byline_bench_dev -c "CREATE EXTENSION IF NOT EXISTS pgcrypto"
   docker exec -e MYSQL_PWD=<root password> byline_dev_mysql mysql -u root -e \
     "CREATE DATABASE IF NOT EXISTS byline_bench_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
      GRANT ALL PRIVILEGES ON byline_bench_dev.* TO 'byline'@'%'"
   ```

2. **Configure the connections.** Copy `benchmarks/storage/.env.example` to `benchmarks/storage/.env` and fill in the passwords. The file sets two variables, `BYLINE_BENCH_POSTGRES_URL` and `BYLINE_BENCH_MYSQL_URL`. You can also export them in your shell.

3. **Install core storage.** This step is idempotent:

   ```sh
   pnpm --filter @byline/bench-storage setup:storage -- --engine postgres
   pnpm --filter @byline/bench-storage setup:storage -- --engine mysql
   ```

Before every command reads or writes anything, it asks the server which database the connection is using. It refuses to run unless the answer is `byline_bench_dev`. A wrong URL therefore cannot seed or tear down a development or test database.

### Seed and measure

```sh
pnpm --filter @byline/bench-storage seed -- --engine postgres --scale 10000
pnpm --filter @byline/bench-storage bench -- --engine postgres --scale 10000 \
  > benchmarks/storage/results/2026-MM-DD-postgres-10k.md
```

Seeding is idempotent. It tears down the bench collections if they exist and then reseeds them, so you can safely run it again. It finishes by bringing the database to steady state: `VACUUM ANALYZE` on PostgreSQL, and `ANALYZE TABLE` on MySQL. Measuring straight after a bulk insert, before autovacuum catches up, doubled PostgreSQL's 10k filter-plus-sort time. Before the timed samples start, `bench` runs untimed sanity checks. They cover the fixture count, the number of filter matches, page order, batch size, and how populated relations resolve. Any failure aborts the run, so a broken or mismatched fixture never produces numbers. The report records the Byline revision, the engine version, the host, and the actual fixture counts.

Run the two engines one after the other, never at the same time. To sweep a range on one engine:

```sh
for n in 1000 5000 10000 20000 100000; do
  pnpm --filter @byline/bench-storage seed -- --engine mysql --scale $n
  pnpm --filter @byline/bench-storage bench -- --engine mysql --scale $n
done > benchmarks/storage/results/2026-MM-DD-mysql-sweep.md
```

To tear down without reseeding:

```sh
pnpm --filter @byline/bench-storage seed -- --engine postgres --teardown
```

The save scenario, `bench:save`, runs on PostgreSQL only and rejects `--engine mysql`.

### Diagnostic trace

`bench:trace` is not a timing benchmark. For each list shape, it records the statements the adapter issues in one call, along with each statement's round-trip time. With `--plans`, it also replays the count and page statements under the engine's `EXPLAIN ANALYZE`:

```sh
pnpm --filter @byline/bench-storage bench:trace -- --engine postgres --scale 10000 --plans
```

---

## Interpreting results

A healthy shape looks like:

- **Linear-ish scaling** on list queries with the count. Sub-linear if
  indexes and `LIMIT` kick in.
- **Near-flat** on `getDocumentById` — the query touches O(fields),
  not O(documents).
- **Selective field loading ~4-6× faster** than full reconstruction
  when only one store table is hit. Bigger gap is better.
- **Populate depth-N ≈ N × single-doc latency**, since each depth
  level batches.

Watch for:

- A knee in `findDocuments` latency around some document count. If
  this appears well inside the realistic range, the JSONB read-cache
  column noted in [`docs/03-architecture/01-document-storage.md`](../../docs/03-architecture/01-document-storage.md)
  becomes justified work rather than speculative.
- Plan changes in `EXPLAIN ANALYZE` — index scans flipping to
  sequential scans at larger sizes. Such flips usually indicate a
  missing or unused index.
- Runaway growth in the `UNION ALL` count query. Counting against the
  view is O(documents) today; if it dominates, look at cached counts
  via the future `getDocumentCountsByStatus` style primitive.

---

## Results

Each dated file in `results/` captures one sweep's worth of numbers,
the platform it ran on, and any observations. The harness writes
these as markdown so they render directly on GitHub.

Current results:

- **[7 December 2026 sweep summary](./results/2026-12-07-storage-sweep-summary.md)** measures v7.0.0 on PostgreSQL 18.4 and MySQL 9.7.1 on an M5 Max, using the July fixture at 1k, 5k, 10k and 20k, which is the realistic range, plus 100k as a theoretical point.
  - **Flat on both engines.** Single-document, batch and populate reads do not grow with collection size.
  - **List shapes grow with collection size.** At 10k the page of 20 takes 11 ms on PostgreSQL and 31 ms on MySQL, and filter plus sort takes 26 ms on PostgreSQL and 94 ms on MySQL.
  - **A [same-session comparison](./results/2026-12-07-revision-comparison-10k.md)** of `e9ae6fc0` and v7.0.0 at 10k shows faster PostgreSQL list reads. MySQL list reads took longer for a collection holding nearly all versions: about 29% for the page of 20 and about 6% for filter plus sort, from one retained old-revision run and two v7.0.0 runs. Batch and populate reads measured higher than on 5 December on both revisions, so the comparison did not reproduce a twofold regression, and the cause of the cross-date difference remains unknown.
- **[5 December 2026 sweep summary](./results/2026-12-05-storage-sweep-summary.md)** measured revision `e9ae6fc0`, before the v6.16.0 list-read changes, with the same engines, fixture and scales.
  - **The [read-path trace](./results/2026-12-05-read-path-trace.md) explains where list time went at that revision.** The count and page statements took most of every list call, and the count repeated the page's work. The current-version window covered every version in the installation, not only the listed collection's.
  - **The [read-path code review](./results/2026-12-read-path-review.md)** turned the trace's findings into proposals. Its "Outcome" section records the changes that shipped in v6.16.0, the before-and-after measurement for each, and the proposals that were deferred.
- [November single-locale save](./results/2026-11-09-storage-save-single-locale.md) measured localization checks on PostgreSQL at 10,000 documents. It covers a different workload and machine from the July read sweep.

- **[2026-07-21 sweep summary](./results/2026-07-21-storage-cold-summary.md)** — rerun of the same 1k / 10k / 50k / 100k sweep on the same M1 Pro. Single-doc reads, batch, and populate are unchanged; list-view queries regressed ≈2× (128 → 276 ms page-list at 100k) after the document-grain / version split added a `byline_documents` join to the `current_documents` view. Root-cause plan analysis and the fix direction are in the summary.
- **[2026-04-18 sweep summary](./results/2026-04-18-storage-cold-summary.md)** — original baseline. 1k / 10k / 50k / 100k on M1 Pro. Single-doc reads and populate stay flat (≈3 ms, ≈7 ms batch) at all scales; list views are the only query type that scales with N. Per-scale raw output (with `EXPLAIN ANALYZE`) alongside.

---

## Relationship to top-level benchmarks

The top-level `benchmarks/*.txt` files measure **HTTP-tier
concurrency** with autocannon — they answer "how many req/s can the
whole stack handle?" The files here measure **storage-tier latency
per query** — they answer "what does a single cold cache miss
actually cost?" Both are useful, and they're deliberately separate
because conflating them would hide whatever layer actually dominates.
