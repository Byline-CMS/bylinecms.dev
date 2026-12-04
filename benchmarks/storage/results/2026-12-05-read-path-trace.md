# December 2026 read-path trace — where list time goes

This report traces the two list shapes from the [December sweep](./2026-12-05-storage-sweep-summary.md) statement by statement. It also tests three candidate query changes as raw SQL against the same fixture. It answers the [spec's](../../../specs/2026-12-05-storage-benchmark-refresh-spec.md) §5 questions for #40 and #53 at realistic scale. No Byline code was changed.

- **Fixture.** 10,000 articles plus 200 media on each engine, brought to steady state after seeding (see the sweep summary's method). PostgreSQL 18.4 and MySQL 9.7.1, image defaults, on an M5 Max.
- **Tool.** `pnpm --filter @byline/bench-storage bench:trace -- --engine <engine> --scale 10000 --plans` ([`harness/run-trace.ts`](../harness/run-trace.ts) and [`harness/trace.ts`](../harness/trace.ts)). It wraps the adapter pool's `query` (and, on MySQL, `execute`) for one call after 10 warmups. It records every statement with its round-trip time, then replays the count and page statements under `EXPLAIN ANALYZE`. The wrapper is never installed during the timed sweep.
- **Round trip** is the time from the driver call until its promise settles: network, server execution and driver row parsing. The rest of the call's wall time is reported as **driver, mapping and reconstruction**.
- **Each traced call is a single sample.** Read it for proportions. The sweep's medians are the timing reference.

## Summary

1. **A list call is six sequential statements, and the first two account for almost all of it.**
   - **What it runs.** `findDocuments` runs a count, then the page, then two locale lookups, the store-table union and the meta rows.
   - **Where the time goes.** At 10k, the count and page statements take 83–92% of the wall time of the article lists on both engines. Locale lookups, field values, meta rows and in-process reconstruction add only 2.5–7.6 ms together.
   - **What follows.** Reconstruction is not where list time goes.
2. **The count statement repeats the page statement's work.**
   - **What it does.** It runs the same view, window, filters and sort join, but without `LIMIT`.
   - **The cost.** For filter plus sort it is nearly half the call on both engines: 22 of 51 ms on PostgreSQL and 42 of 94 ms on MySQL.
   - **The fix.** Folding the total into the page statement with `COUNT(*) OVER ()` would remove the second pass. Experiment E3 indicates the potential:
     - **The combined statement.** A simplified combined statement measured 26 ms on PostgreSQL and 49 ms on MySQL under `EXPLAIN ANALYZE`.
     - **The comparison.** The two real statements took about 47 and 86 ms as driver round trips.
     - **Why it is indicative.** E3 omits the path projection and is timed differently, so this is not a measured end-to-end saving.
3. **The current-version window runs over every version in the installation before the collection filter applies.**
   - **Shown in both engines' plans.** The `collection_id` predicate sits above the `ROW_NUMBER()` window.
   - **Why.** Both views partition by `document_id` alone, so neither engine can push the predicate below the window.
   - **The effect.** Every list statement numbers every non-deleted version of every document, in every collection.
   - **History counts too.** Historical versions are not marked deleted: `is_deleted` is set only when a whole document is soft-deleted (`packages/db-postgres/src/modules/storage/storage-commands.ts:1123`). The window input therefore grows with saves as well as documents.
   - **The fix.** Partitioning the window by `(collection_id, document_id)` lets both engines push the filter down to the existing `idx_documents_current_view` index. A count on the 200-document media collection then fell from 2.8 to 0.23 ms on PostgreSQL and from 9.0 to 0.20 ms on MySQL (experiment E1).
4. **The count also carries the sort's `LEFT JOIN LATERAL`, which a count never needs.**
   - **The cost.** For a sorted list without a filter, the lateral adds about 10 ms on PostgreSQL (15.2 against 5.5 ms) and about 22 ms on MySQL (36.7 against 14.3 ms) at 10k (experiment E2).
5. **PostgreSQL still joins `byline_documents` before `LIMIT` (#40). MySQL already defers that join.**
   - **PostgreSQL.** The PostgreSQL page plan looks up `byline_documents` 10,000 times before its top-N sort, about 4 ms of a 9.4 ms page statement.
   - **MySQL.** MySQL sorts the windowed rows first and looks up `byline_documents` only for the 20 survivors.
   - **Realistic scale.** At realistic scale this is a real but secondary cost on PostgreSQL. Findings 2 and 3 are larger.
6. **The substring filter dominates filter plus sort, and each engine pays for it differently.**
   - **PostgreSQL.** It sequentially scans every `byline_store_text` row in the database, all 40,600 rows across every field, collection and locale. That takes about 15 ms of a 26 ms statement.
   - **MySQL.** It probes `byline_store_text` by `document_version_id` once per windowed document, 10,000 lookups taking about 32 ms of a 51 ms statement.
   - **What the plans show.** An ordinary B-tree cannot seek a leading-wildcard pattern such as `'%storage%'`. PostgreSQL therefore chose a sequential scan of the whole table. MySQL uses its version-key index (`unique_text_field`) to reach each document's rows, then tests the pattern row by row. A PostgreSQL trigram index (`pg_trgm`) could serve the pattern, but this run did not test one.

## Statement breakdown at 10k (one traced call per shape)

| Shape | Engine | Wall | count | page | locales (2) | field values | meta | driver, mapping, reconstruction |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Page of 20 | PostgreSQL | 15.28 | 5.20 | 7.55 | 0.52 | 1.22 | 0.23 | 0.56 |
| | MySQL | 23.67 | 11.87 | 8.91 | 0.55 | 1.57 | 0.24 | 0.53 |
| Filter + sort | PostgreSQL | 50.65 | 22.33 | 24.22 | 0.84 | 1.52 | 0.28 | 1.47 |
| | MySQL | 93.89 | 41.94 | 44.30 | 1.17 | 3.53 | 0.51 | 2.43 |
| Filter + sort, SDK defaults | PostgreSQL | 52.13 | 23.01 | 24.25 | 0.92 | 2.30 | 0.28 | 1.36 |
| | MySQL | 80.90 | 37.42 | 39.77 | 0.72 | 1.90 | 0.27 | 0.82 |
| Media page of 20 (200 docs) | PostgreSQL | 8.24 | 2.51 | 3.21 | 0.54 | 0.98 | 0.28 | 0.72 |
| | MySQL | 19.49 | 7.43 | 7.43 | 0.89 | 1.54 | 0.28 | 1.92 |

All times are in milliseconds.

- **SDK defaults.** This row adds `onMissingLocale: 'fallback'`, `localeVisibility: 'editorial'` and `localized: false` to the filter and sort, which is what the client SDK and `parseWhere`/`parseSort` produce for this fixture's non-localized fields.
  - **PostgreSQL.** It costs about the same as the bare adapter call.
  - **MySQL.** It measured lower in this single sample. The cause is unverified, and it is not used below.
  - **Not exercised.** A localized field would compile a per-row locale-eligibility expression that this fixture does not exercise.
- **Media page.** It shows finding 3 directly. Listing a 200-document collection still costs about half a 10,000-document list on PostgreSQL and about 80% on MySQL, because both window over all 10,200 versions.

## Experiments (raw SQL on the 10k fixture, no code changes)

Each query ran twice, and the second run is reported. The figures are PostgreSQL `Execution Time` and MySQL's top-level `EXPLAIN ANALYZE` actual time, in milliseconds.

| Experiment | PostgreSQL | MySQL |
|---|---:|---:|
| **E1** count, media, through the current view | 2.82 | 9.01 |
| **E1** count, media, window partitioned by `(collection_id, document_id)` | 0.23 | 0.20 |
| **E1** count, articles, through the current view | 5.48 | 14.3 |
| **E1** count, articles, partitioned window | 5.13 | 10.7 |
| **E2** sorted-list count with the `LATERAL` sort join (compare with E1 articles, current view) | 15.22 | 36.7 |
| **E3** filter plus sort as one simplified statement with `COUNT(*) OVER ()`, indicative only (see below) | 25.98 | 48.6 |

**E1, the partitioned window.**

- **Pushdown.** With `collection_id` in the partition, PostgreSQL uses an index-only scan on `idx_documents_current_view (collection_id, document_id, is_deleted, id)`. MySQL uses a covering lookup on `idx_documents_collection_document_deleted`. Both indexes already exist.
- **Forms tested.** I verified the plan in three forms: a derived table, the view's own CTE form, and a temporary view created in `byline_bench_dev` and then dropped.
- **Why it is equivalent.** Because `document_id` determines `collection_id`, the partition change cannot change which version is current.
- **The cost.** The production change is a redefinition of both views, which means a core storage migration step for each adapter.

**E2, the count without the sort join.**

- **Why it is safe.** A `LEFT JOIN LATERAL … LIMIT 1` can neither add nor remove rows, so dropping it from the count is behaviour-preserving.
- **Where it lives.** It is a `findDocuments` change in each adapter (`packages/db-postgres/src/modules/storage/storage-queries.ts`, count query in `findDocuments`; same in `packages/db-mysql`).

**E3, `COUNT(*) OVER ()`. This is indicative potential, not a comparable measurement.**

- **What was timed.** E3 is a simplified combined statement. It omits the page statement's path projection. It is timed by `EXPLAIN ANALYZE` (server execution), while the count and page figures are driver round trips for the real statements. The two cannot be subtracted to give a speedup.
- **What it shows.** One pass that returns both the page and its total costs about the same as the page statement alone. That suggests most of the count's cost can be removed.
- **The edge case.** A page past the end returns no rows and therefore no total, so an adapter change would still need a count fallback for an empty page beyond page 1.
- **Engine support.** Both engines support the window form at the adapter's engine floors (PostgreSQL 15+, MySQL 8.0.16+).
- **What would measure it.** A real saving can only be measured on an implemented change, through the timed harness.

### Experiment SQL (PostgreSQL)

The MySQL form differs in three ways:

- `ILIKE` becomes `LIKE`;
- literal quoting differs;
- the ordering clause differs. MySQL has no `NULLS LAST`, so the E3 order is `_sort._sort_value DESC, …`, which matches the adapter's own MySQL order clause.

```sql
-- E1, current view
SELECT count(*) FROM byline_current_documents d WHERE d.collection_id = :collection;
-- E1, partitioned window
SELECT count(*) FROM (
  SELECT v.id, v.document_id, v.collection_id,
         row_number() OVER (PARTITION BY v.collection_id, v.document_id ORDER BY v.id DESC) rn
  FROM byline_document_versions v WHERE NOT v.is_deleted
) sq JOIN byline_documents d ON d.id = sq.document_id
WHERE sq.rn = 1 AND sq.collection_id = :collection;
-- E2, sorted-list count as the adapter issues it
SELECT count(*) FROM byline_current_documents d
LEFT JOIN LATERAL (SELECT value_integer AS v FROM byline_store_numeric
  WHERE document_version_id = d.id AND field_name = 'views' AND (locale = 'en' OR locale = 'all') LIMIT 1) s ON true
WHERE d.collection_id = :articles;
-- E3, one statement
SELECT d.*, count(*) OVER () AS total FROM byline_current_documents d
LEFT JOIN LATERAL (SELECT value_integer AS _sort_value FROM byline_store_numeric
  WHERE document_version_id = d.id AND field_name = 'views' AND (locale = 'en' OR locale = 'all') LIMIT 1) _sort ON true
WHERE d.collection_id = :articles AND EXISTS (SELECT 1 FROM byline_store_text
  WHERE document_version_id = d.id AND field_name = 'title' AND (locale = 'en' OR locale = 'all') AND value ILIKE '%storage%')
ORDER BY _sort._sort_value DESC NULLS LAST, d.created_at DESC, d.document_id DESC LIMIT 20;
```

## Answers to the spec's §5 questions

**Realistic-scale results.** Per operation, these are in the [sweep summary](./2026-12-05-storage-sweep-summary.md). Single-document, batch and populate reads are flat. List shapes grow with the number of versions in the installation, not only with the size of the listed collection.

**#40, PostgreSQL list.**

- **The dominant statements.** At realistic scale, the count and the page dominate the list call about equally.
- **Inside the page statement.**
  - **For a plain page,** the cost divides between the installation-wide window (about 4 ms at 10,200 versions) and the pre-`LIMIT` `byline_documents` join (about 4 ms).
  - **For filter plus sort,** the substring scan dominates.
- **Ranked by measured effect at 10k:**
  1. **Remove the duplicate pass** with `COUNT(*) OVER ()` plus an empty-page fallback. The count repeats the page's work and took close to half of every traced list call. E3 indicates, but does not measure end to end, that one combined statement costs about as much as the page alone.
  2. **Drop the sort join from the count.** It is behaviour-preserving and saves about 10 ms per sorted list.
  3. **Partition the views by `(collection_id, document_id)`.** This makes every list cost follow its own collection rather than the installation. The gain grows with the number of collections and the depth of version history, so a site with several collections and long histories feels it most.
  4. **Defer the `byline_documents` join** past `LIMIT`. This is about 4 ms on the PostgreSQL page statement at 10k.
- **Not justified at realistic scale.** A `pg_trgm` index for leading-wildcard filters remains an option in #40, but this run gives no realistic-scale reason to add one.
- **The trigger.** The trace does not change the deployment trigger recorded in #40.

**#53, MySQL.**

- **Same shape, higher cost.** MySQL materializes the same installation-wide window. At 10,200 versions the CTE takes about 8 ms, against about 4 ms for PostgreSQL's window.
- **The filter path.** MySQL evaluates the substring filter as a per-document index probe rather than a table scan. That makes filter plus sort about 1.9× PostgreSQL's time at realistic scale.
- **Already done.** MySQL already defers the `byline_documents` join (finding 5), so #40's original mitigation does not apply to it.
- **Mitigation.** E1 and E2 measured proportionally larger savings on MySQL, and E3 indicates a similar potential. MySQL needs the same mitigations as PostgreSQL, not an adapter-specific one.

Maintainability findings and the restructuring proposals that would carry these query changes are in the [read-path code review](./2026-12-read-path-review.md).

---

## Appendix A — PostgreSQL trace with plans

The raw output of `bench:trace --engine postgres --scale 10000 --plans` follows, unedited apart from its title line and trailing whitespace.

- Engine: PostgreSQL 18.4 (Debian 18.4-1.pgdg13+1)
- One traced call per shape after 10 warmups. Round trip = driver promise time.

### page of 20

Wall 15.28 ms · round trips 14.72 ms over 6 statements · driver, mapping and reconstruction 0.56 ms · total=10000

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 5.20 |
| 2 | page | 7.55 |
| 3 | locales (ledger) | 0.29 |
| 4 | locales (advertised) | 0.23 |
| 5 | field values (store union) | 1.22 |
| 6 | meta rows | 0.23 |

#### page of 20 — count statement

```sql
SELECT count(*)::int AS total
      FROM byline_current_documents d

      WHERE d.collection_id = $1
```

Bindings: `["01a2424f-ea88-74dc-9016-47ba18554133"]`

```
Aggregate  (cost=1660.88..1660.89 rows=1 width=4) (actual time=7.081..7.081 rows=1.00 loops=1)
  Buffers: shared hit=20316
  ->  Nested Loop  (cost=1096.42..1660.26 rows=50 width=605) (actual time=1.403..6.837 rows=10000.00 loops=1)
        Buffers: shared hit=20316
        ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=16) (actual time=1.401..3.348 rows=10000.00 loops=1)
              Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
              Rows Removed by Filter: 200
              Buffers: shared hit=315
              ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=301) (actual time=1.367..2.908 rows=10200.00 loops=1)
                    Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                    Run Condition: (row_number() OVER w1 <= 1)
                    Storage: Memory  Maximum Storage: 17kB
                    Buffers: shared hit=315
                    ->  Sort  (cost=1096.13..1121.63 rows=10200 width=48) (actual time=1.365..1.597 rows=10200.00 loops=1)
                          Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                          Sort Method: quicksort  Memory: 1022kB
                          Buffers: shared hit=315
                          ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=48) (actual time=0.025..0.498 rows=10200.00 loops=1)
                                Filter: (NOT is_deleted)
                                Buffers: shared hit=315
        ->  Index Only Scan using byline_documents_pkey on byline_documents  (cost=0.29..4.14 rows=1 width=16) (actual time=0.000..0.000 rows=1.00 loops=10000)
              Index Cond: (id = sq.document_id)
              Heap Fetches: 0
              Index Searches: 10000
              Buffers: shared hit=20001
Planning:
  Buffers: shared hit=6
Planning Time: 0.064 ms
Execution Time: 7.092 ms
```

#### page of 20 — page statement

```sql
SELECT d.*, (
      SELECT "byline_document_paths"."path" FROM "byline_document_paths"
      WHERE "byline_document_paths"."document_id" = d.document_id
        AND "byline_document_paths"."locale" = ANY(ARRAY[$1, COALESCE(d.source_locale, $2)]::text[])
      ORDER BY array_position(ARRAY[$3, COALESCE(d.source_locale, $4)]::text[], "byline_document_paths"."locale")
      LIMIT 1
    ) AS path
      FROM byline_current_documents d

      WHERE d.collection_id = $5
      ORDER BY d.created_at DESC
      LIMIT $6
      OFFSET $7
```

Bindings: `["en","en","en","en","01a2424f-ea88-74dc-9016-47ba18554133",20,0]`

```
Limit  (cost=1845.59..2012.29 rows=20 width=923) (actual time=9.362..9.388 rows=20.00 loops=1)
  Buffers: shared hit=30375
  ->  Result  (cost=1845.59..2262.34 rows=50 width=923) (actual time=9.362..9.387 rows=20.00 loops=1)
        Buffers: shared hit=30375
        ->  Sort  (cost=1845.59..1845.71 rows=50 width=407) (actual time=9.355..9.356 rows=20.00 loops=1)
              Sort Key: sq.created_at DESC
              Sort Method: top-N heapsort  Memory: 30kB
              Buffers: shared hit=30315
              ->  Nested Loop  (cost=1096.42..1844.26 rows=50 width=407) (actual time=1.853..8.112 rows=10000.00 loops=1)
                    Buffers: shared hit=30315
                    ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=130) (actual time=1.851..3.981 rows=10000.00 loops=1)
                          Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
                          Rows Removed by Filter: 200
                          Buffers: shared hit=315
                          ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=138) (actual time=1.815..3.512 rows=10200.00 loops=1)
                                Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                Run Condition: (row_number() OVER w1 <= 1)
                                Storage: Memory  Maximum Storage: 17kB
                                Buffers: shared hit=315
                                ->  Sort  (cost=1096.13..1121.63 rows=10200 width=130) (actual time=1.814..2.053 rows=10200.00 loops=1)
                                      Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                      Sort Method: quicksort  Memory: 1500kB
                                      Buffers: shared hit=315
                                      ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=130) (actual time=0.024..0.595 rows=10200.00 loops=1)
                                            Filter: (NOT is_deleted)
                                            Buffers: shared hit=315
                    ->  Index Scan using byline_documents_pkey on byline_documents  (cost=0.29..7.82 rows=1 width=293) (actual time=0.000..0.000 rows=1.00 loops=10000)
                          Index Cond: (id = sq.document_id)
                          Index Searches: 10000
                          Buffers: shared hit=30000
        SubPlan 1
          ->  Limit  (cost=8.32..8.32 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                Buffers: shared hit=60
                ->  Sort  (cost=8.32..8.32 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                      Sort Key: (array_position(ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text], (byline_document_paths.locale)::text))
                      Sort Method: quicksort  Memory: 25kB
                      Buffers: shared hit=60
                      ->  Index Scan using idx_document_paths_document_id on byline_document_paths  (cost=0.29..8.31 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                            Index Cond: (document_id = sq.document_id)
                            Filter: ((locale)::text = ANY (ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text]))
                            Index Searches: 20
                            Buffers: shared hit=60
Planning:
  Buffers: shared hit=6
Planning Time: 0.090 ms
Execution Time: 9.401 ms
```

### filter + sort

Wall 50.65 ms · round trips 49.19 ms over 6 statements · driver, mapping and reconstruction 1.47 ms · total=666

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 22.33 |
| 2 | page | 24.22 |
| 3 | locales (ledger) | 0.52 |
| 4 | locales (advertised) | 0.32 |
| 5 | field values (store union) | 1.52 |
| 6 | meta rows | 0.28 |

#### filter + sort — count statement

```sql
SELECT count(*)::int AS total
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = $1
            AND (locale = $2 OR locale = 'all')
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = $3 AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = $4
        AND (locale = $5 OR locale = 'all')
        AND value ILIKE $6
    )
```

Bindings: `["views","en","01a2424f-ea88-74dc-9016-47ba18554133","title","en","%storage%"]`

```
Aggregate  (cost=4659.27..4659.28 rows=1 width=4) (actual time=24.034..24.036 rows=1.00 loops=1)
  Buffers: shared hit=24049
  ->  Nested Loop Left Join  (cost=1661.67..4659.23 rows=14 width=0) (actual time=7.833..24.015 rows=666.00 loops=1)
        Buffers: shared hit=24049
        ->  Hash Right Semi Join  (cost=1661.38..4216.97 rows=14 width=16) (actual time=7.830..23.255 rows=666.00 loops=1)
              Hash Cond: (byline_store_text.document_version_id = d.id)
              Buffers: shared hit=22049
              ->  Seq Scan on byline_store_text  (cost=0.00..2545.00 rows=2787 width=16) (actual time=0.138..15.462 rows=666.00 loops=1)
                    Filter: ((value ~~* '%storage%'::text) AND ((field_name)::text = 'title'::text) AND (((locale)::text = 'en'::text) OR ((locale)::text = 'all'::text)))
                    Rows Removed by Filter: 39934
                    Buffers: shared hit=1733
              ->  Hash  (cost=1660.76..1660.76 rows=50 width=16) (actual time=7.692..7.693 rows=10000.00 loops=1)
                    Buckets: 16384 (originally 1024)  Batches: 1 (originally 1)  Memory Usage: 597kB
                    Buffers: shared hit=20316
                    ->  Subquery Scan on d  (cost=1096.42..1660.76 rows=50 width=16) (actual time=1.361..7.115 rows=10000.00 loops=1)
                          Buffers: shared hit=20316
                          ->  Nested Loop  (cost=1096.42..1660.26 rows=50 width=605) (actual time=1.361..6.708 rows=10000.00 loops=1)
                                Buffers: shared hit=20316
                                ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=32) (actual time=1.359..3.351 rows=10000.00 loops=1)
                                      Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
                                      Rows Removed by Filter: 200
                                      Buffers: shared hit=315
                                      ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=301) (actual time=1.326..2.874 rows=10200.00 loops=1)
                                            Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                            Run Condition: (row_number() OVER w1 <= 1)
                                            Storage: Memory  Maximum Storage: 17kB
                                            Buffers: shared hit=315
                                            ->  Sort  (cost=1096.13..1121.63 rows=10200 width=48) (actual time=1.325..1.564 rows=10200.00 loops=1)
                                                  Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                                  Sort Method: quicksort  Memory: 1022kB
                                                  Buffers: shared hit=315
                                                  ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=48) (actual time=0.015..0.468 rows=10200.00 loops=1)
                                                        Filter: (NOT is_deleted)
                                                        Buffers: shared hit=315
                                ->  Index Only Scan using byline_documents_pkey on byline_documents  (cost=0.29..4.14 rows=1 width=16) (actual time=0.000..0.000 rows=1.00 loops=10000)
                                      Index Cond: (id = sq.document_id)
                                      Heap Fetches: 0
                                      Index Searches: 10000
                                      Buffers: shared hit=20001
        ->  Limit  (cost=0.29..31.57 rows=1 width=4) (actual time=0.001..0.001 rows=1.00 loops=666)
              Buffers: shared hit=2000
              ->  Index Scan using unique_numeric_field on byline_store_numeric  (cost=0.29..31.57 rows=1 width=4) (actual time=0.001..0.001 rows=1.00 loops=666)
                    Index Cond: ((document_version_id = d.id) AND ((locale)::text = ANY ('{en,all}'::text[])))
                    Filter: ((field_name)::text = 'views'::text)
                    Rows Removed by Filter: 1
                    Index Searches: 666
                    Buffers: shared hit=2000
Planning:
  Buffers: shared hit=12
Planning Time: 0.138 ms
Execution Time: 24.050 ms
```

#### filter + sort — page statement

```sql
SELECT d.*, (
      SELECT "byline_document_paths"."path" FROM "byline_document_paths"
      WHERE "byline_document_paths"."document_id" = d.document_id
        AND "byline_document_paths"."locale" = ANY(ARRAY[$1, COALESCE(d.source_locale, $2)]::text[])
      ORDER BY array_position(ARRAY[$3, COALESCE(d.source_locale, $4)]::text[], "byline_document_paths"."locale")
      LIMIT 1
    ) AS path
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = $5
            AND (locale = $6 OR locale = 'all')
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = $7 AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = $8
        AND (locale = $9 OR locale = 'all')
        AND value ILIKE $10
    )
      ORDER BY _sort._sort_value DESC NULLS LAST, d.created_at DESC, d.document_id DESC
      LIMIT $11
      OFFSET $12
```

Bindings: `["en","en","en","en","views","en","01a2424f-ea88-74dc-9016-47ba18554133","title","en","%storage%",20,0]`

```
Limit  (cost=4842.86..4959.55 rows=14 width=927) (actual time=25.686..25.718 rows=20.00 loops=1)
  Buffers: shared hit=34108
  ->  Result  (cost=4842.86..4959.55 rows=14 width=927) (actual time=25.686..25.717 rows=20.00 loops=1)
        Buffers: shared hit=34108
        ->  Sort  (cost=4842.86..4842.89 rows=14 width=411) (actual time=25.678..25.679 rows=20.00 loops=1)
              Sort Key: byline_store_numeric.value_integer DESC NULLS LAST, sq.created_at DESC, sq.document_id DESC
              Sort Method: top-N heapsort  Memory: 29kB
              Buffers: shared hit=34048
              ->  Nested Loop Left Join  (cost=1845.17..4842.59 rows=14 width=411) (actual time=9.433..25.599 rows=666.00 loops=1)
                    Buffers: shared hit=34048
                    ->  Hash Right Semi Join  (cost=1844.88..4400.47 rows=14 width=407) (actual time=9.430..24.817 rows=666.00 loops=1)
                          Hash Cond: (byline_store_text.document_version_id = sq.id)
                          Buffers: shared hit=32048
                          ->  Seq Scan on byline_store_text  (cost=0.00..2545.00 rows=2787 width=16) (actual time=0.130..15.390 rows=666.00 loops=1)
                                Filter: ((value ~~* '%storage%'::text) AND ((field_name)::text = 'title'::text) AND (((locale)::text = 'en'::text) OR ((locale)::text = 'all'::text)))
                                Rows Removed by Filter: 39934
                                Buffers: shared hit=1733
                          ->  Hash  (cost=1844.26..1844.26 rows=50 width=407) (actual time=9.299..9.300 rows=10000.00 loops=1)
                                Buckets: 16384 (originally 1024)  Batches: 1 (originally 1)  Memory Usage: 1408kB
                                Buffers: shared hit=30315
                                ->  Nested Loop  (cost=1096.42..1844.26 rows=50 width=407) (actual time=1.853..8.173 rows=10000.00 loops=1)
                                      Buffers: shared hit=30315
                                      ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=130) (actual time=1.851..3.960 rows=10000.00 loops=1)
                                            Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
                                            Rows Removed by Filter: 200
                                            Buffers: shared hit=315
                                            ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=138) (actual time=1.816..3.483 rows=10200.00 loops=1)
                                                  Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                                  Run Condition: (row_number() OVER w1 <= 1)
                                                  Storage: Memory  Maximum Storage: 17kB
                                                  Buffers: shared hit=315
                                                  ->  Sort  (cost=1096.13..1121.63 rows=10200 width=130) (actual time=1.815..2.057 rows=10200.00 loops=1)
                                                        Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                                        Sort Method: quicksort  Memory: 1500kB
                                                        Buffers: shared hit=315
                                                        ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=130) (actual time=0.014..0.557 rows=10200.00 loops=1)
                                                              Filter: (NOT is_deleted)
                                                              Buffers: shared hit=315
                                      ->  Index Scan using byline_documents_pkey on byline_documents  (cost=0.29..7.82 rows=1 width=293) (actual time=0.000..0.000 rows=1.00 loops=10000)
                                            Index Cond: (id = sq.document_id)
                                            Index Searches: 10000
                                            Buffers: shared hit=30000
                    ->  Limit  (cost=0.29..31.57 rows=1 width=4) (actual time=0.001..0.001 rows=1.00 loops=666)
                          Buffers: shared hit=2000
                          ->  Index Scan using unique_numeric_field on byline_store_numeric  (cost=0.29..31.57 rows=1 width=4) (actual time=0.001..0.001 rows=1.00 loops=666)
                                Index Cond: ((document_version_id = sq.id) AND ((locale)::text = ANY ('{en,all}'::text[])))
                                Filter: ((field_name)::text = 'views'::text)
                                Rows Removed by Filter: 1
                                Index Searches: 666
                                Buffers: shared hit=2000
        SubPlan 1
          ->  Limit  (cost=8.32..8.32 rows=1 width=24) (actual time=0.002..0.002 rows=1.00 loops=20)
                Buffers: shared hit=60
                ->  Sort  (cost=8.32..8.32 rows=1 width=24) (actual time=0.002..0.002 rows=1.00 loops=20)
                      Sort Key: (array_position(ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text], (byline_document_paths.locale)::text))
                      Sort Method: quicksort  Memory: 25kB
                      Buffers: shared hit=60
                      ->  Index Scan using idx_document_paths_document_id on byline_document_paths  (cost=0.29..8.31 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                            Index Cond: (document_id = sq.document_id)
                            Filter: ((locale)::text = ANY (ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text]))
                            Index Searches: 20
                            Buffers: shared hit=60
Planning:
  Buffers: shared hit=12
Planning Time: 0.178 ms
Execution Time: 25.738 ms
```

### filter + sort (SDK defaults)

Wall 52.13 ms · round trips 50.77 ms over 6 statements · driver, mapping and reconstruction 1.36 ms · total=666

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 23.01 |
| 2 | page | 24.25 |
| 3 | locales (ledger) | 0.56 |
| 4 | locales (advertised) | 0.36 |
| 5 | field values (store union) | 2.30 |
| 6 | meta rows | 0.28 |

#### filter + sort (SDK defaults) — count statement

```sql
SELECT count(*)::int AS total
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = $1
            AND (locale = 'all' OR locale = COALESCE(d.source_locale, $2))
          ORDER BY CASE WHEN locale = 'all' THEN 0 ELSE 1 END
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = $3 AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = $4
        AND (locale = 'all' OR locale = COALESCE(d.source_locale, $5))
        AND value ILIKE $6
    )
```

Bindings: `["views","en","01a2424f-ea88-74dc-9016-47ba18554133","title","en","%storage%"]`

```
Aggregate  (cost=4640.58..4640.60 rows=1 width=4) (actual time=28.416..28.420 rows=1.00 loops=1)
  Buffers: shared hit=34048
  ->  Nested Loop Left Join  (cost=1876.96..4640.55 rows=14 width=0) (actual time=9.186..28.374 rows=666.00 loops=1)
        Buffers: shared hit=34048
        ->  Hash Right Semi Join  (cost=1845.38..4198.04 rows=14 width=19) (actual time=9.174..26.624 rows=666.00 loops=1)
              Hash Cond: (byline_store_text.document_version_id = d.id)
              Join Filter: (((byline_store_text.locale)::text = 'all'::text) OR ((byline_store_text.locale)::text = (COALESCE(d.source_locale, 'en'::character varying))::text))
              Buffers: shared hit=32048
              ->  Seq Scan on byline_store_text  (cost=0.00..2342.00 rows=2787 width=20) (actual time=0.218..17.447 rows=666.00 loops=1)
                    Filter: ((value ~~* '%storage%'::text) AND ((field_name)::text = 'title'::text))
                    Rows Removed by Filter: 39934
                    Buffers: shared hit=1733
              ->  Hash  (cost=1844.76..1844.76 rows=50 width=19) (actual time=8.954..8.957 rows=10000.00 loops=1)
                    Buckets: 16384 (originally 1024)  Batches: 1 (originally 1)  Memory Usage: 627kB
                    Buffers: shared hit=30315
                    ->  Subquery Scan on d  (cost=1096.42..1844.76 rows=50 width=19) (actual time=1.536..8.306 rows=10000.00 loops=1)
                          Buffers: shared hit=30315
                          ->  Nested Loop  (cost=1096.42..1844.26 rows=50 width=570) (actual time=1.535..7.876 rows=10000.00 loops=1)
                                Buffers: shared hit=30315
                                ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=32) (actual time=1.533..3.540 rows=10000.00 loops=1)
                                      Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
                                      Rows Removed by Filter: 200
                                      Buffers: shared hit=315
                                      ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=301) (actual time=1.497..3.090 rows=10200.00 loops=1)
                                            Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                            Run Condition: (row_number() OVER w1 <= 1)
                                            Storage: Memory  Maximum Storage: 17kB
                                            Buffers: shared hit=315
                                            ->  Sort  (cost=1096.13..1121.63 rows=10200 width=48) (actual time=1.496..1.726 rows=10200.00 loops=1)
                                                  Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                                  Sort Method: quicksort  Memory: 1022kB
                                                  Buffers: shared hit=315
                                                  ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=48) (actual time=0.024..0.535 rows=10200.00 loops=1)
                                                        Filter: (NOT is_deleted)
                                                        Buffers: shared hit=315
                                ->  Index Scan using byline_documents_pkey on byline_documents  (cost=0.29..7.82 rows=1 width=19) (actual time=0.000..0.000 rows=1.00 loops=10000)
                                      Index Cond: (id = sq.document_id)
                                      Index Searches: 10000
                                      Buffers: shared hit=30000
        ->  Limit  (cost=31.58..31.59 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
              Buffers: shared hit=2000
              ->  Sort  (cost=31.58..31.59 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
                    Sort Key: (CASE WHEN ((byline_store_numeric.locale)::text = 'all'::text) THEN 0 ELSE 1 END)
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=2000
                    ->  Index Scan using unique_numeric_field on byline_store_numeric  (cost=0.29..31.57 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
                          Index Cond: ((document_version_id = d.id) AND ((locale)::text = ANY (ARRAY['all'::text, (COALESCE(d.source_locale, 'en'::character varying))::text])))
                          Filter: ((field_name)::text = 'views'::text)
                          Rows Removed by Filter: 1
                          Index Searches: 666
                          Buffers: shared hit=2000
Planning:
  Buffers: shared hit=12
Planning Time: 0.195 ms
Execution Time: 28.446 ms
```

#### filter + sort (SDK defaults) — page statement

```sql
SELECT d.*, (
      SELECT "byline_document_paths"."path" FROM "byline_document_paths"
      WHERE "byline_document_paths"."document_id" = d.document_id
        AND "byline_document_paths"."locale" = ANY(ARRAY[$1, COALESCE(d.source_locale, $2)]::text[])
      ORDER BY array_position(ARRAY[$3, COALESCE(d.source_locale, $4)]::text[], "byline_document_paths"."locale")
      LIMIT 1
    ) AS path
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = $5
            AND (locale = 'all' OR locale = COALESCE(d.source_locale, $6))
          ORDER BY CASE WHEN locale = 'all' THEN 0 ELSE 1 END
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = $7 AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = $8
        AND (locale = 'all' OR locale = COALESCE(d.source_locale, $9))
        AND value ILIKE $10
    )
      ORDER BY _sort._sort_value DESC NULLS LAST, d.created_at DESC, d.document_id DESC
      LIMIT $11
      OFFSET $12
```

Bindings: `["en","en","en","en","views","en","01a2424f-ea88-74dc-9016-47ba18554133","title","en","%storage%",20,0]`

```
Limit  (cost=4640.31..4757.00 rows=14 width=927) (actual time=30.614..30.669 rows=20.00 loops=1)
  Buffers: shared hit=34108
  ->  Result  (cost=4640.31..4757.00 rows=14 width=927) (actual time=30.613..30.668 rows=20.00 loops=1)
        Buffers: shared hit=34108
        ->  Sort  (cost=4640.31..4640.35 rows=14 width=411) (actual time=30.587..30.592 rows=20.00 loops=1)
              Sort Key: byline_store_numeric.value_integer DESC NULLS LAST, sq.created_at DESC, sq.document_id DESC
              Sort Method: top-N heapsort  Memory: 29kB
              Buffers: shared hit=34048
              ->  Nested Loop Left Join  (cost=1876.46..4640.05 rows=14 width=411) (actual time=11.731..30.494 rows=666.00 loops=1)
                    Buffers: shared hit=34048
                    ->  Hash Right Semi Join  (cost=1844.88..4197.54 rows=14 width=407) (actual time=11.708..28.967 rows=666.00 loops=1)
                          Hash Cond: (byline_store_text.document_version_id = sq.id)
                          Join Filter: (((byline_store_text.locale)::text = 'all'::text) OR ((byline_store_text.locale)::text = (COALESCE(byline_documents.source_locale, 'en'::character varying))::text))
                          Buffers: shared hit=32048
                          ->  Seq Scan on byline_store_text  (cost=0.00..2342.00 rows=2787 width=20) (actual time=0.293..17.292 rows=666.00 loops=1)
                                Filter: ((value ~~* '%storage%'::text) AND ((field_name)::text = 'title'::text))
                                Rows Removed by Filter: 39934
                                Buffers: shared hit=1733
                          ->  Hash  (cost=1844.26..1844.26 rows=50 width=407) (actual time=11.409..11.412 rows=10000.00 loops=1)
                                Buckets: 16384 (originally 1024)  Batches: 1 (originally 1)  Memory Usage: 1408kB
                                Buffers: shared hit=30315
                                ->  Nested Loop  (cost=1096.42..1844.26 rows=50 width=407) (actual time=2.186..9.910 rows=10000.00 loops=1)
                                      Buffers: shared hit=30315
                                      ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=50 width=130) (actual time=2.181..4.593 rows=10000.00 loops=1)
                                            Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea88-74dc-9016-47ba18554133'::uuid))
                                            Rows Removed by Filter: 200
                                            Buffers: shared hit=315
                                            ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=138) (actual time=2.139..4.046 rows=10200.00 loops=1)
                                                  Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                                  Run Condition: (row_number() OVER w1 <= 1)
                                                  Storage: Memory  Maximum Storage: 17kB
                                                  Buffers: shared hit=315
                                                  ->  Sort  (cost=1096.13..1121.63 rows=10200 width=130) (actual time=2.135..2.416 rows=10200.00 loops=1)
                                                        Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                                        Sort Method: quicksort  Memory: 1500kB
                                                        Buffers: shared hit=315
                                                        ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=130) (actual time=0.032..0.684 rows=10200.00 loops=1)
                                                              Filter: (NOT is_deleted)
                                                              Buffers: shared hit=315
                                      ->  Index Scan using byline_documents_pkey on byline_documents  (cost=0.29..7.82 rows=1 width=293) (actual time=0.000..0.000 rows=1.00 loops=10000)
                                            Index Cond: (id = sq.document_id)
                                            Index Searches: 10000
                                            Buffers: shared hit=30000
                    ->  Limit  (cost=31.58..31.59 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
                          Buffers: shared hit=2000
                          ->  Sort  (cost=31.58..31.59 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
                                Sort Key: (CASE WHEN ((byline_store_numeric.locale)::text = 'all'::text) THEN 0 ELSE 1 END)
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=2000
                                ->  Index Scan using unique_numeric_field on byline_store_numeric  (cost=0.29..31.57 rows=1 width=8) (actual time=0.002..0.002 rows=1.00 loops=666)
                                      Index Cond: ((document_version_id = sq.id) AND ((locale)::text = ANY (ARRAY['all'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text])))
                                      Filter: ((field_name)::text = 'views'::text)
                                      Rows Removed by Filter: 1
                                      Index Searches: 666
                                      Buffers: shared hit=2000
        SubPlan 1
          ->  Limit  (cost=8.32..8.32 rows=1 width=24) (actual time=0.003..0.003 rows=1.00 loops=20)
                Buffers: shared hit=60
                ->  Sort  (cost=8.32..8.32 rows=1 width=24) (actual time=0.003..0.003 rows=1.00 loops=20)
                      Sort Key: (array_position(ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text], (byline_document_paths.locale)::text))
                      Sort Method: quicksort  Memory: 25kB
                      Buffers: shared hit=60
                      ->  Index Scan using idx_document_paths_document_id on byline_document_paths  (cost=0.29..8.31 rows=1 width=24) (actual time=0.002..0.003 rows=1.00 loops=20)
                            Index Cond: (document_id = sq.document_id)
                            Filter: ((locale)::text = ANY (ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text]))
                            Index Searches: 20
                            Buffers: shared hit=60
Planning:
  Buffers: shared hit=12
Planning Time: 0.302 ms
Execution Time: 30.709 ms
```

### media page of 20 (small collection)

Wall 8.24 ms · round trips 7.51 ms over 6 statements · driver, mapping and reconstruction 0.72 ms · total=200

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 2.51 |
| 2 | page | 3.21 |
| 3 | locales (ledger) | 0.31 |
| 4 | locales (advertised) | 0.23 |
| 5 | field values (store union) | 0.98 |
| 6 | meta rows | 0.28 |

#### media page of 20 (small collection) — count statement

```sql
SELECT count(*)::int AS total
      FROM byline_current_documents d

      WHERE d.collection_id = $1
```

Bindings: `["01a2424f-ea85-712d-8587-66907c172bdc"]`

```
Aggregate  (cost=1457.45..1457.46 rows=1 width=4) (actual time=3.158..3.158 rows=1.00 loops=1)
  Buffers: shared hit=716
  ->  Nested Loop  (cost=1096.42..1457.43 rows=1 width=605) (actual time=1.458..3.152 rows=200.00 loops=1)
        Buffers: shared hit=716
        ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=1 width=16) (actual time=1.456..3.085 rows=200.00 loops=1)
              Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea85-712d-8587-66907c172bdc'::uuid))
              Rows Removed by Filter: 10000
              Buffers: shared hit=315
              ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=301) (actual time=1.455..2.819 rows=10200.00 loops=1)
                    Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                    Run Condition: (row_number() OVER w1 <= 1)
                    Storage: Memory  Maximum Storage: 17kB
                    Buffers: shared hit=315
                    ->  Sort  (cost=1096.13..1121.63 rows=10200 width=48) (actual time=1.453..1.667 rows=10200.00 loops=1)
                          Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                          Sort Method: quicksort  Memory: 1022kB
                          Buffers: shared hit=315
                          ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=48) (actual time=0.028..0.533 rows=10200.00 loops=1)
                                Filter: (NOT is_deleted)
                                Buffers: shared hit=315
        ->  Index Only Scan using byline_documents_pkey on byline_documents  (cost=0.29..4.30 rows=1 width=16) (actual time=0.000..0.000 rows=1.00 loops=200)
              Index Cond: (id = sq.document_id)
              Heap Fetches: 0
              Index Searches: 200
              Buffers: shared hit=401
Planning:
  Buffers: shared hit=6
Planning Time: 0.077 ms
Execution Time: 3.168 ms
```

#### media page of 20 (small collection) — page statement

```sql
SELECT d.*, (
      SELECT "byline_document_paths"."path" FROM "byline_document_paths"
      WHERE "byline_document_paths"."document_id" = d.document_id
        AND "byline_document_paths"."locale" = ANY(ARRAY[$1, COALESCE(d.source_locale, $2)]::text[])
      ORDER BY array_position(ARRAY[$3, COALESCE(d.source_locale, $4)]::text[], "byline_document_paths"."locale")
      LIMIT 1
    ) AS path
      FROM byline_current_documents d

      WHERE d.collection_id = $5
      ORDER BY d.created_at DESC
      LIMIT $6
      OFFSET $7
```

Bindings: `["en","en","en","en","01a2424f-ea85-712d-8587-66907c172bdc",20,0]`

```
Limit  (cost=1461.44..1469.78 rows=1 width=923) (actual time=3.787..3.812 rows=20.00 loops=1)
  Buffers: shared hit=975
  ->  Result  (cost=1461.44..1469.78 rows=1 width=923) (actual time=3.786..3.811 rows=20.00 loops=1)
        Buffers: shared hit=975
        ->  Sort  (cost=1461.44..1461.45 rows=1 width=407) (actual time=3.779..3.780 rows=20.00 loops=1)
              Sort Key: sq.created_at DESC
              Sort Method: top-N heapsort  Memory: 30kB
              Buffers: shared hit=915
              ->  Nested Loop  (cost=1096.42..1461.43 rows=1 width=407) (actual time=1.822..3.753 rows=200.00 loops=1)
                    Buffers: shared hit=915
                    ->  Subquery Scan on sq  (cost=1096.13..1453.13 rows=1 width=130) (actual time=1.819..3.660 rows=200.00 loops=1)
                          Filter: ((sq.rn = 1) AND (sq.collection_id = '01a2424f-ea85-712d-8587-66907c172bdc'::uuid))
                          Rows Removed by Filter: 10000
                          Buffers: shared hit=315
                          ->  WindowAgg  (cost=1096.13..1300.13 rows=10200 width=138) (actual time=1.819..3.363 rows=10200.00 loops=1)
                                Window: w1 AS (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id ROWS UNBOUNDED PRECEDING)
                                Run Condition: (row_number() OVER w1 <= 1)
                                Storage: Memory  Maximum Storage: 17kB
                                Buffers: shared hit=315
                                ->  Sort  (cost=1096.13..1121.63 rows=10200 width=130) (actual time=1.817..2.047 rows=10200.00 loops=1)
                                      Sort Key: byline_document_versions.document_id, byline_document_versions.id DESC
                                      Sort Method: quicksort  Memory: 1500kB
                                      Buffers: shared hit=315
                                      ->  Seq Scan on byline_document_versions  (cost=0.00..417.00 rows=10200 width=130) (actual time=0.017..0.560 rows=10200.00 loops=1)
                                            Filter: (NOT is_deleted)
                                            Buffers: shared hit=315
                    ->  Index Scan using byline_documents_pkey on byline_documents  (cost=0.29..8.30 rows=1 width=293) (actual time=0.000..0.000 rows=1.00 loops=200)
                          Index Cond: (id = sq.document_id)
                          Index Searches: 200
                          Buffers: shared hit=600
        SubPlan 1
          ->  Limit  (cost=8.32..8.32 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                Buffers: shared hit=60
                ->  Sort  (cost=8.32..8.32 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                      Sort Key: (array_position(ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text], (byline_document_paths.locale)::text))
                      Sort Method: quicksort  Memory: 25kB
                      Buffers: shared hit=60
                      ->  Index Scan using idx_document_paths_document_id on byline_document_paths  (cost=0.29..8.31 rows=1 width=24) (actual time=0.001..0.001 rows=1.00 loops=20)
                            Index Cond: (document_id = sq.document_id)
                            Filter: ((locale)::text = ANY (ARRAY['en'::text, (COALESCE(byline_documents.source_locale, 'en'::character varying))::text]))
                            Index Searches: 20
                            Buffers: shared hit=60
Planning:
  Buffers: shared hit=6
Planning Time: 0.082 ms
Execution Time: 3.824 ms
```

## Appendix B — MySQL trace with plans

The raw output of `bench:trace --engine mysql --scale 10000 --plans` follows, unedited apart from its title line and trailing whitespace.

- Engine: MySQL 9.7.1
- One traced call per shape after 10 warmups. Round trip = driver promise time.

### page of 20

Wall 23.67 ms · round trips 23.14 ms over 6 statements · driver, mapping and reconstruction 0.53 ms · total=10000

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 11.87 |
| 2 | page | 8.91 |
| 3 | locales (ledger) | 0.30 |
| 4 | locales (advertised) | 0.25 |
| 5 | field values (store union) | 1.57 |
| 6 | meta rows | 0.24 |

#### page of 20 — count statement

```sql
SELECT CAST(COUNT(*) AS SIGNED) AS total
      FROM byline_current_documents d

      WHERE d.collection_id = ?
```

Bindings: `["01a24250-1853-7369-bd3b-968e93c0ad20"]`

```
-> Aggregate: count(0)  (cost=125 rows=1) (actual time=15..15 rows=1 loops=1)
    -> Nested loop inner join  (cost=123 rows=10.4) (actual time=8.12..14.8 rows=10000 loops=1)
        -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=119 rows=10.4) (actual time=8.11..9.46 rows=10000 loops=1)
            -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=8.09..8.93 rows=10200 loops=1)
                -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=8.09..8.09 rows=10200 loops=1)
                    -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.97..6.43 rows=10200 loops=1)
                        -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.96..4.52 rows=10200 loops=1)
                            -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00321..2.21 rows=10200 loops=1)
                                -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00292..1.8 rows=10200 loops=1)
        -> Single-row covering index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=429e-6..446e-6 rows=1 loops=10000)

```

#### page of 20 — page statement

```sql
SELECT d.*, (
      SELECT `byline_document_paths`.`path` FROM `byline_document_paths`
      WHERE `byline_document_paths`.`document_id` = d.document_id
        AND `byline_document_paths`.`locale` IN (?, COALESCE(d.source_locale, ?))
      ORDER BY FIELD(`byline_document_paths`.`locale`, ?, COALESCE(d.source_locale, ?))
      LIMIT 1
    ) AS path
      FROM byline_current_documents d

      WHERE d.collection_id = ?
      ORDER BY d.created_at DESC
      LIMIT ?
      OFFSET ?
```

Bindings: `["en","en","en","en","01a24250-1853-7369-bd3b-968e93c0ad20",20,0]`

```
-> Limit: 20 row(s)  (cost=12212 rows=20) (actual time=10.7..10.7 rows=20 loops=1)
    -> Nested loop inner join  (cost=12212 rows=10376) (actual time=10.7..10.7 rows=20 loops=1)
        -> Sort: created_at DESC  (cost=11172..11172 rows=10376) (actual time=10.7..10.7 rows=20 loops=1)
            -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=2391..3121 rows=10376) (actual time=7.99..9.3 rows=10000 loops=1)
                -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=7.97..8.76 rows=10200 loops=1)
                    -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=7.96..7.96 rows=10200 loops=1)
                        -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.8..6.27 rows=10200 loops=1)
                            -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.8..4.36 rows=10200 loops=1)
                                -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00325..2.13 rows=10200 loops=1)
                                    -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00287..1.75 rows=10200 loops=1)
        -> Single-row index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=854e-6..875e-6 rows=1 loops=20)
-> Select #2 (subquery in projection; dependent)
    -> Limit: 1 row(s)  (actual time=0.00187..0.00189 rows=1 loops=20)
        -> Sort: `field(byline_document_paths.locale,'en',coalesce(byline_documents.source_locale,'en'))`, limit input to 1 row(s) per chunk  (actual time=0.00181..0.00181 rows=1 loops=20)
            -> Stream results  (cost=0.27 rows=0.2) (actual time=0.00129..0.00148 rows=1 loops=20)
                -> Filter: ((byline_document_paths.document_id = sq.document_id) and (byline_document_paths.locale in ('en',coalesce(byline_documents.source_locale,'en'))))  (cost=0.27 rows=0.2) (actual time=0.00108..0.00123 rows=1 loops=20)
                    -> Index lookup on byline_document_paths using unique_document_paths_document_locale (document_id = sq.document_id)  (cost=0.27 rows=1) (actual time=877e-6..996e-6 rows=1 loops=20)

```

### filter + sort

Wall 93.89 ms · round trips 91.46 ms over 6 statements · driver, mapping and reconstruction 2.43 ms · total=666

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 41.94 |
| 2 | page | 44.30 |
| 3 | locales (ledger) | 0.69 |
| 4 | locales (advertised) | 0.48 |
| 5 | field values (store union) | 3.53 |
| 6 | meta rows | 0.51 |

#### filter + sort — count statement

```sql
SELECT CAST(COUNT(*) AS SIGNED) AS total
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = ?
            AND (locale = ? OR locale = 'all')
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = ? AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = ?
        AND (locale = ? OR locale = 'all')
        AND value LIKE ?
    )
```

Bindings: `["views","en","01a24250-1853-7369-bd3b-968e93c0ad20","title","en","%storage%"]`

```
-> Aggregate: count(0)  (cost=164 rows=1) (actual time=47.9..47.9 rows=1 loops=1)
    -> Nested loop left join  (cost=164 rows=1.04) (actual time=7.85..47.9 rows=666 loops=1)
        -> Nested loop semijoin (FirstMatch)  (cost=137 rows=0.519) (actual time=7.83..45.9 rows=666 loops=1)
            -> Nested loop inner join  (cost=123 rows=10.4) (actual time=7.77..15 rows=10000 loops=1)
                -> Invalidate materialized tables (row from sq)  (cost=119 rows=10.4) (actual time=7.77..9.58 rows=10000 loops=1)
                    -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=119 rows=10.4) (actual time=7.76..9.23 rows=10000 loops=1)
                        -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=7.74..8.66 rows=10200 loops=1)
                            -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=7.74..7.74 rows=10200 loops=1)
                                -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.71..6.1 rows=10200 loops=1)
                                    -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.71..4.24 rows=10200 loops=1)
                                        -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00313..2.08 rows=10200 loops=1)
                                            -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00263..1.71 rows=10200 loops=1)
                -> Single-row covering index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=435e-6..452e-6 rows=1 loops=10000)
            -> Filter: ((byline_store_text.field_name = 'title') and (byline_store_text.`value` like '%storage%'))  (cost=0.0489 rows=0.05) (actual time=0.00304..0.00304 rows=0.0666 loops=10000)
                -> Index lookup on byline_store_text using unique_text_field (document_version_id = sq.id), with index condition: ((byline_store_text.locale = 'en') or (byline_store_text.locale = 'all'))  (cost=0.0489 rows=3.91) (actual time=0.00103..0.00275 rows=4 loops=10000)
        -> Table scan on _sort  (cost=2.63 rows=0.05) (actual time=0.00278..0.00283 rows=1 loops=666)
            -> Materialize (invalidate on row from sq)  (cost=-1e+12 rows=0.05) (actual time=0.00267..0.00267 rows=1 loops=666)
                -> Limit: 1 row(s)  (cost=0.469 rows=0.05) (actual time=0.00248..0.0025 rows=1 loops=666)
                    -> Filter: (byline_store_numeric.field_name = 'views')  (cost=0.469 rows=0.05) (actual time=0.00241..0.00241 rows=1 loops=666)
                        -> Index lookup on byline_store_numeric using unique_numeric_field (document_version_id = sq.id), with index condition: ((byline_store_numeric.document_version_id = sq.id) and ((byline_store_numeric.locale = 'en') or (byline_store_numeric.locale = 'all')))  (cost=0.469 rows=1.86) (actual time=0.00224..0.00228 rows=2 loops=666)

```

#### filter + sort — page statement

```sql
SELECT d.*, (
      SELECT `byline_document_paths`.`path` FROM `byline_document_paths`
      WHERE `byline_document_paths`.`document_id` = d.document_id
        AND `byline_document_paths`.`locale` IN (?, COALESCE(d.source_locale, ?))
      ORDER BY FIELD(`byline_document_paths`.`locale`, ?, COALESCE(d.source_locale, ?))
      LIMIT 1
    ) AS path
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = ?
            AND (locale = ? OR locale = 'all')
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = ? AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = ?
        AND (locale = ? OR locale = 'all')
        AND value LIKE ?
    )
      ORDER BY _sort._sort_value DESC, d.created_at DESC, d.document_id DESC
      LIMIT ?
      OFFSET ?
```

Bindings: `["en","en","en","en","views","en","01a24250-1853-7369-bd3b-968e93c0ad20","title","en","%storage%",20,0]`

```
-> Limit: 20 row(s)  (actual time=50.7..50.7 rows=20 loops=1)
    -> Sort: _sort._sort_value DESC, d.created_at DESC, d.document_id DESC, limit input to 20 row(s) per chunk  (actual time=50.7..50.7 rows=20 loops=1)
        -> Stream results  (cost=164 rows=1.04) (actual time=7.87..50.6 rows=666 loops=1)
            -> Nested loop left join  (cost=164 rows=1.04) (actual time=7.86..49 rows=666 loops=1)
                -> Nested loop semijoin (FirstMatch)  (cost=137 rows=0.519) (actual time=7.85..47 rows=666 loops=1)
                    -> Nested loop inner join  (cost=123 rows=10.4) (actual time=7.79..15.4 rows=10000 loops=1)
                        -> Invalidate materialized tables (row from sq)  (cost=119 rows=10.4) (actual time=7.78..9.63 rows=10000 loops=1)
                            -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=119 rows=10.4) (actual time=7.78..9.28 rows=10000 loops=1)
                                -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=7.76..8.7 rows=10200 loops=1)
                                    -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=7.76..7.76 rows=10200 loops=1)
                                        -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.7..6.1 rows=10200 loops=1)
                                            -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.7..4.23 rows=10200 loops=1)
                                                -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00304..2.1 rows=10200 loops=1)
                                                    -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00275..1.68 rows=10200 loops=1)
                        -> Single-row index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=464e-6..481e-6 rows=1 loops=10000)
                    -> Filter: ((byline_store_text.field_name = 'title') and (byline_store_text.`value` like '%storage%'))  (cost=0.0489 rows=0.05) (actual time=0.00311..0.00311 rows=0.0666 loops=10000)
                        -> Index lookup on byline_store_text using unique_text_field (document_version_id = sq.id), with index condition: ((byline_store_text.locale = 'en') or (byline_store_text.locale = 'all'))  (cost=0.0489 rows=3.91) (actual time=0.00106..0.00281 rows=4 loops=10000)
                -> Table scan on _sort  (cost=2.63 rows=0.05) (actual time=0.0029..0.00296 rows=1 loops=666)
                    -> Materialize (invalidate on row from sq)  (cost=-1e+12 rows=0.05) (actual time=0.00278..0.00278 rows=1 loops=666)
                        -> Limit: 1 row(s)  (cost=0.469 rows=0.05) (actual time=0.00258..0.0026 rows=1 loops=666)
                            -> Filter: (byline_store_numeric.field_name = 'views')  (cost=0.469 rows=0.05) (actual time=0.00251..0.00251 rows=1 loops=666)
                                -> Index lookup on byline_store_numeric using unique_numeric_field (document_version_id = sq.id), with index condition: ((byline_store_numeric.document_version_id = sq.id) and ((byline_store_numeric.locale = 'en') or (byline_store_numeric.locale = 'all')))  (cost=0.469 rows=1.86) (actual time=0.00234..0.00239 rows=2 loops=666)

```

### filter + sort (SDK defaults)

Wall 80.90 ms · round trips 80.08 ms over 6 statements · driver, mapping and reconstruction 0.82 ms · total=666

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 37.42 |
| 2 | page | 39.77 |
| 3 | locales (ledger) | 0.44 |
| 4 | locales (advertised) | 0.28 |
| 5 | field values (store union) | 1.90 |
| 6 | meta rows | 0.27 |

#### filter + sort (SDK defaults) — count statement

```sql
SELECT CAST(COUNT(*) AS SIGNED) AS total
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = ?
            AND (locale = 'all' OR locale = COALESCE(d.source_locale, ?))
          ORDER BY CASE WHEN locale = 'all' THEN 0 ELSE 1 END
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = ? AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = ?
        AND (locale = 'all' OR locale = COALESCE(d.source_locale, ?))
        AND value LIKE ?
    )
```

Bindings: `["views","en","01a24250-1853-7369-bd3b-968e93c0ad20","title","en","%storage%"]`

```
-> Aggregate: count(0)  (cost=138 rows=1) (actual time=44.9..44.9 rows=1 loops=1)
    -> Nested loop inner join  (cost=137 rows=1.04) (actual time=8.35..44.9 rows=666 loops=1)
        -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=119 rows=10.4) (actual time=8.25..9.72 rows=10000 loops=1)
            -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=8.23..9.15 rows=10200 loops=1)
                -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=8.23..8.23 rows=10200 loops=1)
                    -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.91..6.46 rows=10200 loops=1)
                        -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.9..4.5 rows=10200 loops=1)
                            -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00404..2.14 rows=10200 loops=1)
                                -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00363..1.75 rows=10200 loops=1)
        -> Remove duplicate _sort rows using temporary table (weedout)  (cost=28.2 rows=0.1) (actual time=0.00343..0.00345 rows=0.0666 loops=10000)
            -> Nested loop left join  (cost=28.2 rows=0.1) (actual time=0.00334..0.00336 rows=0.0666 loops=10000)
                -> Nested loop inner join  (cost=1.11 rows=0.05) (actual time=0.00303..0.00305 rows=0.0666 loops=10000)
                    -> Filter: ((byline_store_text.field_name = 'title') and (byline_store_text.`value` like '%storage%'))  (cost=0.977 rows=0.05) (actual time=0.0029..0.00291 rows=0.0666 loops=10000)
                        -> Index lookup on byline_store_text using unique_text_field (document_version_id = sq.id)  (cost=0.977 rows=3.91) (actual time=0.001..0.00261 rows=4 loops=10000)
                    -> Invalidate materialized tables (row from byline_documents)  (cost=0.0221 rows=1) (actual time=873e-6..955e-6 rows=1 loops=666)
                        -> Filter: ((byline_store_text.locale = 'all') or (byline_store_text.locale = coalesce(byline_documents.source_locale,'en')))  (cost=0.0221 rows=1) (actual time=806e-6..855e-6 rows=1 loops=666)
                            -> Single-row index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.0221 rows=1) (actual time=703e-6..719e-6 rows=1 loops=666)
                -> Table scan on _sort  (cost=2.63 rows=1) (actual time=0.00349..0.00354 rows=1 loops=666)
                    -> Materialize (invalidate on row from byline_documents)  (cost=-1e+12 rows=1) (actual time=0.00337..0.00337 rows=1 loops=666)
                        -> Limit: 1 row(s)  (cost=0.469 rows=1) (actual time=0.0032..0.00322 rows=1 loops=666)
                            -> Sort: (case when (byline_store_numeric.locale = 'all') then 0 else 1 end), limit input to 1 row(s) per chunk  (cost=0.469 rows=1.86) (actual time=0.00313..0.00313 rows=1 loops=666)
                                -> Filter: (byline_store_numeric.field_name = 'views')  (cost=0.469 rows=1.86) (actual time=0.00269..0.00282 rows=1 loops=666)
                                    -> Index lookup on byline_store_numeric using unique_numeric_field (document_version_id = sq.id), with index condition: ((byline_store_numeric.document_version_id = sq.id) and ((byline_store_numeric.locale = 'all') or (byline_store_numeric.locale = coalesce(byline_documents.source_locale,'en'))))  (cost=0.469 rows=1.86) (actual time=0.0025..0.00264 rows=2 loops=666)

```

#### filter + sort (SDK defaults) — page statement

```sql
SELECT d.*, (
      SELECT `byline_document_paths`.`path` FROM `byline_document_paths`
      WHERE `byline_document_paths`.`document_id` = d.document_id
        AND `byline_document_paths`.`locale` IN (?, COALESCE(d.source_locale, ?))
      ORDER BY FIELD(`byline_document_paths`.`locale`, ?, COALESCE(d.source_locale, ?))
      LIMIT 1
    ) AS path
      FROM byline_current_documents d
      LEFT JOIN LATERAL (
          SELECT value_integer AS _sort_value
          FROM byline_store_numeric
          WHERE document_version_id = d.id
            AND field_name = ?
            AND (locale = 'all' OR locale = COALESCE(d.source_locale, ?))
          ORDER BY CASE WHEN locale = 'all' THEN 0 ELSE 1 END
          LIMIT 1
        ) _sort ON true
      WHERE d.collection_id = ? AND EXISTS (
      SELECT 1 FROM byline_store_text
      WHERE document_version_id = d.id
        AND field_name = ?
        AND (locale = 'all' OR locale = COALESCE(d.source_locale, ?))
        AND value LIKE ?
    )
      ORDER BY _sort._sort_value DESC, d.created_at DESC, d.document_id DESC
      LIMIT ?
      OFFSET ?
```

Bindings: `["en","en","en","en","views","en","01a24250-1853-7369-bd3b-968e93c0ad20","title","en","%storage%",20,0]`

```
-> Limit: 20 row(s)  (actual time=47.4..47.4 rows=20 loops=1)
    -> Sort: _sort._sort_value DESC, d.created_at DESC, d.document_id DESC, limit input to 20 row(s) per chunk  (actual time=47.4..47.4 rows=20 loops=1)
        -> Stream results  (cost=137 rows=1.04) (actual time=8.37..47.3 rows=666 loops=1)
            -> Nested loop inner join  (cost=137 rows=1.04) (actual time=8.36..45.7 rows=666 loops=1)
                -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-1853-7369-bd3b-968e93c0ad20'))  (cost=119 rows=10.4) (actual time=8.28..9.74 rows=10000 loops=1)
                    -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=8.25..9.18 rows=10200 loops=1)
                        -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=8.25..8.25 rows=10200 loops=1)
                            -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=4.12..6.56 rows=10200 loops=1)
                                -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=4.11..4.7 rows=10200 loops=1)
                                    -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00596..2.29 rows=10200 loops=1)
                                        -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00521..1.88 rows=10200 loops=1)
                -> Remove duplicate _sort rows using temporary table (weedout)  (cost=28.2 rows=0.1) (actual time=0.0035..0.00353 rows=0.0666 loops=10000)
                    -> Nested loop left join  (cost=28.2 rows=0.1) (actual time=0.0034..0.00343 rows=0.0666 loops=10000)
                        -> Nested loop inner join  (cost=1.11 rows=0.05) (actual time=0.00309..0.00311 rows=0.0666 loops=10000)
                            -> Filter: ((byline_store_text.field_name = 'title') and (byline_store_text.`value` like '%storage%'))  (cost=0.977 rows=0.05) (actual time=0.00296..0.00297 rows=0.0666 loops=10000)
                                -> Index lookup on byline_store_text using unique_text_field (document_version_id = sq.id)  (cost=0.977 rows=3.91) (actual time=0.00102..0.00267 rows=4 loops=10000)
                            -> Invalidate materialized tables (row from byline_documents)  (cost=0.0221 rows=1) (actual time=938e-6..0.00103 rows=1 loops=666)
                                -> Filter: ((byline_store_text.locale = 'all') or (byline_store_text.locale = coalesce(byline_documents.source_locale,'en')))  (cost=0.0221 rows=1) (actual time=873e-6..934e-6 rows=1 loops=666)
                                    -> Single-row index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.0221 rows=1) (actual time=756e-6..783e-6 rows=1 loops=666)
                        -> Table scan on _sort  (cost=2.63 rows=1) (actual time=0.00356..0.00361 rows=1 loops=666)
                            -> Materialize (invalidate on row from byline_documents)  (cost=-1e+12 rows=1) (actual time=0.00342..0.00342 rows=1 loops=666)
                                -> Limit: 1 row(s)  (cost=0.469 rows=1) (actual time=0.00324..0.00326 rows=1 loops=666)
                                    -> Sort: (case when (byline_store_numeric.locale = 'all') then 0 else 1 end), limit input to 1 row(s) per chunk  (cost=0.469 rows=1.86) (actual time=0.00317..0.00317 rows=1 loops=666)
                                        -> Filter: (byline_store_numeric.field_name = 'views')  (cost=0.469 rows=1.86) (actual time=0.00272..0.00285 rows=1 loops=666)
                                            -> Index lookup on byline_store_numeric using unique_numeric_field (document_version_id = sq.id), with index condition: ((byline_store_numeric.document_version_id = sq.id) and ((byline_store_numeric.locale = 'all') or (byline_store_numeric.locale = coalesce(byline_documents.source_locale,'en'))))  (cost=0.469 rows=1.86) (actual time=0.00254..0.00269 rows=2 loops=666)

```

### media page of 20 (small collection)

Wall 19.49 ms · round trips 17.58 ms over 6 statements · driver, mapping and reconstruction 1.92 ms · total=200

| # | Statement | Round trip (ms) |
|---:|---|---:|
| 1 | count | 7.43 |
| 2 | page | 7.43 |
| 3 | locales (ledger) | 0.58 |
| 4 | locales (advertised) | 0.31 |
| 5 | field values (store union) | 1.54 |
| 6 | meta rows | 0.28 |

#### media page of 20 (small collection) — count statement

```sql
SELECT CAST(COUNT(*) AS SIGNED) AS total
      FROM byline_current_documents d

      WHERE d.collection_id = ?
```

Bindings: `["01a24250-184b-712b-b73a-783904cce2c7"]`

```
-> Aggregate: count(0)  (cost=125 rows=1) (actual time=9.11..9.11 rows=1 loops=1)
    -> Nested loop inner join  (cost=123 rows=10.4) (actual time=7.92..9.1 rows=200 loops=1)
        -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-184b-712b-b73a-783904cce2c7'))  (cost=119 rows=10.4) (actual time=7.92..9 rows=200 loops=1)
            -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=7.91..8.69 rows=10200 loops=1)
                -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=7.91..7.91 rows=10200 loops=1)
                    -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.83..6.25 rows=10200 loops=1)
                        -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.83..4.36 rows=10200 loops=1)
                            -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00204..2.18 rows=10200 loops=1)
                                -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00183..1.77 rows=10200 loops=1)
        -> Single-row covering index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=422e-6..439e-6 rows=1 loops=200)

```

#### media page of 20 (small collection) — page statement

```sql
SELECT d.*, (
      SELECT `byline_document_paths`.`path` FROM `byline_document_paths`
      WHERE `byline_document_paths`.`document_id` = d.document_id
        AND `byline_document_paths`.`locale` IN (?, COALESCE(d.source_locale, ?))
      ORDER BY FIELD(`byline_document_paths`.`locale`, ?, COALESCE(d.source_locale, ?))
      LIMIT 1
    ) AS path
      FROM byline_current_documents d

      WHERE d.collection_id = ?
      ORDER BY d.created_at DESC
      LIMIT ?
      OFFSET ?
```

Bindings: `["en","en","en","en","01a24250-184b-712b-b73a-783904cce2c7",20,0]`

```
-> Limit: 20 row(s)  (cost=12212 rows=20) (actual time=8.71..8.72 rows=20 loops=1)
    -> Nested loop inner join  (cost=12212 rows=10376) (actual time=8.71..8.72 rows=20 loops=1)
        -> Sort: created_at DESC  (cost=11172..11172 rows=10376) (actual time=8.71..8.71 rows=20 loops=1)
            -> Filter: ((sq.rn = 1) and (sq.collection_id = '01a24250-184b-712b-b73a-783904cce2c7'))  (cost=2391..3121 rows=10376) (actual time=7.61..8.69 rows=200 loops=1)
                -> Table scan on sq  (cost=2391..2523 rows=10376) (actual time=7.61..8.38 rows=10200 loops=1)
                    -> Materialize CTE sq  (cost=2391..2391 rows=10376) (actual time=7.61..7.61 rows=10200 loops=1)
                        -> Window aggregate: row_number() OVER (PARTITION BY byline_document_versions.document_id ORDER BY byline_document_versions.id desc )   (cost=0 rows=10376) (actual time=3.61..5.99 rows=10200 loops=1)
                            -> Sort: byline_document_versions.document_id, byline_document_versions.id DESC  (cost=1086 rows=10376) (actual time=3.61..4.15 rows=10200 loops=1)
                                -> Filter: (byline_document_versions.is_deleted = false)  (cost=1086 rows=10376) (actual time=0.00188..2.09 rows=10200 loops=1)
                                    -> Table scan on byline_document_versions  (cost=1086 rows=10376) (actual time=0.00171..1.7 rows=10200 loops=1)
        -> Single-row index lookup on byline_documents using PRIMARY (id = sq.document_id)  (cost=0.26 rows=1) (actual time=525e-6..540e-6 rows=1 loops=20)
-> Select #2 (subquery in projection; dependent)
    -> Limit: 1 row(s)  (actual time=0.00151..0.00152 rows=1 loops=20)
        -> Sort: `field(byline_document_paths.locale,'en',coalesce(byline_documents.source_locale,'en'))`, limit input to 1 row(s) per chunk  (actual time=0.00145..0.00145 rows=1 loops=20)
            -> Stream results  (cost=0.27 rows=0.2) (actual time=996e-6..0.00118 rows=1 loops=20)
                -> Filter: ((byline_document_paths.document_id = sq.document_id) and (byline_document_paths.locale in ('en',coalesce(byline_documents.source_locale,'en'))))  (cost=0.27 rows=0.2) (actual time=875e-6..0.00102 rows=1 loops=20)
                    -> Index lookup on byline_document_paths using unique_document_paths_document_locale (document_id = sq.document_id)  (cost=0.27 rows=1) (actual time=713e-6..823e-6 rows=1 loops=20)

```
