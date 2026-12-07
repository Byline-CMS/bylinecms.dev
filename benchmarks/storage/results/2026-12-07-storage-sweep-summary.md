# 7 December 2026 storage sweep — summary

This summary covers a PostgreSQL and MySQL read sweep on released code, Byline v7.0.0 (`da198d35`). It repeats the [5 December sweep](./2026-12-05-storage-sweep-summary.md) with the same fixture, query shapes, scales and protocol. That sweep ran at `e9ae6fc0`, before the four list-read changes that shipped in v6.16.0. Few installations hold more than a few thousand publications, and 10,000 to 20,000 is the realistic ceiling, so read the realistic range first.

Raw output for each run:

- [PostgreSQL, realistic range](./2026-12-07-postgres-realistic.md)
- [PostgreSQL, 100k](./2026-12-07-postgres-100k.md)
- [MySQL, realistic range](./2026-12-07-mysql-realistic.md)
- [MySQL, 100k](./2026-12-07-mysql-100k.md)
- [Same-session revision comparison at 10k](./2026-12-07-revision-comparison-10k.md)

## Environment and method

| | |
|---|---|
| Byline revision | `da198d35` (v7.0.0), with no uncommitted changes under `packages/` or `benchmarks/storage/harness/` |
| Host | Apple M5 Max, 128 GB, macOS (darwin arm64); Docker VM with 16 GB |
| Node | v26.13.0 |
| PostgreSQL | 18.4 (`postgres:latest` image), the same container as the 5 December sweep. Settings read on the day: `shared_buffers` 160 MB, `work_mem` 4 MB, `max_parallel_workers_per_gather` 2, `jit` on |
| MySQL | 9.7.1 (`mysql:9.7.1` image), the same container as the 5 December sweep. Its settings were not re-read for this run |
| Connections | Local loopback, both engines without TLS |
| Protocol | Each scale is seeded, brought to steady state by the seed script (`VACUUM ANALYZE` on PostgreSQL, `ANALYZE TABLE` on MySQL), then measured with 10 warmups and 50 timed samples per shape. PostgreSQL ran first, then MySQL, never concurrently |
| Fixture | `bench-articles` plus `bench-media`, as on 5 December. One version per document, `en` only, no localized fields. The two bench collections are the only collections in each benchmark database |
| Machine state | A developer machine in ordinary use. Other applications and agent sessions were running, and the load average during the sweep was between 3 and 7 |

Every run passed the harness's five untimed sanity checks before its timed samples, on both engines and at every scale.

## Realistic range — median (p95), milliseconds

| Operation | Engine | 1k | 5k | 10k | 20k |
|---|---|---:|---:|---:|---:|
| `getDocumentById`, full reconstruction | PostgreSQL | 2.18 (2.62) | 1.85 (1.99) | 1.70 (1.85) | 1.71 (2.23) |
| | MySQL | 1.53 (1.64) | 1.54 (1.67) | 2.18 (2.44) | 2.41 (2.80) |
| `getDocumentById`, `select: ['title']` | PostgreSQL | 1.15 (1.27) | 1.00 (1.06) | 1.05 (1.11) | 1.32 (1.50) |
| | MySQL | 1.02 (1.10) | 1.00 (1.20) | 1.09 (1.36) | 1.61 (1.74) |
| `findDocuments`, page 1 of 20 | PostgreSQL | 4.71 (5.45) | 6.75 (8.07) | 11.26 (11.86) | 17.89 (18.46) |
| | MySQL | 5.46 (6.87) | 17.48 (19.23) | 30.71 (32.10) | 58.96 (60.53) |
| `findDocuments`, `$contains` on title + sort by views | PostgreSQL | 7.52 (8.60) | 15.20 (15.70) | 25.91 (26.74) | 46.94 (47.95) |
| | MySQL | 12.62 (13.58) | 46.32 (48.75) | 93.58 (94.54) | 186.66 (187.68) |
| `getDocumentsByDocumentIds`, batch of 50 | PostgreSQL | 10.12 (12.81) | 11.74 (13.38) | 7.40 (11.39) | 7.31 (10.71) |
| | MySQL | 9.30 (11.58) | 8.57 (10.79) | 8.37 (11.74) | 10.70 (13.20) |
| `populateDocuments`, depth 2, 20 sources × 1 relation | PostgreSQL | 3.51 (4.03) | 2.87 (3.71) | 3.87 (4.61) | 2.50 (3.11) |
| | MySQL | 4.38 (4.79) | 3.84 (4.25) | 3.64 (4.36) | 3.78 (4.68) |

