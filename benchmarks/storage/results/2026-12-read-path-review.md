# December 2026 read-path code review

This review covers the storage read path that the [December sweep](./2026-12-05-storage-sweep-summary.md) and [read-path trace](./2026-12-05-read-path-trace.md) measured. It records maintainability findings and proposes restructuring, ordered by payoff and weighed at realistic scale (20,000 documents or fewer). It changes no code. Each proposal needs a decision before work starts ([spec](../../../specs/2026-12-05-storage-benchmark-refresh-spec.md) §6).

**Scope.** The review covers the read path at revision `e9ae6fc0` in three files:

- `packages/db-postgres/src/modules/storage/storage-queries.ts`, 3,189 lines (**PG** below);
- `packages/db-mysql/src/modules/storage/storage-queries.ts`, 3,270 lines (**MY** below);
- `packages/client/src/collection-handle.ts`, 1,936 lines (**SDK** below).

Within those files it looks at `getDocumentById`, `getDocumentsByDocumentIds`, `findDocuments`, the filter, sort and locale-policy builders, `reconstructDocuments`, and the SDK wiring above them. Line numbers refer to that revision.

## Summary

The read path is correct and readable in the small, but three structural facts make it expensive to change and slower than it needs to be.

1. **Every read rule exists twice.**
   - **The extent.** Across the 57 methods the two adapters share, 91% of PostgreSQL's method lines are identical in the MySQL file.
   - **What actually differs** is a short list of dialect details: `ILIKE` against `LIKE`, `NULLS LAST`, array membership, ordering by locale-chain position, count casts, and driver result shapes.
   - **The consequence.** The locale-visibility and localized-toggle releases each had to make the same query change in both files. Every future rule change will too.
2. **The single-document reconstruction sequence exists six times.** `getDocumentById`, `getDocumentByPath` and `getDocumentByVersion` each repeat it in each adapter, beside a batched `reconstructDocuments` that already does the same work.
3. **A list call makes a second full pass for its total, and windows over the whole installation.** The two largest costs measured at realistic scale are list-call costs (trace findings 2–4).

**Recommended order.** Each item is a separate decision and independently releasable.

1. **Close the test gaps T1–T3, then make the two small behaviour-preserving fixes.** Drop the sort join from the count (P1) and stop `findOne` from counting (P2). Each is a few lines per adapter.
2. **Decide P5 on its own merits.** Partitioning the current-version views by collection is adapter-owned view SQL with a core storage migration step in each adapter. Its benefit is largest for small collections in installations with many versions elsewhere. That is not the case the sweep timed, but the trace showed it directly. P5 does not depend on any shared code.
3. **Then return the page and its total in one pass (P4).** This is the larger list-query change, with an empty-page fallback.
4. **For maintenance, extract the pure reconstruction code (P3 stages 1–2).** This is staged, behaviour-preserving and independent of items 1–3.
5. **Decide separately whether to share query-building SQL across adapters (P3 stage 3).** It is the largest change, and none of the performance fixes above requires it.

## Findings

### R1. A list call computes its result set twice

- **Where.** `findDocuments` runs a `count(*)` with the full `WHERE` (and the sort join), then the page query with the same `WHERE`.
  - PG: count at `storage-queries.ts:2632`, page at `:2652`.
  - MY: count at `:2710`, page at `:2733`.
- **Evidence.** In the six traced article list calls at 10k, all of which had matches, the count took 34–50% of the wall time. For filter plus sort that was 22.3 of 50.7 ms on PostgreSQL and 41.9 of 93.9 ms on MySQL (trace, statement breakdown). A call with no matches already returns after the count, without a page query.
- **Realistic scale.** Every list call with matches pays for the count as well as the page. The traced share is 34–50% at 10k. Other sizes and shapes were not traced.
- **Kind.** It touches a query rule: the total and pagination semantics.

### R2. The count carries the sort's lateral join

- **Where.** The `sortJoin` fragment is interpolated into `countQuery` (PG `:2632–2637`, MY `:2710–2715`). A `LEFT JOIN LATERAL … LIMIT 1` can neither add nor remove rows, so the count result cannot depend on it.
- **Evidence.** For a sorted list at 10k it adds about 10 ms on PostgreSQL and about 22 ms on MySQL (trace E2).
- **Kind.** Behaviour-preserving.

### R3. `findOne` pays for a count it discards

