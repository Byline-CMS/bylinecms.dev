# December 2026 storage sweep — summary

This summary covers the PostgreSQL and MySQL read sweep for the [benchmark refresh](../../../specs/2026-12-05-storage-benchmark-refresh-spec.md). It runs the July fixture and query shapes at 1k, 5k, 10k and 20k articles, which is the realistic range, and at 100k as a theoretical stress point. Few installations hold more than a few thousand publications, and 10,000 to 20,000 is the realistic ceiling, so read the realistic range first.

Raw output for each run:

- [PostgreSQL, realistic range](./2026-12-05-postgres-realistic.md)
- [PostgreSQL, 100k](./2026-12-05-postgres-100k.md)
- [MySQL, realistic range](./2026-12-05-mysql-realistic.md)
- [MySQL, 100k](./2026-12-05-mysql-100k.md)

This sweep measures timings only. The statement trace and query plans that explain the list costs come from the [read-path trace](./2026-12-05-read-path-trace.md). The maintainability findings and proposals are in the [read-path code review](./2026-12-read-path-review.md).

## Environment and method

| | |
|---|---|
| Byline revision | `e9ae6fc0`, with no uncommitted changes under `packages/` |
| Host | Apple M5 Max, 128 GB, macOS (darwin arm64); Docker VM with 18 CPUs and 16 GB |
| Node | v26.13.0 |
| PostgreSQL | 18.4 (`postgres:latest` image). Settings are the image defaults: `shared_buffers` 160 MB, `work_mem` 4 MB, `max_parallel_workers_per_gather` 2, `jit` on |
| MySQL | 9.7.1 (`mysql:9.7.1` image). Settings are the image defaults: `innodb_buffer_pool_size` 128 MB, `sort_buffer_size` and `join_buffer_size` 256 KB, `derived_condition_pushdown` on |
| Connections | Local loopback, both engines without TLS |
| Protocol | Each scale is seeded, then brought to steady state, then measured with 10 warmups and 50 timed samples per shape. Steady state means `VACUUM ANALYZE` on PostgreSQL and `ANALYZE TABLE` on every `byline_*` table on MySQL. The engines ran one after the other, never concurrently. Each report's "Run at" time is recorded when the report is written, at the end of its run |
| Fixture | `bench-articles` (9 fields across 5 store tables) plus `bench-media` (one per 50 articles, minimum 20). One version per document, `en` only, and no localized fields. Seeded as drafts and read in the current-version (editorial) mode. The two bench collections are the only collections in each benchmark database |

**Why the steady-state step matters.** A first sweep measured each scale immediately after seeding, before autovacuum had analyzed the new rows or cleared the dead rows left by the previous scale's teardown. At 10k, PostgreSQL filter plus sort then measured 94 ms. On the same data in steady state it measured 49–50 ms, and the page of 20 measured 14 ms rather than 17 ms. MySQL's figures were unchanged by an explicit `ANALYZE TABLE`. That sweep was discarded. `seed.ts` now ends with the steady-state step, so every figure here comes from analyzed, vacuumed tables. That is the condition a running installation is normally in.

Before the timed samples, every run passed the harness's untimed sanity checks on both engines and at every scale. The checks cover filter-match count, sort order, page order, batch size of 50, and that populated relations resolve.

## Realistic range — median (p95), milliseconds

| Operation | Engine | 1k | 5k | 10k | 20k |
|---|---|---:|---:|---:|---:|
| `getDocumentById`, full reconstruction | PostgreSQL | 2.18 (2.46) | 1.71 (1.99) | 1.69 (1.90) | 1.72 (1.92) |
| | MySQL | 1.66 (1.85) | 1.62 (1.88) | 1.66 (1.96) | 1.56 (1.66) |
| Title-only read of one document | PostgreSQL | 1.04 (1.16) | 1.02 (1.12) | 1.02 (1.09) | 1.04 (1.19) |
| | MySQL | 1.04 (1.18) | 1.05 (1.20) | 1.05 (1.38) | 1.02 (1.27) |
| `findDocuments`, page of 20 | PostgreSQL | 4.01 (4.26) | 7.66 (9.10) | 13.93 (14.96) | 24.66 (25.77) |
| | MySQL | 4.63 (5.18) | 13.89 (15.40) | 25.35 (26.51) | 46.93 (48.01) |
| `findDocuments`, `$contains` filter + numeric sort | PostgreSQL | 10.57 (11.50) | 26.48 (27.18) | 49.56 (51.94) | 97.25 (101.18) |
| | MySQL | 11.01 (13.21) | 45.78 (47.09) | 92.16 (93.80) | 183.95 (185.37) |
| `getDocumentsByDocumentIds`, batch of 50 | PostgreSQL | 5.36 (7.11) | 5.91 (8.24) | 4.27 (5.09) | 4.42 (4.74) |
| | MySQL | 5.14 (6.61) | 5.54 (7.52) | 5.43 (6.61) | 6.08 (7.72) |
| `populateDocuments`, depth 2, 20 sources | PostgreSQL | 1.73 (1.91) | 1.78 (2.07) | 1.83 (2.01) | 1.74 (1.84) |
| | MySQL | 1.72 (2.08) | 1.75 (1.89) | 1.83 (1.98) | 2.04 (2.42) |