## Theoretical stress point — 100k, median (p95), milliseconds

| Operation | PostgreSQL | MySQL |
|---|---:|---:|
| `getDocumentById`, full reconstruction | 2.34 (2.65) | 2.37 (3.02) |
| `getDocumentById`, `select: ['title']` | 1.80 (2.10) | 1.48 (1.75) |
| `findDocuments`, page 1 of 20 | 172.73 (176.95) | 334.43 (337.35) |
| `findDocuments`, `$contains` on title + sort by views | 119.29 (131.80) | 1141.39 (1156.28) |
| `getDocumentsByDocumentIds`, batch of 50 | 8.10 (11.49) | 11.97 (14.05) |
| `populateDocuments`, depth 2, 20 sources × 1 relation | 3.25 (3.75) | 3.39 (3.99) |

The same MySQL container had a 128 MB InnoDB buffer pool when checked on 5 December. Its settings were not re-read on 7 December. Whether the 100k data set exceeds the pool, and whether that affects these figures, is unverified.

## Per-operation reading

- **Single-document reads stay flat on both engines.** A full reconstruction takes about 1.5–2.4 ms and a title-only read about 1.0–1.6 ms from 1k to 20k articles.
- **Batch reads and populate do not grow with collection size.** A batch of 50 takes 7–12 ms and depth-two populate of 20 sources 2.5–4.4 ms, with no trend from 1k to 100k. Both figures are higher than on 5 December (4–6 ms and about 2 ms). In the revision comparison below, the 5 December code also measured higher at 10k than it had on 5 December, so the comparison did not reproduce a twofold regression. The cause of the cross-date difference remains unknown.
- **The PostgreSQL page of 20 grows linearly in the realistic range.** It measures 6.8, 11.3 and 17.9 ms at 5k, 10k and 20k, about 0.7 ms per 1,000 articles. At 100k it measures 172.7 ms, well above that trend.
- **PostgreSQL filter plus sort grows at about 2.1 ms per 1,000 articles.** It measures 15.2, 25.9 and 46.9 ms at 5k, 10k and 20k, and 119.3 ms at 100k, which is lower than the page of 20 at that scale.
- **MySQL list reads grow faster.** The page of 20 measures 17.5, 30.7 and 59.0 ms at 5k, 10k and 20k, about 2.8 ms per 1,000, which is 2.7× PostgreSQL's time at 10k and 3.3× at 20k. Filter plus sort measures 46.3, 93.6 and 186.7 ms, about 9.4 ms per 1,000, which is 3.6× and 4.0× PostgreSQL's time. MySQL keeps a separate count statement; PostgreSQL does not.

## Same-session revision comparison at 10k

Each engine was seeded once at 10,000 articles and measured alternately with the adapters built at `e9ae6fc0` and at `da198d35`, two runs each, with the v7.0.0 harness. The old revision was built in a temporary worktree. Cells are medians in milliseconds.

