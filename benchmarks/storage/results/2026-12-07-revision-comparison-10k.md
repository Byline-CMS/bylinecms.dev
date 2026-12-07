# 7 December 2026 — same-session revision comparison at 10k

Raw harness output, unedited. Each engine was seeded once at 10,000 articles and then measured alternately with the adapters built at `e9ae6fc0` (the 5 December sweep's revision) and at `da198d35` (v7.0.0), using the v7.0.0 harness for both. Read alongside the [summary](./2026-12-07-storage-sweep-summary.md).

## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-07T01:16:58.632Z
- Byline revision: e9ae6fc0
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.13 | 2.37 | 1.63 | 2.41 |
| getDocumentById (select=['title']) | 1.00 | 1.10 | 0.89 | 1.28 |
| findDocuments (page 1, size 20) | 17.15 | 18.29 | 15.69 | 18.79 |
| findDocuments (where title $contains 'storage', sort by views desc) | 54.02 | 54.99 | 52.41 | 56.48 |
| getDocumentsByDocumentIds (batch of 50) | 8.42 | 10.95 | 5.44 | 11.34 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.98 | 3.26 | 2.54 | 4.44 |

## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-07T01:17:02.676Z
- Byline revision: da198d35
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 1.69 | 1.78 | 1.56 | 1.88 |
| getDocumentById (select=['title']) | 1.02 | 1.14 | 0.87 | 1.27 |
| findDocuments (page 1, size 20) | 13.34 | 14.02 | 11.55 | 14.15 |
| findDocuments (where title $contains 'storage', sort by views desc) | 26.62 | 27.59 | 24.72 | 29.00 |
| getDocumentsByDocumentIds (batch of 50) | 8.27 | 11.08 | 5.51 | 12.62 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.50 | 4.27 | 3.01 | 4.48 |

## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-07T01:17:08.604Z
- Byline revision: e9ae6fc0
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.12 | 2.26 | 1.63 | 2.36 |
| getDocumentById (select=['title']) | 1.29 | 1.47 | 0.95 | 1.56 |
| findDocuments (page 1, size 20) | 17.35 | 18.11 | 15.73 | 18.24 |
| findDocuments (where title $contains 'storage', sort by views desc) | 54.12 | 55.14 | 52.49 | 55.99 |
| getDocumentsByDocumentIds (batch of 50) | 7.24 | 8.57 | 5.60 | 11.60 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.61 | 2.91 | 2.20 | 3.02 |

## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-07T01:17:12.605Z
- Byline revision: da198d35
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 1.68 | 1.82 | 1.58 | 1.83 |
| getDocumentById (select=['title']) | 1.01 | 1.13 | 0.95 | 1.33 |
| findDocuments (page 1, size 20) | 13.53 | 15.08 | 12.11 | 16.16 |
| findDocuments (where title $contains 'storage', sort by views desc) | 26.96 | 28.81 | 24.83 | 29.06 |
| getDocumentsByDocumentIds (batch of 50) | 7.63 | 8.89 | 5.25 | 11.52 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.09 | 3.50 | 2.67 | 4.10 |

## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-07T01:16:25.963Z
- Byline revision: e9ae6fc0
- Engine: MySQL 9.7.1
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.26 | 2.88 | 1.77 | 4.01 |
| getDocumentById (select=['title']) | 1.57 | 2.02 | 1.24 | 4.78 |
| findDocuments (page 1, size 20) | 32.83 | 46.28 | 30.14 | 54.35 |
| findDocuments (where title $contains 'storage', sort by views desc) | 172.38 | 249.33 | 84.93 | 260.60 |
| getDocumentsByDocumentIds (batch of 50) | 9.07 | 13.36 | 6.62 | 13.96 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.86 | 3.13 | 2.42 | 3.87 |

## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-07T01:16:35.122Z
- Byline revision: da198d35
- Engine: MySQL 9.7.1
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.39 | 2.77 | 2.03 | 3.80 |
| getDocumentById (select=['title']) | 1.41 | 1.60 | 1.05 | 2.98 |
| findDocuments (page 1, size 20) | 31.45 | 32.59 | 30.25 | 33.38 |
| findDocuments (where title $contains 'storage', sort by views desc) | 88.63 | 89.92 | 87.04 | 90.72 |
| getDocumentsByDocumentIds (batch of 50) | 9.92 | 14.61 | 7.51 | 16.90 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.46 | 3.04 | 2.20 | 4.34 |

## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-07T01:16:43.504Z
- Byline revision: e9ae6fc0
- Engine: MySQL 9.7.1
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.17 | 2.38 | 1.95 | 3.54 |
| getDocumentById (select=['title']) | 1.42 | 1.67 | 1.24 | 2.91 |
| findDocuments (page 1, size 20) | 24.33 | 25.63 | 23.11 | 26.20 |
| findDocuments (where title $contains 'storage', sort by views desc) | 83.15 | 84.40 | 81.50 | 84.49 |
| getDocumentsByDocumentIds (batch of 50) | 8.95 | 11.48 | 6.83 | 12.39 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.48 | 3.95 | 3.15 | 5.91 |

## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-07T01:16:52.619Z
- Byline revision: da198d35
- Engine: MySQL 9.7.1
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 10,000 articles, 200 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=666, expected=666
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,992,992…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.43 | 2.65 | 2.27 | 3.86 |
| getDocumentById (select=['title']) | 1.62 | 1.83 | 1.40 | 3.51 |
| findDocuments (page 1, size 20) | 31.16 | 32.46 | 29.76 | 32.81 |
| findDocuments (where title $contains 'storage', sort by views desc) | 87.73 | 88.59 | 85.72 | 89.79 |
| getDocumentsByDocumentIds (batch of 50) | 8.51 | 11.74 | 5.96 | 12.95 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 4.02 | 5.23 | 3.21 | 6.54 |
