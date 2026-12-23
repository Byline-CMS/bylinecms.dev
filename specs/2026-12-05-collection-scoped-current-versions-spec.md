---
title: "Collection-scoped current-version reads — specification"
path: "collection-scoped-current-versions-spec"
summary: "Make list reads number only the listed collection's versions, preferably by scoping the current-version subquery inside findDocuments rather than migrating the views."
---

# Collection-scoped current-version reads — specification

Companions:

- [Read-path code review](../benchmarks/storage/results/2026-12-read-path-review.md), finding R4 and proposal P5.
- [Read-path trace](../benchmarks/storage/results/2026-12-05-read-path-trace.md), finding 3 and experiment E1.
- [Benchmark refresh spec](./2026-12-05-storage-benchmark-refresh-spec.md). Its scope rule applies here: changes are weighed at 20,000 documents or fewer.

**Current status — 2026-12-24:** Decided and implemented. Option A shipped in v6.16.0 (`ac6cbf02`). Option B is deferred in [issue #114](https://github.com/Byline-CMS/bylinecms.dev/issues/114). The "decision requested" wording below is the state at the time of writing.

Revision 2, revised after the checkpoint 9 review. This is a decision document. Tony must choose between options A and B (§4) before checkpoint 10 starts.

## 1. Problem

Both current-version views compute `row_number() OVER (PARTITION BY document_id ORDER BY id DESC)` over every non-deleted version, in every collection. Only after that do they apply a collection filter. Historical versions stay `is_deleted = false`, because only a document soft-delete sets it (`packages/db-postgres/src/modules/storage/storage-commands.ts:1123`).

Two reads filter the views by collection alone, so they number every version in the installation:

- `findDocuments`, which runs a count statement and a page statement;
- `getDocumentCountsByStatus`.

The other view reads, such as single documents, batches, relation filters and tree visibility, filter by `document_id`. Because that is the partition key, both engines are permitted to push those predicates below the window. That pushdown was observed only for the shapes traced in E1. The plans for every other caller were not measured.

The trace and E1 measured the cost at 10,200 versions. Listing a 200-document collection cost about half as much as listing the 10,000-document one on PostgreSQL, and about 80% as much on MySQL. E1 measured a different query from option A (§3): a view variant partitioned by `(collection_id, document_id)`. In that variant, a count of the 200-document collection fell from 2.8 to 0.23 ms on PostgreSQL and from 9.0 to 0.20 ms on MySQL. E1 shows that both engines narrow the window input when they are allowed to. Option A's own effect has to be measured on the actual change (§5).

## 2. Goal and invariants

**Goal.** A list read, and the status counts, should number only the listed collection's versions.

**Invariants.** The change must not alter any read result:

- Each document appears once, at the version the view would select. In current mode that is the highest-id non-deleted version. In published mode it is the highest-id non-deleted published version.
- Soft-deleted documents never appear.
- `order_key` and `source_locale` come from `byline_documents`, as they do now.
- Filters, sorting, pagination and totals are unchanged. Conformance cases T1–T3, in `packages/db-conformance/src/suites/find-documents-list.ts`, pin these.

## 3. Options

### A. Scope the current-version subquery inside the reads (recommended)

`findDocuments` and `getDocumentCountsByStatus` stop selecting `FROM byline_current_documents` (or the published view). Instead, each adapter builds an equivalent derived table, `current(collectionId, readMode)`, through one private helper:

```sql
-- PostgreSQL shape (MySQL is identical apart from quoting and boolean literal)
(SELECT sq.id, sq.document_id, sq.collection_id, sq.collection_version, sq.event_type,
        sq.status, sq.is_deleted, sq.created_at, sq.updated_at, sq.created_by,
        sq.change_summary, doc.order_key, doc.source_locale
 FROM (SELECT v.*, row_number() OVER (PARTITION BY v.document_id ORDER BY v.id DESC) AS rn
       FROM byline_document_versions v
       WHERE v.collection_id = $collection AND v.is_deleted = false
             [AND v.status = 'published'])          -- published mode only
      sq
 JOIN byline_documents doc ON doc.id = sq.document_id
 WHERE sq.rn = 1) d
```

- **Equivalence.** The collection predicate sits inside the window input. This is equivalent to the view filtered afterwards, provided every version of a document belongs to one collection: each document's partition is then either wholly inside the filtered input or wholly outside it, and its rank-1 row is unchanged. That premise is how Byline writes versions. Option A relies on it, and the view-equality conformance case (§5) checks it on its fixture. The rest of the derived table matches the view definition exactly.
- **No schema or migration change.** The views stay as they are for every other read and for hosts that query them. There is no core migration step and no change to the CLI, release tests or upgrade documentation.
- **What it changes.** About four `FROM` sites and one new helper per adapter.
- **Index.** `idx_documents_current_view (collection_id, document_id, is_deleted, id)` and `idx_documents_collection_document_deleted` already exist on both engines, and E1's variant used them. Option A requires no particular index choice. Acceptance checks the number of rows entering the window instead (§5).
- **Risk.** The view's definition now also lives in each adapter's helper, so the two can drift. Mitigations:
  - one helper per adapter, with a comment naming the view it mirrors;
  - a conformance case that compares the helper's rows with the view's rows for both read modes, on a fixture with history, a soft delete and a draft over a published version;
  - T3, which already pins the read semantics.

### B. Redefine both views with `PARTITION BY collection_id, document_id`

This is the change E1 tested. It fixes every collection-filtered view read at once, including host queries against the views. Because it is the first numbered core storage step after the 6.14 baselines, it carries the following costs:

- **PostgreSQL.**
  - **Assets.** It needs `migrations/0016_*.{sql,json}` with `relations: {}`. Listing the existing views would break migration and adoption. The SQL is `CREATE OR REPLACE VIEW` for both views.
  - **Online classification.** It could be classified online, with `compatible_from: 15` and `tested_releases` covering 6.14.0, 6.14.1 and 6.15.0. But the compatibility harness exercises only synthetic `ADD COLUMN` steps, so it would need adapting to produce real evidence.
  - **Ownership.** An adopted installation whose views are owned by a role other than the migration role would fail with "must be owner". The failure rolls back cleanly, but operators would need guidance.
- **MySQL.**
  - **Assets.** It needs `migrations/0011_*.{sql,json}`, written as `ALTER VIEW` statements separated by statement breakpoints, with one stage per view. The `remove` and `add` lines are normalized `SHOW CREATE VIEW` text, which must be confirmed on 8.0.16, 8.0.46, 8.4.13 and 9.7.1.
  - **Fenced only.** The online policy admits only `ALTER TABLE … INPLACE/INSTANT`, so the step must be fenced. Every MySQL deployment therefore upgrades with writers stopped, and 6.14.x and 6.15.0 runtimes refuse to start against the migrated database.
  - **Recovery.** Each of the two view stages is a durable prefix that needs a recovery rehearsal.
  - **Privileges.** The `ALTER VIEW` privileges (CREATE VIEW and DROP) are not in the pending-step preflight, and that is unverified.
- **Both engines.**
  - **Adoption becomes mandatory.** Once the target exceeds 15 or 10, an unjournaled database is fatal at startup. All four downstream production databases are already adopted.
  - **CLI tests.** About ten CLI integration and release tests hard-code synthetic steps 16/17 and 11/12, or a target of 15 or 10, and would need rework.
  - **Docs and release checks.** The upgrade documentation (`docs/01-getting-started/01-cli.md` storage section, both `sql/README.md` files, `packages/cli/README.md`) and the release checks in `RELEASE-INSTRUCTIONS.md` §III all apply.

The research behind B is recorded in the checkpoint 9 handoff.

## 4. Decision requested

**Recommendation: option A.** It delivers the measured benefit for the two reads that need it, which are list views and status counts. It needs no migration, no fenced MySQL upgrade and no change to the release machinery, and it can be released and reverted like any query change.

Option B is worth revisiting only if host code commonly filters the views by collection, or if a later core migration step is already being shipped. Then the fixed cost of a first numbered step is shared.

## 5. Option A acceptance

**Where the helper is used.** It is used by `findDocuments` (count and page) and `getDocumentCountsByStatus` in both adapters. No other read changes.

**View equality.** A new shared conformance case compares the helper-backed `findDocuments` result with rows selected directly from the matching view for the same collection, in both read modes. The fixture has:
- history;
- a soft-deleted document;
- a newer draft over a published version;
- a second collection.

**Status counts.** A new shared conformance case compares `getDocumentCountsByStatus` with the counts the view yields for the same collection. Its signature is `{ collection_id, filters? }` (PG `storage-queries.ts:2159`), it reads the current-documents view only, and it has no read mode. The case covers:
- the call without `filters`;
- a call with a `filters` predicate of the kind `beforeRead` scoping compiles to (a field filter and a document-column filter);
- the same fixture.

It runs on both adapters, and the results must equal what the pre-change implementation returns.

**Test runs.**
- Both-engine adapter conformance passes, including T1–T3 and the new cases.
- The client integration suite passes in its supported configuration (PostgreSQL).
- Unit tests and `pnpm typecheck` pass.

**Measurement.** The trace is re-run at 10k, before and after the change, on both engines, for the media page (the 200-document collection) and the article page. The report records:
- **Rows entering the window,** from each engine's `EXPLAIN ANALYZE`. After the change these should equal the listed collection's non-deleted (or published) versions, not every version in the installation.
- **The count and page round trips, and wall time,** for the actual change. The small-collection list should fall towards its own collection's cost, and the article list should change little.

No particular index choice is required.

**Changeset.** A patch changeset is written for both adapters.