- **Where.** SDK `:324–340`. `findOne` calls `find` with `pageSize: 1` and returns `docs[0]`, so every `findOne` runs R1's count, and the count is thrown away.
- **Realistic scale.** The cost is unmeasured, because no `findOne` shape was timed. Whenever the `where` clause matches, the call runs a count over the full match set before fetching a one-row page, so it does more work than the result needs. Public lookups by field are a common use of `findOne`.
- **Kind.** Behaviour-preserving. It needs an adapter option to skip the total, which is an `IDbAdapter` signature change.

### R4. The current-version views window over every version in the installation

- **Where.**
  - PG schema `src/database/schema/index.ts:397` and `:456`; MY schema `:431` and `:490`.
  - Both views compute `row_number() OVER (PARTITION BY document_id ORDER BY id DESC)` before any collection filter.
  - Historical versions stay `is_deleted = false`. Only a document soft-delete sets it (PG `storage-commands.ts:1123`).
- **Evidence.**
  - Both engines' plans apply `collection_id` above the window (trace finding 3).
  - Listing a 200-document collection cost about half of listing the 10,000-document one on PostgreSQL, and about 80% on MySQL.
  - Partitioning by `(collection_id, document_id)` lets both engines push the filter down to the existing `idx_documents_current_view`. The media count fell from 2.8 to 0.23 ms on PostgreSQL and from 9.0 to 0.20 ms on MySQL (trace E1).
- **Realistic scale.**
  - **Per-list overhead.** The overhead per list statement grows with every save in every collection. A 2,000-document site averaging 10 saves per document already windows 20,000 rows per statement, and pays that twice per list call (R1).
  - **Who pays most.** The cost falls hardest on small collections in large installations, which is the common case for admin navigation.
  - **Not shown by the sweep.** The sweep's one-version fixture understates this.
- **Kind.**
  - **Behaviour-preserving in result.** `document_id` determines `collection_id`, so the partition change cannot change which version is current.
  - **Needs a migration.** It is a view redefinition in each adapter's core storage migrations.

### R5. Independent reads run one after another

- **Where.**
  - `getDocumentById` issues five sequential awaits: the view row, field values, meta rows, the version-locale ledger and advertised locales (PG `:1168–1201`, MY `:1164–1195`).
  - `findDocuments` issues four after the page: ledger, advertised locales, field values and meta (PG `:2683–2687` and `reconstructDocuments` `:2256–2282`; MY `:2776–2780`, `:2326–2350`).
  - The last three or four of each depend only on the version ids from the first.
- **Realistic scale.**
  - **On a local loopback.** These statements total 2–3 ms, so the effect is small (trace: "locales", "field values" and "meta" columns).
  - **On a hosted database.** With a 1–2 ms network round trip, three or four extra sequential trips add 3–8 ms to every single-document read and every list call. That makes it the largest remaining cost of a single-document read there. This is an estimate: no remote database was measured.
- **Kind.**
  - **Behaviour-preserving.** It is a `Promise.all` of independent reads.
  - **Caveat.** When `this.db` is an ambient transaction (`ambientQueries()`, PG `:231`), the queries share one connection and are serialised by the driver. That is correct, but it gives no gain.

### R6. The two adapters are near-copies

- **Where.** Across the 57 methods the two adapters share, comparing whitespace-trimmed lines per method, 91% of PostgreSQL's lines are identical in MySQL.
- **Identical or effectively identical:**
  - `reconstructFromUnifiedRows`, 115 lines;
  - `convertUnionRowToFlattenedStores`, 107;
  - `getDocumentsByDocumentIds`, 87;
  - `getPublishedVersion`;
  - `getDocumentSystemFieldsForUpdate`.
