# 7 December 2026 storage sweep — mysql, realistic range (1k–20k)

Raw harness output for the realistic scale points, one report per scale, unedited. Read alongside the [summary](./2026-12-07-storage-sweep-summary.md).

## Storage benchmark — mysql, scale 1,000

- Run at: 2026-12-07T01:09:35.931Z
- Byline revision: da198d35
- Engine: MySQL 9.7.1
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
| getDocumentById (full reconstruct) | 1.53 | 1.64 | 1.45 | 2.01 |
| getDocumentById (select=['title']) | 1.02 | 1.10 | 0.95 | 1.66 |
| findDocuments (page 1, size 20) | 5.46 | 6.87 | 4.93 | 7.80 |
| findDocuments (where title $contains 'storage', sort by views desc) | 12.62 | 13.58 | 11.06 | 15.70 |
| getDocumentsByDocumentIds (batch of 50) | 9.30 | 11.58 | 7.43 | 13.39 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 4.38 | 4.79 | 4.05 | 6.79 |

## Storage benchmark — mysql, scale 5,000

- Run at: 2026-12-07T01:09:45.096Z
- Byline revision: da198d35
- Engine: MySQL 9.7.1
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
| getDocumentById (full reconstruct) | 1.54 | 1.67 | 1.47 | 2.17 |
| getDocumentById (select=['title']) | 1.00 | 1.20 | 0.95 | 1.71 |
| findDocuments (page 1, size 20) | 17.48 | 19.23 | 16.28 | 20.10 |
| findDocuments (where title $contains 'storage', sort by views desc) | 46.32 | 48.75 | 45.23 | 52.96 |
| getDocumentsByDocumentIds (batch of 50) | 8.57 | 10.79 | 6.44 | 11.36 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.84 | 4.25 | 3.41 | 5.73 |

## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-07T01:10:01.485Z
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
| getDocumentById (full reconstruct) | 2.18 | 2.44 | 1.97 | 2.90 |
| getDocumentById (select=['title']) | 1.09 | 1.36 | 0.93 | 2.61 |
| findDocuments (page 1, size 20) | 30.71 | 32.10 | 29.65 | 33.62 |
| findDocuments (where title $contains 'storage', sort by views desc) | 93.58 | 94.54 | 91.69 | 95.70 |
| getDocumentsByDocumentIds (batch of 50) | 8.37 | 11.74 | 6.17 | 12.16 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.64 | 4.36 | 3.13 | 6.70 |

## Storage benchmark — mysql, scale 20,000

- Run at: 2026-12-07T01:10:34.355Z
- Byline revision: da198d35
- Engine: MySQL 9.7.1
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
| getDocumentById (full reconstruct) | 2.41 | 2.80 | 2.13 | 4.68 |
| getDocumentById (select=['title']) | 1.61 | 1.74 | 1.49 | 3.41 |
| findDocuments (page 1, size 20) | 58.96 | 60.53 | 57.29 | 61.35 |
| findDocuments (where title $contains 'storage', sort by views desc) | 186.66 | 187.68 | 184.67 | 188.91 |
| getDocumentsByDocumentIds (batch of 50) | 10.70 | 13.20 | 7.79 | 14.72 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 3.78 | 4.68 | 3.16 | 6.18 |
