# Populate: cycles and repeated references

Status: proposed, not implemented.

This document proposes a change to how relationship population decides that a target is a cycle. It follows from phase 2 of [the package review](./2026-12-23-package-review.md), which reproduced the behaviour and left it for a decision.

## Problem

Population marks a relation target as a cycle whenever the target was already read in the request. A repeated reference is not a cycle, so some valid results are replaced by a stub.

`packages/core/src/services/populate.ts` keeps a request-wide `visited` set. The documents a read starts from are added to it before population begins, and each fetched target is added when it is fetched. A relation leaf whose target is in the set becomes `{ _resolved: true, _cycle: true }` with no `document`.

The cases this gets wrong:

| Case | Today | Expected |
|---|---|---|
| A list read returns A and B, and A relates to B | A's relation is a `_cycle` stub | B is populated under A |
| A relates to C at depth 1, and B (reached at depth 2) also relates to C | B's relation is a `_cycle` stub | C is populated under B |
| Two target collections processed in sequence at one depth both lead to the same document | The second is a `_cycle` stub | Both are populated |
| A relates to B and B relates back to A | B's relation to A is a `_cycle` stub | Unchanged: this is a cycle |

Targets that repeat within one batch are already handled: three articles with the same author each receive the author, because the visited set is read for the whole batch before it is updated. The result therefore depends on whether a repeat falls inside one batch or across two, which is the wrong thing for a result to depend on.

## Three responsibilities

The visited set does three jobs today. The proposal separates them.

1. **Cycle detection** answers whether a target is its own ancestor. It needs the chain of documents from the root of the read to the leaf, per leaf, not a request-wide set.
2. **Re-read protection** stops `afterRead` hooks that perform their own reads from recursing, and enforces the read budget. This stays request-wide. Today `maxReads` counts distinct documents, because a document is never materialised twice; under this proposal it counts materialised copies (see [Hooks and the budget](#hooks-and-the-budget)).
3. **Result reuse** avoids fetching one document twice. This is an optimisation and is not part of this change.

## Proposal

### Ancestry

Each queued document carries the set of `(collectionId, documentId)` keys on the path from the root to itself. A root document's ancestry is itself. When a leaf under document D targets T:

- If T is in D's ancestry, the leaf becomes a `_cycle` stub. This is the only case that produces one.
- Otherwise T is populated, and its ancestry for the next level is D's ancestry plus T.

A document reached by two paths is queued once per distinct path only where its relations still need populating at the next depth; the depth limit bounds this as it does today.

### Repeats are fetched, within the budget

A target that was already read in the request, and is not an ancestor, is fetched again for the leaf that needs it. It cannot simply reuse the earlier object, for three reasons: each leaf may carry its own `select`, the earlier copy may have been mutated by an `afterRead` hook for a different position in the tree, and sharing one object between two places in a result makes a later mutation of one visible in the other.

The fetch is batched with the other targets of that level in the same collection, so a repeat usually costs a wider `IN` list and no extra round trip. It does cost a round trip when it is the only target in its collection at that level, where today the level would have fetched nothing from that collection.

Targets that repeat within one batch need the same care as repeats across batches. Two leaves in one batch that name the same document with different `select` lists each need their own projection, and each leaf must receive its own object, including nested objects, so that a later mutation of one copy is not visible in another.

### Hooks and the budget

- `afterRead` fires once per materialised copy. A document populated in two places fires twice, once for each copy, because each copy is a separate object a hook may shape.
- The budget is checked before a level fans out, against the copies that level would materialise, so a read that would exceed it fails before the fetch and not part-way through the result.
- `readCount` increases once per materialised copy, so a result that repeats one target many times across batches consumes budget in proportion. This matches what the caller receives. `maxReads` keeps its meaning as a bound on work.
- The request-wide set remains as the guard hooks rely on: a read started from inside an `afterRead` hook still sees the documents already materialised and does not recurse through them.

### `beforeRead`

Unchanged. Target filters are resolved once per collection and read mode per request, and a repeat fetch applies the same filters.

## Compatibility

- A caller that treats `_cycle: true` as "already present elsewhere in this result" will now receive a populated document in the repeat cases. The stub's shape does not change.
- Results grow in the repeat cases, and a read near its `maxReads` budget may now exceed it. The error is the existing `ERR_READ_BUDGET_EXCEEDED`.
- `afterRead` hooks run more often in the repeat cases.

These are behaviour changes to results, so the change belongs in a minor release with a note.

## Tests

Core populate tests for each row of the table above, plus:

- A true cycle of length two and of length three still produces one stub at the point of return.
- A repeat honours the `select` of its own leaf.
- A repeat is a distinct object from the first copy, and so are its nested objects.
- Two leaves in one batch that name the same document with different `select` lists each receive their own projection.
- A read that would exceed the budget fails before the level is fetched.
- `afterRead` call counts and `readCount` for a repeated target.
- An `afterRead` hook that reads from inside the hook does not recurse.

Conformance cases on both engines for the list case and the two-path case.

## Out of scope

Result reuse, and any change to `maxDepth` or `maxReads` defaults.

## Decision recorded in review

`readCount` counts copies, not distinct documents. Counting copies bounds the size of the result, which is what the budget exists to bound; counting distinct documents would never fail a read that succeeds today but would leave the response unbounded. The reviewer of this proposal supported counting copies.
