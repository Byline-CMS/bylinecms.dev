# December 2026 storage sweep — postgres, realistic range (1k–20k)

Raw harness output for the realistic scale points, one report per scale, unedited. Read alongside the [summary](./2026-12-05-storage-sweep-summary.md).

## Storage benchmark — postgres, scale 1,000

- Run at: 2026-12-04T18:16:15.037Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 2.18 | 2.46 | 1.76 | 2.51 |
| getDocumentById (select=['title']) | 1.04 | 1.16 | 0.97 | 1.25 |
| findDocuments (page 1, size 20) | 4.01 | 4.26 | 3.79 | 4.65 |
| findDocuments (where title $contains 'storage', sort by views desc) | 10.57 | 11.50 | 9.42 | 11.96 |
| getDocumentsByDocumentIds (batch of 50) | 5.36 | 7.11 | 4.77 | 7.52 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.73 | 1.91 | 1.63 | 1.98 |


## Storage benchmark — postgres, scale 5,000

- Run at: 2026-12-04T18:16:22.210Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 1.71 | 1.99 | 1.58 | 2.02 |
| getDocumentById (select=['title']) | 1.02 | 1.12 | 0.97 | 1.41 |
| findDocuments (page 1, size 20) | 7.66 | 9.10 | 7.47 | 9.59 |
| findDocuments (where title $contains 'storage', sort by views desc) | 26.48 | 27.18 | 25.11 | 27.67 |
| getDocumentsByDocumentIds (batch of 50) | 5.91 | 8.24 | 5.15 | 8.40 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.78 | 2.07 | 1.67 | 2.12 |


## Storage benchmark — postgres, scale 10,000

- Run at: 2026-12-04T18:16:34.040Z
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
| getDocumentById (full reconstruct) | 1.69 | 1.90 | 1.59 | 2.16 |
| getDocumentById (select=['title']) | 1.02 | 1.09 | 0.95 | 1.22 |
| findDocuments (page 1, size 20) | 13.93 | 14.96 | 12.56 | 15.05 |
| findDocuments (where title $contains 'storage', sort by views desc) | 49.56 | 51.94 | 47.42 | 53.04 |
| getDocumentsByDocumentIds (batch of 50) | 4.27 | 5.09 | 4.09 | 7.72 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.83 | 2.01 | 1.68 | 2.04 |


## Storage benchmark — postgres, scale 20,000

- Run at: 2026-12-04T18:16:55.317Z
- Byline revision: e9ae6fc0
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
| getDocumentById (full reconstruct) | 1.72 | 1.92 | 1.60 | 2.14 |
| getDocumentById (select=['title']) | 1.04 | 1.19 | 0.97 | 1.45 |
| findDocuments (page 1, size 20) | 24.66 | 25.77 | 23.72 | 25.97 |
| findDocuments (where title $contains 'storage', sort by views desc) | 97.25 | 101.18 | 94.03 | 103.14 |
| getDocumentsByDocumentIds (batch of 50) | 4.42 | 4.74 | 4.23 | 5.78 |
| populateDocuments (depth 2, 20 source docs × 1 relation) | 1.74 | 1.84 | 1.68 | 1.86 |