| Operation | Engine | `e9ae6fc0`, run 1 | `e9ae6fc0`, run 2 | `da198d35`, run 1 | `da198d35`, run 2 |
|---|---|---:|---:|---:|---:|
| `getDocumentById`, full reconstruction | PostgreSQL | 2.13 | 2.12 | 1.69 | 1.68 |
| | MySQL | 2.26 | 2.17 | 2.39 | 2.43 |
| `getDocumentById`, `select: ['title']` | PostgreSQL | 1.00 | 1.29 | 1.02 | 1.01 |
| | MySQL | 1.57 | 1.42 | 1.41 | 1.62 |
| `findDocuments`, page 1 of 20 | PostgreSQL | 17.15 | 17.35 | 13.34 | 13.53 |
| | MySQL | 32.83 | 24.33 | 31.45 | 31.16 |
| `findDocuments`, `$contains` on title + sort by views | PostgreSQL | 54.02 | 54.12 | 26.62 | 26.96 |
| | MySQL | 172.38 | 83.15 | 88.63 | 87.73 |
| `getDocumentsByDocumentIds`, batch of 50 | PostgreSQL | 8.42 | 7.24 | 8.27 | 7.63 |
| | MySQL | 9.07 | 8.95 | 9.92 | 8.51 |
| `populateDocuments`, depth 2, 20 sources × 1 relation | PostgreSQL | 2.98 | 2.61 | 3.50 | 3.09 |
| | MySQL | 2.86 | 3.48 | 2.46 | 4.02 |

- **PostgreSQL list reads are faster on v7.0.0.** The page of 20 went from about 17.3 to 13.4 ms and filter plus sort from about 54.1 to 26.8 ms. These agree with the single-statement comparison in the [read-path code review](./2026-12-read-path-review.md) (17.23 → 13.89 ms and 45.96 → 26.95 ms).
- **MySQL list reads took longer on v7.0.0 for a collection that holds nearly all versions.** The page of 20 went from 24.33 to 31.31 ms, about 29% longer, and filter plus sort from 83.15 to 88.18 ms, about 6% longer. Each comparison uses the one retained old-revision run and the mean of two v7.0.0 runs. The first MySQL run at `e9ae6fc0` had a filter-plus-sort median of 172.38 ms and a p95 of 249.33 ms, and is excluded as a high-variance run. The direction is consistent with the earlier collection-scoping measurements in the [read-path code review](./2026-12-read-path-review.md) (25.1 → 31.5 ms and 90.3 → 97.9 ms). This comparison is between whole revisions, so it cannot isolate the contribution of that one change.
- **The comparison did not reproduce a twofold regression in batch or populate reads.** At 10k, the old revision also measured higher than it had on 5 December. The alternating runs do not establish identical performance: PostgreSQL populate measured 2.98 and 2.61 ms on the old revision against 3.50 and 3.09 ms on v7.0.0, and PostgreSQL full single-document reads moved the other way, from 2.13 and 2.12 ms to 1.69 and 1.68 ms. The cause of the cross-date difference remains unknown.

## Comparison with the 5 December sweep (indicative only)

| Median, ms | 5 Dec 10k | 7 Dec 10k | 5 Dec 20k | 7 Dec 20k | 5 Dec 100k | 7 Dec 100k |
|---|---:|---:|---:|---:|---:|---:|
| PostgreSQL, page of 20 | 13.93 | 11.26 | 24.66 | 17.89 | 174.86 | 172.73 |
| PostgreSQL, filter + sort | 49.56 | 25.91 | 97.25 | 46.94 | 323.87 | 119.29 |
| MySQL, page of 20 | 25.35 | 30.71 | 46.93 | 58.96 | 263.16 | 334.43 |
| MySQL, filter + sort | 92.16 | 93.58 | 183.95 | 186.66 | 1079.02 | 1141.39 |

The two sweeps ran in different sessions on the same machine, and this session measured batch and populate reads higher for a reason that is not established. Use the same-session comparison above for the effect of the code changes. The direction of every list row here agrees with it.

## What this sweep does not show

The limits listed in the [5 December summary](./2026-12-05-storage-sweep-summary.md#what-this-sweep-does-not-show) still apply: one version per document, no other collections, no localized fields, current-version reads in `en` only, no concurrency and no writes. This run added no statement trace or query plans, so it does not explain why the PostgreSQL page of 20 at 100k is unchanged while filter plus sort fell.
