# 7 December 2026 storage sweep — postgres, realistic range (1k–20k)

Raw harness output for the realistic scale points, one report per scale, unedited. Read alongside the [summary](./2026-12-07-storage-sweep-summary.md).

## Storage benchmark — postgres, scale 1,000

- Run at: 2026-12-07T01:07:32.863Z
- Byline revision: da198d35
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 1,000 articles, 20 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=66, expected=66
- PASS — filter page sorted by views desc: 20 rows, views=962,957,952,947,942…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 2.18 | 2.62 | 1.85 | 2.84 |
| getDocumentById (select=['title']) | 1.15 | 1.27 | 1.00 | 1.34 |
| findDocuments (page 1, size 20) | 4.71 | 5.45 | 3.86 | 5.82 |
| findDocuments (where title $contains 'storage', sort by views desc) | 7.52 | 8.60 | 6.25 | 8.89 |
| getDocumentsByDocumentIds (batch of 50) | 10.12 | 12.81 | 7.15 | 15.50 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.51 | 4.03 | 2.96 | 4.08 |

## Storage benchmark — postgres, scale 5,000

- Run at: 2026-12-07T01:07:39.608Z
- Byline revision: da198d35
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 5,000 articles, 100 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=333, expected=333
- PASS — filter page sorted by views desc: 20 rows, views=997,992,987,982,977…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 1.85 | 1.99 | 1.57 | 2.07 |
| getDocumentById (select=['title']) | 1.00 | 1.06 | 0.87 | 1.17 |
| findDocuments (page 1, size 20) | 6.75 | 8.07 | 5.40 | 8.14 |
| findDocuments (where title $contains 'storage', sort by views desc) | 15.20 | 15.70 | 13.64 | 16.01 |
| getDocumentsByDocumentIds (batch of 50) | 11.74 | 13.38 | 8.07 | 22.49 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.87 | 3.71 | 2.29 | 3.99 |

## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-07T01:07:50.181Z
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
| getDocumentById (full reconstruct) | 1.70 | 1.85 | 1.63 | 1.92 |
| getDocumentById (select=['title']) | 1.05 | 1.11 | 0.88 | 1.20 |
| findDocuments (page 1, size 20) | 11.26 | 11.86 | 9.77 | 12.38 |
| findDocuments (where title $contains 'storage', sort by views desc) | 25.91 | 26.74 | 25.26 | 28.06 |
| getDocumentsByDocumentIds (batch of 50) | 7.40 | 11.39 | 5.76 | 12.11 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.87 | 4.61 | 3.45 | 6.03 |

## Storage benchmark — postgres, scale 20,000

- Run at: 2026-12-07T01:08:08.435Z
- Byline revision: da198d35
- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- Platform: darwin arm64 / Apple M5 Max / 128 GB RAM
- Node: v26.13.0
- Warmup: 10, measured iterations: 50
- Fixture: 20,000 articles, 400 media

### Fixture sanity checks (untimed)

- PASS — filter matches: total=1333, expected=1333
- PASS — filter page sorted by views desc: 20 rows, views=997,997,997,997,997…
- PASS — page of 20 ordered by created_at desc: 20 rows
- PASS — batch of 50: returned 50
- PASS — populate resolves hero relations: 7/7 of 20 source docs resolved

### Query timings

| Query | Median (ms) | p95 (ms) | Min | Max |
|---|---:|---:|---:|---:|
| getDocumentById (full reconstruct) | 1.71 | 2.23 | 1.56 | 2.57 |
| getDocumentById (select=['title']) | 1.32 | 1.50 | 1.01 | 1.60 |
| findDocuments (page 1, size 20) | 17.89 | 18.46 | 16.67 | 18.60 |
| findDocuments (where title $contains 'storage', sort by views desc) | 46.94 | 47.95 | 46.14 | 48.24 |
| getDocumentsByDocumentIds (batch of 50) | 7.31 | 10.71 | 5.44 | 16.47 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.50 | 3.11 | 2.42 | 3.41 |
