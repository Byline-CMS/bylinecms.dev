---
title: "Storage benchmark refresh and read-path review — specification"
path: "storage-benchmark-refresh-spec"
summary: "Refresh the storage read benchmark on PostgreSQL and MySQL at realistic collection sizes, trace the list read path for #40 and #53, and review the read-path query code for maintainability."
---

# Storage benchmark refresh and read-path review — specification

Companions:

- [Implementation plan](./2026-12-05-storage-benchmark-refresh-plan.md) — the tasks and the checkpoints at which each is reviewed.
- [Benchmark task list](../benchmarks/storage/README.md#next-benchmark-and-read-path-review), [July summary](../benchmarks/storage/results/2026-07-21-storage-cold-summary.md) and [July 100k plans](../benchmarks/storage/results/2026-07-21-storage-cold-100k.md).
- Issues [#40](https://github.com/Byline-CMS/bylinecms.dev/issues/40) (PostgreSQL list join before `LIMIT`) and [#53](https://github.com/Byline-CMS/bylinecms.dev/issues/53) (MySQL current-version view materialisation).

**Current status — 2026-12-24:** Completed. The benchmark refresh run closed on 5 December 2026. Deferred work is tracked in [#114](https://github.com/Byline-CMS/bylinecms.dev/issues/114), [#115](https://github.com/Byline-CMS/bylinecms.dev/issues/115) and [#116](https://github.com/Byline-CMS/bylinecms.dev/issues/116); [#40](https://github.com/Byline-CMS/bylinecms.dev/issues/40) remains open and #53 is closed.

Revision 3.

- Revision 1 was the reviewer's untracked draft.
- Revision 2 applied Tony's scope rule, fixed the scale points and the benchmark database, and recorded what the code shows about the list call.
- Revision 3 makes three changes. It narrows the diagnostic pass (§4.3), drops the universal pass/fail threshold (§5), and makes the save command PostgreSQL-only (§3). It also adds the read-path code review (§6).

## 1. Purpose and scope rule

The benchmark answers two practical questions:

- **Fitness:** how each storage read performs, operation by operation, at the collection sizes people actually run.
- **Code changes:** which read-path changes, if any, the measurements and the code review (§6) justify.

It is not a methodology exercise. Very few installations hold more than a few thousand publications, and 10,000 to 20,000 is the realistic ceiling. The 100,000 point is kept as a theoretical stress point.

- Findings and proposed changes are weighed by their effect at 20,000 documents or fewer.
- A cost that appears only at 100,000 is recorded. It does not justify a code change by itself.
- Every measurement must map to a decision in §5 or a finding in §6. A measurement that informs no decision is dropped.

## 2. What the list call actually does

Both adapters run more than one statement for a single `findDocuments` call. In PostgreSQL (`packages/db-postgres/src/modules/storage/storage-queries.ts`, `findDocuments`), the steps are:

1. **Count.** `SELECT count(*)` over the current-documents view with the same filters. It also carries the sort's `LEFT JOIN LATERAL`, which a count does not need.
2. **Page.** The page query adds `ORDER BY`, `LIMIT` and `OFFSET`, plus a projection of each document's path.
3. **Locales.** Two batched lookups load the page's version locale availability and its advertised locales.
4. **Reconstruction.** `reconstructDocuments` reads the store tables for the page's versions and rebuilds each document.

The MySQL adapter follows the same sequence. The July harness timed the whole adapter call but explained three hand-written statements. Those statements omit the count, the locale lookups and reconstruction, and the list statement selects `d.*` without the path projection. July's plans therefore explain part of the measured time, not all of it. This revision measures the call as before and captures the statements the adapter actually issues (§4.3).

## 3. Harness and database target

- **Engine.** Every harness command takes `--engine postgres|mysql` and uses that engine's adapter and driver. No default engine is assumed.
- **Connection.** Each engine reads its own variable: `BYLINE_BENCH_POSTGRES_URL` or `BYLINE_BENCH_MYSQL_URL`. They come from an optional, gitignored `benchmarks/storage/.env`. The package scripts no longer load `packages/db-postgres/.env`.
- **Target guard.** Before any seed, install or teardown, the harness asks the server for the connected database name (`current_database()` on PostgreSQL, `DATABASE()` on MySQL). It refuses to continue unless the name is exactly `byline_bench_dev`. Checking the server's answer, not the URL text, catches proxies and mistyped variables. The read benchmark runs the same check, so it cannot report on the wrong database.
- **Install.** `byline_bench_dev` is created once on each local server, using the server's own administration tools. The harness `setup` command then installs it with the adapter's journaled `installCoreStorage`, so no adoption step applies. The harness never creates or drops databases. The installers accept the name because it ends in `_dev`.
- **Fixture.** July's fixture and generators are unchanged: `bench-articles` with nine fields across five store tables, about one `bench-media` document per 50 articles, one version per document, and the `en` locale only. Seeding remains deterministic.

The save benchmark (`run-save-bench.ts`) is out of scope. November measured it on PostgreSQL, and it answers a different question. It accepts PostgreSQL only. A MySQL selection is rejected before any setup, connection or write. It also gets the same target guard, so it cannot write to the development database.

## 4. Measurements

### 4.1 Scale points

| Points | Framing |
|---|---|
| 1k, 5k, 10k, 20k | Realistic. Leads every table and the summary. |
| 100k | Theoretical stress point, labelled as such. |

July's 50k point is dropped. It sits between the realistic ceiling and the stress point and informs no decision. Comparison with July is indicative only. July ran on an M1 Pro with PostgreSQL 17. This sweep runs on an M5 Max with PostgreSQL 18 and MySQL 9.7.1. The new results set their own baseline.

### 4.2 Timed read shapes

Use July's six shapes unchanged, each called through the adapter exactly as July did:

1. `getDocumentById`, full reconstruction.
2. Title-only read of one document.
3. `findDocuments`, page 1 of 20.
4. `findDocuments` with a title `$contains` filter and a numeric sort.
5. `getDocumentsByDocumentIds`, batch of 50.
6. `populateDocuments`, depth 2, 20 source documents.

Each shape gets 10 warmups and 50 timed samples, reported as median and p95. Engines run serially, never at the same time. These are uncached application reads against warmed database caches. Each result file records:

- the Byline revision;
- the host CPU and memory;
- the engine version and any non-default settings;
- the actual article and media counts.

No further statistics are collected.

### 4.3 Diagnostic pass

This pass is separate, so its instrumentation never touches the timed samples. It runs on both engines at one representative realistic scale, 10k. For list shapes 3 and 4 it:

- records the SQL and bindings the adapter issues, using a driver-level hook;
- captures plans for the actual count and page statements, under `EXPLAIN (ANALYZE, BUFFERS)` on PostgreSQL or `EXPLAIN ANALYZE` on MySQL;
- records the round-trip time of each statement for one call.

The driver hook measures database round trips only. The rest of the call's wall time includes driver overhead, row mapping and reconstruction, and is reported under that label. It is not called reconstruction time.

The pass expands only when a finding needs explaining. It can add another scale (20k, or 100k for a stress-point outlier), the locale and store reads, or a direct timer around `reconstructDocuments`. It records why each expansion was needed. The read-path code review (§6) traces SDK wiring in code; it does not time it.

### 4.4 Not measured

The following are outside this benchmark. Each is left out deliberately:

- concurrency and HTTP throughput, which the top-level `benchmarks/*.txt` files cover;
- writes, apart from the guarded save script;
- multiple locales and multi-version histories;
- published-mode (`readMode: 'published'`) reads. The fixture seeds drafts only. Public list reads use the published view, so a published-mode list shape is a candidate follow-up if §5 points at the view.

## 5. Decisions after the sweep

- **Realistic-scale results.** Describe each operation's results on both engines across 1k to 20k, per operation and without a universal pass/fail threshold. July's observations are context, for example its roughly 32 ms admin page list at 10k. They are not a threshold.
- **#40, PostgreSQL list.** Use §4.3 to find which statement dominates the list call at realistic scale. A deferred `byline_documents` join is worth prototyping only if the page statement dominates there. The count statement's unnecessary sort join is a separate, cheaper candidate. A `pg_trgm` index for the substring filter is not evaluated in this run. It remains an option in #40. The sweep does not change the deployment trigger recorded in #40.
- **#53, MySQL.** Use the §4.3 plans to compare the rows entering the current-version window, the materialisation, and the join loops with PostgreSQL. Answer whether MySQL needs its own mitigation or the same one, and whether it needs any at realistic scale.
- **Any candidate change** must preserve published-version selection, authorization and `beforeRead` row scoping, locale visibility and source-locale fallback, sorting, and stable pagination. It is tested against the same workload and the shared storage conformance suite on both engines. Changing adapter code requires Tony's decision and a new checkpoint.

## 6. Read-path code review

Tony added this review on 5 December 2026. It runs after the sweep and the diagnostic pass, so the measurements can rank its findings.

**Scope.** It covers the read path in `packages/db-postgres/src/modules/storage/storage-queries.ts`, `packages/db-mysql/src/modules/storage/storage-queries.ts` and `packages/client/src/collection-handle.ts`:

- `getDocumentById`, `getDocumentsByDocumentIds` and `findDocuments`;
- the filter, sort and locale-policy builders;
- `reconstructDocuments`;
- the wiring from the SDK's collection handle to the adapter, including access, `beforeRead` scoping, `where` and `sort` resolution, and population. This wiring is traced in code, not timed.

**Output.** It produces three things:

- **Findings with file and line references.** It looks for:
  - logic duplicated between the two adapters that could be shared;
  - functions that do several unrelated jobs;
  - query rules that are hard to trace from an SDK call to the SQL it produces.
- **Restructuring proposals, ordered by payoff.** Each proposal is marked as behaviour-preserving or as touching a query rule (§5's preserved properties). Each is weighed by its effect at realistic scale, where it has one.
- **For each proposal,** the existing conformance and integration tests it would rely on, and any gap in them.

**Not included.** The review changes no code. Tony decides which proposals proceed. Each one then gets its own checkpoint or issue.