- **Mostly shared:** `reconstructDocuments` (95%), `getDocumentById` (96%), `buildRelationExists` (100% of PostgreSQL's lines) and `findDocuments` (87%).
- **The `findDocuments` diff, in full:**
  - `ILIKE` against `LIKE`;
  - `NULLS LAST` against `(x IS NULL) ASC` emulation;
  - `count(*)::int` against `CAST(COUNT(*) AS SIGNED)`;
  - `{ rows }` against `[rows]` driver results;
  - `new Date()` against `toDate()` and `Boolean()` row coercion.
- **Other dialect differences** sit in small helpers:
  - `= ANY(ARRAY[…])` against `IN (…)`;
  - `array_position` against `FIELD`;
  - the union builder's result shape (`getAllFieldValuesForMultipleVersions`, 70% identical).
- **Realistic scale.** None for performance. For maintenance, every read-rule change is made and reviewed twice, and the two copies can drift. The `LIKE` accent and case behaviour is already a documented difference (`packages/db-mysql/README.md:160`). Any undocumented drift would show up only through the shared conformance suite.
- **Kind.** Maintainability.

### R7. Single-document reconstruction is written three times per adapter

- **Where.**
  - `getDocumentById` (PG `:1168–1232`), `getDocumentByPath` (PG `:1329–…`) and `getDocumentByVersion` (PG `:1455–…`), with the same three in MY at `:1164`, `:1320` and `:1443`.
  - Each fetches one row, then field values, meta rows and both locale sets, calls `reconstructFromUnifiedRows`, and assembles the same result object.
  - `reconstructDocuments` (PG `:2203`, MY `:2273`) already does exactly this for a batch.
- **Kind.** Maintainability. Behaviour-preserving if the single-document paths delegate to `reconstructDocuments([row])`, keeping their `lenient` and `restoreWarnings` handling, which the batch path does not yet carry.

### R8. The SDK repeats its read pipeline per entry point, with one inconsistency

- **Where.**
  - `find` (`:146`), `findForEdit` (`:231`), `findById` (`:585`), `readOneForEdit` (`:674`), `findByPath` (`:754`), `history` (`:1049`), `findByVersion` (`:1154`) and the tree reads (`:1253`, `:1331`, `:1453`) each spell out the same sequence:
    1. resolve the read mode, read context and locale visibility;
    2. `resolveAndAssertRead`;
    3. `resolveBeforeReadFilters`;
    4. `resolveCollectionId`;
    5. call the adapter;
    6. `populateIfRequested`;
    7. `finishReadDocuments`;
    8. shape the result.
  - **The inconsistency.** `find` passes `select` to the adapter (`:190`), which loads only the store tables it needs. `findById`, `findByPath` and `findByVersion` reconstruct the whole document and then trim it with `trimFields` (`:624`, `:790`, `:1177`).
- **Realistic scale.** Any speed effect is unmeasured at the SDK. At the adapter, the sweep's full and title-only single-document reads differ by about 0.7 ms. Its main cost is maintenance. The security-order invariant ("rich-text targets are authorized before user hooks see the document", `:1822`) has to hold in every copy.
- **Kind.** Maintainability. Passing `select` down is behaviour-preserving if the adapter's single-document reads accept `fields`, as `getDocumentsByDocumentIds` already does.

### R9. PostgreSQL still joins `byline_documents` before `LIMIT` (#40)

- **Where.** The view's inner join to `byline_documents` (PG schema `:397–452`) is evaluated for every windowed row before the top-N sort. MySQL's plan already defers it (trace finding 5).
- **Evidence.** About 4 ms of a 9.4 ms PostgreSQL page statement at 10k.
- **Realistic scale.** Secondary. R1, R2 and R4 are larger, and R4's partitioning reduces this join's input to the listed collection anyway.
- **Kind.** Behaviour-preserving if done as a deferred lateral join in `findDocuments`.

## Proposals, ordered by payoff

| # | Proposal | Fixes | Kind | Effort | Payoff at realistic scale |
|---|---|---|---|---|---|
| P1 | Drop the sort join from the count query | R2 | Behaviour-preserving | Small: two adapters, a few lines each | Measured on one unfiltered, field-sorted count at 10k: about 10 ms (PostgreSQL) and 22 ms (MySQL) (E2). Other sorted shapes were not measured |
| P2 | Skip the total for `findOne` (adapter option, e.g. `withTotal: false`) | R3 | Behaviour-preserving | Small: `IDbAdapter` option, two adapters, SDK | Unmeasured. Removes the count statement from every `findOne` |
| P3 | Extract a shared read core with a narrow dialect interface | R6, R7 | Behaviour-preserving | Large, staged (below) | No speed change. Every later query change is made once |
| P4 | Return page and total in one statement (`COUNT(*) OVER ()`), with a count fallback for an empty page beyond page 1 | R1 | Touches a query rule (total, pagination) | Medium | Removes most of the second pass. E3 indicates the combined statement costs about as much as the page alone, but this is not measured end to end |
| P5 | Partition both current-version views by `(collection_id, document_id)` | R4 | Behaviour-preserving in result; schema migration | Medium: view redefinition plus a migration step per adapter | List cost follows the listed collection, not the installation. The gain grows with collections and version history |
| P6 | Run independent reads concurrently | R5 | Behaviour-preserving | Small | Several ms per read on hosted databases, estimated. Negligible on loopback |
| P7 | One SDK read pipeline, with `select` passed down on single-document reads | R8 | Behaviour-preserving | Medium | Mainly maintainability. Speed payoff unmeasured: the sweep's full and title-only adapter reads differ by about 0.7 ms, but no SDK read was timed |
| P8 | Defer the `byline_documents` join past `LIMIT` on PostgreSQL | R9 | Behaviour-preserving | Small, after P3 and P5 | About 4 ms of the PostgreSQL page statement at 10k, less after P5. Re-measure after P5 before doing it |

**Not recommended from this evidence:**

- **A `pg_trgm` index.** Leading-wildcard filters cost real time, but this run did not test a trigram index and has no realistic-scale case that requires one. It stays an option in #40.
- **A materialized current-documents table.** P4 and P5 address the measured costs without a new write path.

### P3 in stages

P3 is a maintenance change, and none of the performance proposals depends on it. Each stage below is independently releasable and behaviour-preserving. Stages 1–2 are recommended. Stage 3 needs its own decision.

1. **Move the dialect-free functions into one shared module.**
   - **What moves.** `reconstructFromUnifiedRows`, `convertUnionRowToFlattenedStores`, `buildLocaleChain` and the result-object assembly.
   - **Where it lives.** These use only core restore logic and the default content locale. A server-only module would serve, either beside `packages/core/src/storage/` or as a new internal package that both adapters depend on. `@byline/core` does not depend on Drizzle today, so any shared code that builds Drizzle `sql` fragments belongs in an adapter-side package, not in core.
2. **Make the single-document reads delegate to `reconstructDocuments`.** `getDocumentById`, `getDocumentByPath` and `getDocumentByVersion` become one-row calls, with the `lenient` and `restoreWarnings` handling moved into the batch path. This removes four of the six copies in R7.
3. **Build the list and filter SQL once, behind a dialect object.**
   - **What becomes shared.** `findDocuments`, `buildFilterExists`, `buildFieldExists`, `buildRelationExists`, the locale-policy builders and the union builder.
   - **What the dialect supplies.** Case-insensitive match (`ILIKE`/`LIKE`), nulls-last ordering, a list-membership expression, ordering by locale-chain position, a count cast, and row extraction from driver results.
   - **What stays per adapter.** Each adapter keeps its views, migrations, commands and anything engine-specific.

Stages 1–2 reduce the reconstruction code each read rule must be written in. They do not make P5 a single implementation, because the views are adapter-owned SQL with a migration step per adapter. Only stage 3 would let a future list-query change like P4 be written once.

## Tests each proposal relies on, and the gaps

**Existing tests.**

- **Shared adapter conformance.** `packages/db-conformance` runs against both adapters in integration mode. It includes:
  - `find-documents-sort`, which covers empties at the bottom, tie reversal and repeat stability;
  - `locale-query-semantics`, `locale-fallback`, `locale-visibility` and `localized-toggle`;
  - `versioning`, `document-tree` and `unavailable-blocks`.
- **The bench harness.** Its sanity checks, covering filter-match counts, sort and page order, batch size and populate resolution, catch a broken list query on both engines.
- **The re-run sweep.** It measures any change against these baselines.

**Gaps to close first.**

- **T1. Totals.** No conformance suite asserts `findDocuments(...).total`. Add cases for a plain list, a filtered list, a sorted list and a filtered-and-sorted list, each checking that `total` equals the full match count. P1 and P4 rely on this.
- **T2. Past the end.** Add a page beyond the last page. It should return no documents and the correct total. P4's fallback relies on this.
- **T3. Several collections and versions.** No suite lists a collection while other collections and multi-version documents exist alongside it. Add one, with documents that have several versions, a soft-deleted document and a newer draft over a published version. Check that each list returns exactly the current, or current published, version of its own collection's documents. P5 relies on this. It also pins the published-mode rule that "a newer draft must not leak".
- **T4. Single-document projections.** Add a single-document read with `select` and with `lenient`, both before and after delegation. P3 stage 2 and P7 rely on this.

**Migration checks for P5.** The view change needs a numbered core migration step in each adapter (see the [release procedure](../../../RELEASE-INSTRUCTIONS.md#iii-verify-core-storage-migration-assets)), the `storage status` and `migrate` checks, and the floor-engine CI jobs (PostgreSQL 15, MySQL 8.0.16).

## Outcome (5 December 2026)

Tony and the reviewer agreed a plan from these proposals. The following landed on `perf/list-read-path`:

- **Test gaps T1–T3** were closed by `find-documents-list`, a shared conformance suite run on both engines. It also compares list reads and status counts with the current-version views.
- **P1.** The sort join was removed from the count query. A sort-only list at 10k: count statement 13.2 → 5.6 ms on PostgreSQL, 28.5 → 12.0 ms on MySQL.
- **P2.** `findOne` passes a `skipTotal` hint and skips the count. For the adapter call `findOne` makes (an exact-match lookup at 10k): median 15.3 → 9.5 ms on PostgreSQL, 21.9 → 11.7 ms on MySQL.
- **P5 as option A.** `findDocuments` and `getDocumentCountsByStatus` read a collection-scoped derived table, and the views are unchanged. Rows entering the window for a 200-document collection fell from 10,200 to 200 on both engines. That list's traced wall time went from 8.0 to 3.0 ms on PostgreSQL and from 20.8 to 3.1 ms on MySQL.
  - **Accepted MySQL trade-off.** On MySQL, a collection holding about 98% of all versions got slower: page 25.1 → 31.5 ms, filter plus sort 90.3 → 97.9 ms. Tony accepted this.
  - **Option B.** Redefining the views is tracked in [#114](https://github.com/Byline-CMS/bylinecms.dev/issues/114).

**P4 is not prototyped.** These are traced figures for the dominant collection after P1 and P5, one call each:

| | Wall | Count statement | Share |
|---|---:|---:|---:|
| PostgreSQL 5k, page of 20 | 8.5 ms | 2.8 ms | 33% |
| PostgreSQL 5k, filter + sort | 25.7 ms | 9.4 ms | 37% |
| MySQL 5k, page of 20 | 16.9 ms | 7.4 ms | 44% |
| MySQL 5k, filter + sort | 48.5 ms | 20.6 ms | 42% |
| PostgreSQL 10k, filter + sort | 47.0 ms | 18.9 ms | 40% |
| MySQL 10k, filter + sort | 99.1 ms | 43.9 ms | 44% |

- **Why not.** In these traces the count statement took 33–48% of a dominant-collection list call: 2.8–20.6 ms at 5k and 5.1–43.9 ms at 10k. How much of that a combined statement would save has not been measured. Deferring P4 is a product judgment: at realistic sizes, admin list pages already take about 9–99 ms, and a possible saving does not yet justify a second list-query shape and an empty-page fallback.
- **What it costs elsewhere.** For small collections the count is now about 0.3–0.5 ms.
- **When to revisit.** If a real large-collection deployment reports slow admin lists. That is #40's existing trigger.

**Since then:** P3 stages 1–2 landed, giving shared `reconstructStoredFields` in core and single-document reads through one-row `reconstructDocuments`, pinned by the `single-read-parity` snapshot suite.

**P8 re-measured after P5.** This is PostgreSQL 18.4, 10,000 articles plus 200 media, a steady-state seed, and one `EXPLAIN (ANALYZE, BUFFERS)` of the `findDocuments` page-of-20 statement (`bench:trace --plans`). Node times are inclusive.

| Plan node | Rows × loops | Inclusive actual time |
|---|---|---|
| Seq Scan on `byline_document_versions` (collection-filtered window input) | 10,000 × 1 | 0.61 ms |
| WindowAgg, then Subquery Scan `rn = 1` | 10,000 × 1 | 4.03 ms |
| Index Scan on `byline_documents_pkey` (pre-`LIMIT` join) | 1 × 10,000 | inside the Nested Loop below |
| Nested Loop (window rows joined to `byline_documents`) | 10,000 × 1 | 8.29 ms |
| Sort (top-N, `created_at DESC`) then Limit 20 | 20 × 1 | 9.51 ms |
| Execution time | | 9.56 ms |

- **Planner estimate.** The planner estimated 49 rows for the windowed subquery against 10,000 actual. That misestimate may have favoured the nested loop, but one plan does not establish the cause.
- **What the join accounts for.** In this one plan, the 4.26 ms between the Subquery Scan (4.03 ms) and the Nested Loop (8.29 ms) is the pre-`LIMIT` `byline_documents` lookups plus loop overhead. How much a deferred join would save in wall time has not been measured.
- **Disposition: P8 stays deferred.** At realistic scale the page statement now runs in about 10 ms on PostgreSQL for a 10,000-document collection. Revisit P8 under #40's existing trigger: a real large-collection deployment reporting slow admin list pagination. On MySQL the join is already deferred past `LIMIT`, so P8 does not apply there.

**P4 experiment: kept on PostgreSQL only.** `findDocuments` returned the total as `COUNT(*) OVER ()` on the page query, with a separate count only for an empty page beyond page 1. I ran a same-session comparison at 10,000 articles plus 200 media, on a steady-state seed, through the real `findDocuments` call, with 10 warmups and 50 samples.

**PostgreSQL** (median, ms):

| Shape | Before | After |
|---|---:|---:|
| Page of 20 | 17.23 | 13.89 |
| Filter + sort | 45.96 | 26.95 |
| Sort only | 25.27 | 21.85 |
| Page 50 | 17.79 | 14.06 |
| 200-document collection | 3.08 | 2.85 |

**MySQL** (median, ms):

| Shape | Before | After |
|---|---:|---:|
| Page of 20 | 31.91 | **39.99** |
| Filter + sort | 96.61 | 55.06 |
| Sort only | 73.30 | 62.75 |
| Page 50 | 31.42 | **39.17** |
| 200-document collection | 3.38 | **4.80** |

- **Why MySQL slowed.** The MySQL plan showed a buffered window aggregate evaluating the dependent path subquery and the `byline_documents` lookup for all 10,000 matches before `LIMIT`. Both had run only for the 20 page rows before.
- **Outcome.** PostgreSQL improved on every shape, so P4 is kept there. MySQL regressed on its common plain-page shape, so it is reverted there. Its re-measurement afterwards matched the original figures within run-to-run noise.
- **Predicate cleanup.** It did not simplify the resulting SQL, so it was not done.

**P8 experiment: not pursued, because the document-level order is not deterministic.** The deferred join could apply only to plain pages: no filters, search, path filter, field sort or `'omit'` gate, ordered by a version column. Joining `byline_documents` after `LIMIT` is row-equivalent, because `byline_document_versions.document_id` has a foreign key to `byline_documents(id)`.

But the acceptance condition was identical page ids and order, including ties, and the plain-page order cannot meet it:

- **No tiebreaker.** The document-level order (`buildDocumentOrderClause`) is `created_at DESC` alone.
- **Ties exist.** On the 10,000-article fixture, 316 `created_at` values are shared, covering 647 rows, with up to 4 rows per value.
- **Tie order follows the plan.** The order within each tie depends on the plan, and a deferred join changes the plan.

The field-sort path already breaks ties on `created_at` and then `document_id`, so that "pagination depends on" a deterministic order (the comment above its order clause).

**New finding: document-ordered list pages have no deterministic tiebreaker.** Rows sharing a `created_at` can change order between plans, or between pages of one listing, so pagination may repeat or skip rows at a tie on a page boundary. This was observed only as the fixture's shared timestamps. No repeat or skip was reproduced. The proposed fix is to add `document_id` in the same direction, as the field-sort path does. That makes tie order defined, which is a behaviour change for ties only, and it would let a deferred join be verified against an identical order. It is recorded as a separate decision, not taken here.

**P7 remainder (`select` passdown on single reads): not pursued, because a projected read cannot match today's results.**

What `findById` and `findByPath` do now:

1. The adapter reconstructs the whole document.
2. `trimFields` removes the unselected keys from `fields` only (`packages/client/src/collection-handle.ts`, `trimFields`).
3. `shapeDocument` still reports `_restoreWarnings` and `_unavailableBlocks` for omitted fields (`packages/client/src/response.ts:39–43`).
4. A strict read still throws on a restore error in an omitted field.

A projected read never loads the omitted fields' rows, so in each of those cases it would return different results or different errors. Whether a document is such a case is only known after the full restore. That means the rule of keeping the full path wherever an equivalent projection needs it leaves no read that can safely project. The only figure available is the sweep's 0.7 ms difference between two adapter read shapes, a full and a title-only reconstruction. It is not an estimate of the SDK saving, and it does not justify changing those results.

**Related difference, recorded only.** `find` with `select` already projects at the adapter (`fields: select`). It selects store tables, not fields, so omitted fields that share a loaded store table still take part in restoration, and list reads are strict. A list read's diagnostics can therefore differ from a single read's for the same document. Aligning the two is a separate behaviour decision.

**Still deferred:** P3 stage 3 (shared query-building SQL), P6 (concurrent independent reads), P8 (pending the tiebreaker decision), P4 on MySQL (it would need the page restructured so the window runs before the path projection and document join), and option B (#114).