### Per-operation reading

- **Single-document reads stay flat on both engines.** A full reconstruction takes about 1.6–2.2 ms and a title-only read about 1 ms, whether the collection holds 1k or 20k articles. Collection size does not affect them.
- **Batch reads and populate stay flat.** A batch of 50 takes 4–6 ms and depth-two populate of 20 sources about 2 ms, on both engines. Neither depends on collection size. These are the paths a public cache miss mostly takes.
- **The page of 20 grows linearly with collection size on both engines.** PostgreSQL measures 7.7, 13.9 and 24.7 ms at 5k, 10k and 20k, about 1.1 ms per 1,000 articles. MySQL measures 13.9, 25.4 and 46.9 ms, about 2.2 ms per 1,000, so roughly 1.8× PostgreSQL's time at 10k and 20k.
- **Filter plus sort grows fastest and is the costliest read at realistic scale.**
  - **PostgreSQL** measures 26.5, 49.6 and 97.3 ms at 5k, 10k and 20k, about 4.8 ms per 1,000 articles.
  - **MySQL** measures 45.8, 92.2 and 184.0 ms, about 9.2 ms per 1,000, so roughly 1.9× PostgreSQL's time.
  - **The filter.** It is a leading-wildcard substring match (`'%storage%'`) that an ordinary index cannot serve. It matches 1 article in 15.
  - **Next.** The [read-path trace](./2026-12-05-read-path-trace.md) starts with this shape.

## Theoretical stress point — 100k, median (p95), milliseconds

| Operation | PostgreSQL | MySQL |
|---|---:|---:|
| `getDocumentById`, full | 1.85 (2.47) | 1.57 (2.13) |
| Title-only read | 1.01 (1.08) | 1.07 (1.49) |
| Page of 20 | 174.86 (177.24) | 263.16 (269.93) |
| Filter + sort | 323.87 (327.88) | 1079.02 (1088.32) |
| Batch of 50 | 4.29 (4.85) | 6.45 (8.79) |
| Populate, depth 2 | 1.74 (1.94) | 1.83 (2.10) |

At 100k, the flat reads stay flat and the list shapes keep growing. The PostgreSQL page of 20 rises faster than its realistic-range trend, from 24.7 ms at 20k to 174.9 ms at 100k. MySQL ran with the default 128 MB InnoDB buffer pool. Whether the 100k data set exceeded it, and whether that affected these figures, is unverified. Per the spec, a 100k-only cost does not on its own justify a code change.

## Comparison with July (indicative only)

| PostgreSQL median, ms | July 10k | Dec 10k | July 100k | Dec 100k |
|---|---:|---:|---:|---:|
| `getDocumentById`, full | 3.57 | 1.69 | 3.46 | 1.85 |
| Page of 20 | 32.18 | 13.93 | 275.62 | 174.86 |
| Filter + sort | 162.99 | 49.56 | 530.34 | 323.87 |
| Batch of 50 | 7.07 | 4.27 | 6.99 | 4.29 |
| Populate, depth 2 | 3.17 | 1.83 | 3.24 | 1.74 |

Every shape measures lower than in July, at both scales. July ran on an M1 Pro with PostgreSQL 17, and this sweep ran on an M5 Max with PostgreSQL 18.4. The July harness also benchmarked straight after seeding, the same condition that inflated this run's discarded first sweep. These measurements cannot separate hardware, engine, method and code effects, so no direction is attributed here.

## What this sweep does not show

- **Version history and other collections.** Every document has one version, and the bench collections are alone in their database. Both current-document views number versions with `ROW_NUMBER() OVER (PARTITION BY document_id)`. Two questions are left for the trace's query plans. First, whether each engine applies the collection filter before or after that window. Second, whether list cost could therefore follow the number of versions across the whole installation rather than in the listed collection. This sweep answers neither. The [read-path trace](./2026-12-05-read-path-trace.md) answers both: the filter applies after the window on both engines.
- **Localized fields.** The fixture has none. A filter or sort on a localized field uses a per-row locale-eligibility expression that this fixture never exercises.
- **Published-mode reads, multiple locales, concurrency and writes.** These are out of scope (spec §4.4).
