# December 2026 storage sweep — mysql, realistic range (1k–20k)

Raw harness output for the realistic scale points, one report per scale, unedited. Read alongside the [summary](./2026-12-05-storage-sweep-summary.md).

## Storage benchmark — mysql, scale 1,000

- Run at: 2026-12-04T18:18:35.650Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 1.66 | 1.85 | 1.46 | 2.40 |
| getDocumentById (select=['title']) | 1.04 | 1.18 | 0.96 | 1.78 |
| findDocuments (page 1, size 20) | 4.63 | 5.18 | 4.42 | 5.58 |
| findDocuments (where title $contains 'storage', sort by views desc) | 11.01 | 13.21 | 10.21 | 13.66 |
| getDocumentsByDocumentIds (batch of 50) | 5.14 | 6.61 | 4.62 | 7.55 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.72 | 2.08 | 1.63 | 2.37 |


## Storage benchmark — mysql, scale 5,000

- Run at: 2026-12-04T18:18:44.065Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 1.62 | 1.88 | 1.41 | 2.18 |
| getDocumentById (select=['title']) | 1.05 | 1.20 | 0.96 | 1.82 |
| findDocuments (page 1, size 20) | 13.89 | 15.40 | 12.74 | 16.26 |
| findDocuments (where title $contains 'storage', sort by views desc) | 45.78 | 47.09 | 43.62 | 47.27 |
| getDocumentsByDocumentIds (batch of 50) | 5.54 | 7.52 | 4.89 | 8.87 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.75 | 1.89 | 1.67 | 2.35 |


## Storage benchmark — mysql, scale 10,000

- Run at: 2026-12-04T18:18:59.880Z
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
| getDocumentById (full reconstruct) | 1.66 | 1.96 | 1.52 | 2.62 |
| getDocumentById (select=['title']) | 1.05 | 1.38 | 0.86 | 1.77 |
| findDocuments (page 1, size 20) | 25.35 | 26.51 | 23.16 | 27.35 |
| findDocuments (where title $contains 'storage', sort by views desc) | 92.16 | 93.80 | 90.05 | 93.91 |
| getDocumentsByDocumentIds (batch of 50) | 5.43 | 6.61 | 5.04 | 8.31 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.83 | 1.98 | 1.74 | 2.37 |


## Storage benchmark — mysql, scale 20,000

- Run at: 2026-12-04T18:19:30.838Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 1.56 | 1.66 | 1.48 | 2.01 |
| getDocumentById (select=['title']) | 1.02 | 1.27 | 0.83 | 2.05 |
| findDocuments (page 1, size 20) | 46.93 | 48.01 | 44.58 | 49.79 |
| findDocuments (where title $contains 'storage', sort by views desc) | 183.95 | 185.37 | 180.48 | 186.32 |
| getDocumentsByDocumentIds (batch of 50) | 6.08 | 7.72 | 5.53 | 8.05 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 2.04 | 2.42 | 1.70 | 2.71 |
