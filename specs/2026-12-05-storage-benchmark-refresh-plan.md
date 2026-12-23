---
title: "Storage benchmark refresh and read-path review — implementation plan"
path: "storage-benchmark-refresh-plan"
summary: "Five small tasks: settle the spec, make the harness engine-aware and target-safe, run the sweep on both engines, trace the list read path, then review the read-path query code."
---

# Storage benchmark refresh and read-path review — implementation plan

Companions:

- [Specification](./2026-12-05-storage-benchmark-refresh-spec.md) — revision 3. This plan argues from it.
- Coordinated run `2026-12-05-storage-benchmark-refresh`. Claude Code implements and Codex reviews. Each task below ends at one checkpoint.

**Current status — 2026-12-24:** Completed. The coordinated run named below closed on 5 December 2026. Deferred work is tracked in [#114](https://github.com/Byline-CMS/bylinecms.dev/issues/114), [#115](https://github.com/Byline-CMS/bylinecms.dev/issues/115) and [#116](https://github.com/Byline-CMS/bylinecms.dev/issues/116).

## Ground rules

- **Scope rule.** Weigh everything at 20,000 documents or fewer (spec §1). The reviewer flags scope growth instead of asking for more.
- **Database writes.** The harness writes only to `byline_bench_dev` on each engine. Nothing touches `byline_dev` or any `_test` database.
- **No adapter code changes.** Adapter query code does not change in this plan. A change the measurements justify becomes a new checkpoint after Tony decides.
- **Commits.** The implementer commits only once Tony confirms the commit rule. Nothing is pushed.

## Task 1 — Spec and this plan (checkpoint 1)

Rename the draft to `…-spec.md` and apply the scope rule. Fix the scale points, the database target and the "not measured" list. Record what the code shows about the list call. Revision 3 applies the checkpoint 1 review and adds the code review (§6, Task 5). At Tony's request, the reviewer reviews the spec once more before it goes to Tony.

**Done when** the reviewer approves and Tony accepts the spec, including the scale points, and authorizes creating `byline_bench_dev` on both local engines.

## Task 2 — Engine-aware, target-safe harness (checkpoint 2)

1. Add `harness/engine.ts`:
   - parse `--engine` and read `BYLINE_BENCH_POSTGRES_URL` or `BYLINE_BENCH_MYSQL_URL`;
   - construct `pgAdapter` or `mysqlAdapter` with `benchCollections`;
   - expose `assertBenchTarget()`, which queries the connected database name and throws unless it is `byline_bench_dev`;
   - expose `explain(sql, params)` and an engine label for the report.
2. Add a `setup` command. It runs the guard, then the adapter's journaled `installCoreStorage`. It never creates or drops a database, so the harness never needs administrator credentials. Instead, `byline_bench_dev` is created once with the server's own administration tools, and the README gives the commands.
3. Route `seed.ts`, `run-bench.ts` and `run-save-bench.ts` through `engine.ts`. Call the guard before the first write or read. `run-save-bench.ts` accepts `--engine postgres` only and rejects a MySQL selection before any setup, connection or write. Keep the generators and the timed shapes unchanged. The July hand-written `EXPLAIN` statements are removed. Task 4 replaces them with the statements the adapter actually executes. Each result file states that it carries no plans until then.
4. Package scripts:
   - Replace `--env-file=../../packages/db-postgres/.env` with `--env-file-if-exists=.env`.
   - Add `@byline/db-mysql` and `mysql2` dependencies.
   - Add `.env.example` with both variables pointing at `byline_bench_dev`.
5. **Smoke test at 1k on each engine.** Run the following and record the output in the handoff:
   - **Wrong-target rejection, with no writes.** The guard must refuse a URL pointing at `byline_dev`, at `byline_test`, and at a database whose name differs from what the URL suggests. The save command must refuse `--engine mysql`.
   - **A seed and a bench run,** checking actual article and media counts, the number of filter matches, the page order (descending `created_at`), batch size 50 and populated relation cardinality.
   - **A repeat seed,** checking that the fixture is idempotent.
   - **A teardown.**
6. Update the README's "How to run" section.

**Checks:** `pnpm exec biome check benchmarks/storage`, `git diff --check`, and the smoke output.

## Task 3 — Sweep and summary (checkpoint 3)

Run 1k, 5k, 10k, 20k and 100k on PostgreSQL, then the same on MySQL. Write:

- one dated result file per engine for the realistic sweep;
- one file per engine at 100k, labelled theoretical;
- a short summary covering the realistic range first, the fitness answer (spec §5), the comparison with July labelled indicative, and anything at 100k that the realistic range does not show.

Update the README's "Current results" list.

## Task 4 — Read-path trace (checkpoint 4)

1. Add a diagnostic flag (`--trace`) to `run-bench.ts`. For list shapes 3 and 4 it:
   - records the statements and bindings issued, through a driver-level hook;
   - captures `EXPLAIN` plans for the actual count and page statements;
   - records each statement's round-trip time for one call.

   The hook is installed only for the diagnostic call, never for the timed samples. Wall time not spent in round trips is reported as "driver, mapping and reconstruction", not as reconstruction alone.
2. Run the diagnostic pass on both engines at 10k. Expand only when a finding needs it (spec §4.3), and record why. The possible expansions are:
   - another scale;
   - the locale and store reads;
   - a direct timer around `reconstructDocuments`.
3. Write the spec §5 decisions into the summary:
   - realistic-scale results per operation;
   - #40, naming the dominant statement and whether the deferred join, the count's sort-join removal, or neither is worth prototyping;
   - #53.

**Done when** the reviewer approves.

## Task 5 — Read-path code review (checkpoint 5)

Review the read path set out in spec §6:

- both `storage-queries.ts` modules: `getDocumentById`, `getDocumentsByDocumentIds`, `findDocuments`, the filter, sort and locale-policy builders, and `reconstructDocuments`;
- the wiring in `collection-handle.ts`, traced in code.

Write the result to `benchmarks/storage/results/2026-12-read-path-review.md`. Link it from the summary and the README. It contains:

- findings with file and line references;
- restructuring proposals ordered by payoff, each marked as behaviour-preserving or as touching a query rule;
- the tests each proposal relies on, and any gaps in them.

The review changes no code.

**Done when** the reviewer approves. Tony then decides which candidate changes, from Task 4 or Task 5, get their own checkpoint (by handshake amendment) or an issue. Updating issue #40 or #53 requires his go-ahead.
