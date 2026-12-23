---
title: "Editorial block labels — implementation plan"
path: "block-editorial-labels-plan"
summary: "Task-by-task plan for storing an editor's label on each block as reserved _label metadata and showing it in the block header and the AI assistant tree."
---

# Editorial block labels — implementation plan

**Current status — 2026-12-24:** Implemented and released in 7.1.0. The tasks below record the plan as written.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An editor can set, change and clear a label on any block; the label is saved with the document version and shown in the block header and the AI assistant tree.

**Architecture:** A block item carries an optional reserved `_label` key beside `_id` and `_type`. Core writes it into the existing `meta` JSON column of the block's `byline_store_meta` row and restores it on read, so no database migration is needed. The admin changes it with a new `block.setLabel` patch. Full-document writes are authoritative: a write that omits `_label` saves a block with no label.

**Tech Stack:** TypeScript, Drizzle (PostgreSQL and MySQL adapters), Vitest in node and integration modes, React admin, Biome.

**Spec:** [specs/2026-12-07-block-editorial-labels-spec.md](./2026-12-07-block-editorial-labels-spec.md)

## Global Constraints

- The reserved key is `_label`. The stored form is `{ "label": "<text>" }` in the meta row's `meta` column, and `null` when the block has no label.
- A label is trimmed first. A blank result clears the label. A trimmed label longer than **80** characters fails validation. A label that is not a string fails validation. This one rule, implemented once in `blockLabelIssue`, applies to the admin rename input, to patches and to full-document writes.
- Validation reports a label problem as a stable code, `blockLabel.tooLong` or `blockLabel.invalid`, which Byline's admin translates through `packages/admin/src/lib/translate-validation-error.ts`. Core emits no English text for it.
- `_label` is reserved as the name of a field declared directly on a block. Fields named `_label` inside a group or an array, or at collection level, are unaffected.
- An unlabelled block has no `_label` key on reads. It is never `''` or `null`.
- Blocks only. `array` items gain no label.
- No migration in either adapter. No change to the collection fingerprint, declaration paths or the path grammar.
- Search indexing, Markdown export and the AI assistant's model request never contain the label.
- `_label` appears on every read mode, public reads included.
- Add every new admin string to all eight bundled locales in `packages/i18n/src/admin/`.
- Commit with `git commit -s`; the DCO sign-off is the only trailer. Commits wait for Tony's confirmation.
- Do not name any client, downstream application or client use case in code, tests, docs or commits.
- Integration suites run against the `_test` databases of both engines. Tony approved those runs on 7 December 2026. Never drop or recreate a database; if a suite cannot run without that, stop and ask.
- No browser test runner. Browser checks are manual and recorded.
- Build core (`pnpm --filter @byline/core build`) before running another package's tests or type check.

## Review Focus

1. A rename followed by a reorder, saved in a non-default content locale, keeps the label on the same block id. (Tasks 5 and 6)
2. A full-document write that reuses a block's `_id` and omits `_label` clears the label in the new version and leaves the earlier version's label intact. (Tasks 5 and 6)
3. A label of exactly 80 characters is accepted, including when pasted with surrounding spaces; 81 is rejected and the editor's text stays in the input for correction; a label of only spaces clears. (Tasks 2 and 8)
4. A block added and renamed in one editing session saves through the host's patch-input validator without a "block not found" error, and keeps an unsaved edit to one of the block's fields. (Tasks 5 and 8)
5. A document that contains a block whose type is no longer registered still loads, and its `_unavailableBlocks` report is unchanged by a stored label. (Task 1)

---

## File structure

| File | Responsibility |
| --- | --- |
| `packages/core/src/storage/block-label.ts` (new) | `BLOCK_LABEL_MAX_LENGTH`, `cleanBlockLabel`, `blockLabelIssue`, meta payload encode and decode |
| `packages/core/src/storage/storage-flatten.ts`, `storage-reconstruct.ts`, `storage-restore.ts`, `storage-row-types.ts` | Carry the payload through write and both read paths |
| `packages/db-postgres/src/modules/storage/storage-insert.ts`, `normalize-row.ts`; the same two in `packages/db-mysql` | Persist the payload; expose it on unified rows if that path carries meta rows |
| `packages/db-conformance/src/suites/block-label-storage.ts`, `block-label-lifecycle.ts` (new) | Storage round trip, and lifecycle acceptance, on both engines |
| `packages/core/src/codegen/index.ts`, `schemas/zod/builder.ts`, `@types/collection-types.ts`, `@types/field-data-types.ts` | Optional `_label` on every block type |
| `packages/core/src/validation/document-fields.ts` | Label validation |
| `packages/core/src/patches/patch-types.ts`, `apply-patches.ts` | `block.setLabel` |
| `packages/core/src/services/document-lifecycle/merge-write-locale.ts`, `merge-locale-data.ts`, `internals.ts` | Preserve the label through locale merges; normalise on write |
| `packages/core/src/defaults/default-values.ts` | `checkBlocksDefault` accepts `_label` |
| `packages/host-tanstack-start/src/server-fns/document-write-input.ts` | Accept `block.setLabel` |
| `packages/core/src/config/validate-collections.ts` | Reserve `_label` as a direct block child |
| `packages/admin/src/fields/blocks/blocks-field.tsx`, `sortable-item.tsx`, `draggable-context-menu.tsx`, their CSS modules | Two-part header, Rename action, inline input, error display |
| `packages/admin/src/lib/translate-validation-error.ts` | Translate the two block-label codes |
| `packages/i18n/src/admin/*.json` | New strings |
| `packages/ai/src/assist/types.ts`, `targets.ts`, `packages/ai/src/assistant/scope.ts`, `scope-tree.tsx` | Label and block type as separate parts of a tree node |
| `docs/04-collections/02-blocks.md`, `docs/03-architecture/01-document-storage.md`, the patch reference | Documentation |

---

### Task 1: Label helper and core storage round trip

**Files:**
- Create: `packages/core/src/storage/block-label.ts`, `packages/core/src/storage/block-label.test.node.ts`
- Modify: `packages/core/src/storage/storage-flatten.ts:137-166`, `storage-reconstruct.ts:38-44,126-134`, `storage-restore.ts` (the block meta branch near line 388 and the unified `meta` case near line 624), `storage-row-types.ts:91-96,167-168`
- Test: the existing flatten/restore test files beside those modules

**Interfaces:**
- Produces, in `block-label.ts`:

```ts
export const BLOCK_LABEL_MAX_LENGTH = 80

/** Trimmed label, or `undefined` when the value is not a string or is blank. */
export function cleanBlockLabel(value: unknown): string | undefined

export const BLOCK_LABEL_ERROR_CODES = {
  TOO_LONG: 'blockLabel.tooLong',
  INVALID: 'blockLabel.invalid',
} as const
export type BlockLabelErrorCode =
  (typeof BLOCK_LABEL_ERROR_CODES)[keyof typeof BLOCK_LABEL_ERROR_CODES]

/** The stable code for a raw `_label` value, or `undefined` when it is acceptable. */
export function blockLabelIssue(value: unknown): BlockLabelErrorCode | undefined
// non-string (and not undefined):  'blockLabel.invalid'
// trimmed length > 80:             'blockLabel.tooLong'

/** Developer-facing English for a code, for boot diagnostics only. */
export function describeBlockLabelIssue(code: BlockLabelErrorCode): string
// 'blockLabel.tooLong'  -> 'block label must be 80 characters or fewer'
// 'blockLabel.invalid'  -> 'block label must be text'

/** Meta payload for a block row: `{ label }`, or `null` when there is no label. */
export function encodeBlockMeta(label: string | undefined): { label: string } | null

/** The label held in a meta payload; ignores every other key and any non-string or blank label. */
export function decodeBlockMeta(meta: unknown): string | undefined
```

- Produces: `FlattenedMetaFieldValue.meta` typed as `Record<string, unknown> | null | undefined`; `UnifiedFieldValue` gains `meta_payload: Record<string, unknown> | null`.
- Behaviour: flatten removes `_label` from a block item with `_id` and `_type` and writes `encodeBlockMeta(cleanBlockLabel(_label))` into the meta value. `reconstructStoredFields` copies `meta.meta` onto the flattened meta value. Restore sets `target[index]._label` only when `decodeBlockMeta` returns a string. Array items are unchanged: flatten keeps writing `meta: null` for them and restore ignores any payload on an `array_item` row.

- [ ] **Step 1: Write the failing helper tests** in `block-label.test.node.ts`:

```ts
expect(cleanBlockLabel('  Intro  ')).toBe('Intro')
expect(cleanBlockLabel('   ')).toBeUndefined()
expect(cleanBlockLabel(7)).toBeUndefined()
expect(blockLabelIssue('x'.repeat(80))).toBeUndefined()
expect(blockLabelIssue(`  ${'x'.repeat(80)}  `)).toBeUndefined()
expect(blockLabelIssue('x'.repeat(81))).toBe('blockLabel.tooLong')
expect(blockLabelIssue(7)).toBe('blockLabel.invalid')
expect(blockLabelIssue(undefined)).toBeUndefined()
expect(encodeBlockMeta('Intro')).toEqual({ label: 'Intro' })
expect(encodeBlockMeta(undefined)).toBeNull()
expect(decodeBlockMeta({ label: 'Intro', icon: 'x' })).toBe('Intro')
expect(decodeBlockMeta({ label: '  ' })).toBeUndefined()
expect(decodeBlockMeta(null)).toBeUndefined()
```

- [ ] **Step 2: Write the failing storage tests.** In the existing flatten and restore test files, using a collection with one `blocks` field allowing a `quote` block:
  - flatten of `[{ _id: 'a', _type: 'quote', _label: ' Intro ', text: 'x' }]` yields a meta value with `meta: { label: 'Intro' }` and no field value whose path ends in `_label`;
  - flatten of the same item without `_label` yields `meta: null`;
  - `reconstructStoredFields` with a meta row `{ type: 'group', path: 'content.0.quote', item_id: 'a', meta: { label: 'Intro' } }` returns a block with `_label: 'Intro'`; with `meta: null` the block has no `_label` key (`'_label' in block` is false);
  - a meta row with `meta: { label: 'Intro' }` on an `array_item` path leaves the array item without `_label`;
  - a block whose type is not registered, with a stored label, produces the same `_unavailableBlocks` entry as it does without one (Review Focus 5).

- [ ] **Step 3: Run and confirm failure**

Run: `pnpm --filter @byline/core exec vitest run --mode=node src/storage`
Expected: the new tests FAIL; every existing storage test still passes.

- [ ] **Step 4: Implement** `block-label.ts`, then the flatten, reconstruct, restore and row-type changes. Export `BLOCK_LABEL_MAX_LENGTH`, `BLOCK_LABEL_ERROR_CODES`, `cleanBlockLabel` and `blockLabelIssue` from the browser-safe `@byline/core` root: Task 8 uses them in the admin.

- [ ] **Step 5: Run and confirm pass**

Run: `pnpm --filter @byline/core exec vitest run --mode=node src/storage && pnpm --filter @byline/core typecheck`
Expected: PASS; type check exits 0.

- [ ] **Step 6: Commit** (after Tony's confirmation): `feat(core): stored editorial block labels in block metadata`

---

### Task 2: Types, schema and validation

**Files:**
- Modify: `packages/core/src/codegen/index.ts:463-467`, `packages/core/src/codegen/fixtures/all-fields.expected.ts`, `packages/core/src/schemas/zod/builder.ts:231-238`, `packages/core/src/@types/collection-types.ts:1712-1717`, `packages/core/src/@types/field-data-types.ts` (the two block shapes near lines 83 and 138), `packages/core/src/validation/document-fields.ts:180-184`
- Regenerate: `apps/webapp/byline/generated/collection-types.ts` with `pnpm byline:generate`

**Interfaces:**
- Consumes: `blockLabelIssue` from Task 1.
- Produces: every generated and inferred block type has `_label?: string`. The Zod block variant accepts `_label: z.string().optional()`.
- Produces: document validation adds one issue for a bad label: `field` is the block's item path (`content[id=<id>]`), `message` is the code from `blockLabelIssue(item._label)`, and `kind` is `invalid`. The admin's block header reads that issue by the same item path (Task 8).
- Produces: `validateCollections` rejects a field named `_label` declared directly on a block, with:

```
Collection "<path>" block "<blockType>" (in "<declaration path of the blocks field>") declares a field named "_label". That name is reserved for the editor's block label. Rename the field; see the upgrade note in the blocks guide for how to keep existing content.
```

The check applies to a block's direct children only. A field named `_label` inside a `group` or an `array` within a block, inside a group at collection level, or at collection level, is accepted. Use `walkFieldDeclarations`' `onBlock` callback, which hands over each block with its path.

- [ ] **Step 1: Write the failing tests.**
  - Codegen: update `all-fields.expected.ts` so each block alias has `_label?: string` after `_type`; the existing fixture test then fails.
  - Validation, in the existing `document-fields` test file: a block with `_label: 'x'.repeat(80)` produces no issue; with 81 characters produces one issue whose `field` is the block's item path and whose `message` is `blockLabel.tooLong`; a label of 80 characters with two spaces either side produces no issue; `_label: 7` produces `blockLabel.invalid`.
  - Zod: a strict parse of a block item with `_label: 'Intro'` succeeds.
  - Reservation, in `validate-collections.test.node.ts`, with one schema fixture that covers both cases: a block with a direct `_label` text field throws the message above, naming the collection, the block type and the blocks field's path; the same collection with `_label` moved into a group inside the block, and another `_label` inside an array inside the block, does not throw.

- [ ] **Step 2: Run and confirm failure**

Run: `pnpm --filter @byline/core test`
Expected: the codegen fixture test and the new validation tests FAIL.

- [ ] **Step 3: Implement** the four type and schema changes, the validation call and the reservation check.

- [ ] **Step 4: Regenerate and check**

Run: `pnpm --filter @byline/core build && pnpm byline:generate && pnpm byline:generate:check && pnpm --filter @byline/core test && pnpm typecheck`
Expected: all exit 0. `collection-types.contract.ts` passes, which proves generated and inferred types agree. The only diff in `apps/webapp/byline/generated/collection-types.ts` is added `_label?: string` lines.

- [ ] **Step 5: Commit**: `feat(core): added optional _label to block types, validated it and reserved the name on blocks`

---

### Task 3: Adapter persistence

**Files:**
- Modify: `packages/db-postgres/src/modules/storage/storage-insert.ts:58-67`, `packages/db-mysql/src/modules/storage/storage-insert.ts:60-69`
- Modify if needed: `normalize-row.ts` in both adapters, to fill `meta_payload`
- Test: the node-mode unit tests beside `storage-insert.ts` in each adapter

**Interfaces:**
- Consumes: the flattened meta value's `meta` from Task 1.
- Produces: the meta insert row includes `meta: field.meta ?? null`.

Before changing `normalize-row.ts`, establish whether the unified-row read path ever carries meta rows today: search both adapters' `storage-queries.ts` for where `meta_type` and `meta_item_id` are selected. If no query selects meta rows into unified rows, set `meta_payload: null` in `normalize-row.ts` to satisfy the type and record that the `metaRows` path is the only one that carries labels. If a query does, select the `meta` column there as `meta_payload`.

- [ ] **Step 1: Write the failing unit tests**, one per adapter: `prepareFieldInsertBuckets` given a flattened meta value with `meta: { label: 'Intro' }` produces a meta bucket row with `meta: { label: 'Intro' }`; given `meta: null` it produces `meta: null`.

- [ ] **Step 2: Run and confirm failure**

Run: `pnpm --filter @byline/db-postgres test && pnpm --filter @byline/db-mysql test`
Expected: the two new tests FAIL.

- [ ] **Step 3: Implement** both insert builders, and `normalize-row.ts` as established above.

- [ ] **Step 4: Run and confirm pass**

Run: the Step 2 command, then `pnpm typecheck`
Expected: PASS; exit 0.

- [ ] **Step 5: Commit**: `feat(db): persisted block metadata payloads in both SQL adapters`

---

### Task 4: Storage round trip on both engines

**Files:**
- Create: `packages/db-conformance/src/suites/block-label-storage.ts`, registered the way the existing suites are, following a suite that calls adapter commands directly

This task runs against the `_test` databases for both engines.

- [ ] **Step 1: Write the conformance cases**, each run by both adapters:
  1. Create a document with two blocks, the first with `_label: 'Intro'`. Read it back: the first block has `_label: 'Intro'`, the second has no `_label` key.
  2. Update the document with the two blocks swapped, both keeping their `_id` and the label. Read it back: the label is on the block with the same `_id`, now at index 1.
  3. Read the first version again by version id: its first block still has `_label: 'Intro'` at index 0.

These cases prove storage only. The lifecycle paths are proved on both engines in Task 6.

- [ ] **Step 2: Run on PostgreSQL**

Run, from `packages/db-postgres`: `pnpm vitest run --mode=integration <the conformance test file>`
Expected: PASS. Before Task 3 these cases fail at case 1, because the payload is not inserted; if they are written before Task 3 is merged, record that red run.

- [ ] **Step 3: Run on MySQL**

Run, from `packages/db-mysql`: `pnpm vitest run --mode=integration <the conformance test file>`
Expected: PASS. A known single-engine flake exists in the MySQL lock-contention test; it is unrelated, and a rerun of only that test is acceptable.

- [ ] **Step 4: Commit**: `test(db): covered block label round trip, reorder and version history`

---

### Task 5: The patch, the lifecycle and defaults

**Files:**
- Modify: `packages/core/src/patches/patch-types.ts`, `apply-patches.ts:323-368`
- Modify: `packages/core/src/services/document-lifecycle/merge-write-locale.ts:47-53`, `merge-locale-data.ts:165-168`, and the write normalisation in `internals.ts`
- Modify: `packages/core/src/defaults/default-values.ts` (`explicitValues`, `checkBlocksDefault`, `buildBlockItems`)
- Modify: `packages/host-tanstack-start/src/server-fns/document-write-input.ts:25-48`
- Test: `packages/core/src/patches/patch.test.node.ts`, the merge test files beside each merge module, `default-values.test.node.ts`, `document-write-input.test.node.ts`

**Interfaces:**
- Consumes: `cleanBlockLabel`, `blockLabelIssue` from Task 1.
- Produces:

```ts
export interface BlockSetLabelPatch extends BasePatch {
  kind: 'block.setLabel'
  path: PatchPath
  blockId: string
  label: string | null
}
// BlockPatch gains BlockSetLabelPatch.
```

Behaviour:
- `applyBlockPatch`: find the block by `_id`; throw `block.setLabel: block with id=<id> not found` when missing; set `_label` to `cleanBlockLabel(label)`, or delete the key when that is `undefined`.
- Write normalisation: wherever the lifecycle normalises a document before validation and storage, replace each block's `_label` with its cleaned value, deleting the key when blank. A non-string `_label` is left in place so that validation reports it.
- `mergeWriteLocale`: the rebuilt block copies `_label` from the incoming item when the incoming item has it. The previous version's label is never used.
- `mergeLocaleData`: the block branch near line 167 preserves the target item's `_label` beside `_id` and `_type`. The branch near line 128 handles array items and is not changed.
- Duplication: `stripMetaIdsInPlace` already leaves `_label` alone. Add a test that pins it.
- Defaults: an explicit default item may carry `_label`. `checkBlocksDefault` does not report it as an undeclared key and adds a message per label problem in its own format: `` `${prefix} default item ${n}: ${describeBlockLabelIssue(code)}.` ``. `buildBlockItems` keeps the cleaned label on the item.
- Host validator: `case 'block.setLabel': return text(patch.blockId) && (patch.label === null || typeof patch.label === 'string')`.

- [ ] **Step 1: Write the failing tests.**
  - Patch: set, change, clear with `null`, clear with `'   '`, and a missing block id throwing the message above. An `array.insert` of a block followed by `block.setLabel` on its `_id` in one `applyPatches` call yields the labelled block with no error (Review Focus 4).
  - `mergeWriteLocale`: a structural change (two blocks swapped) saved in locale `fr`, where the incoming items carry `_label`, keeps each label on the same `_id` (Review Focus 1). The same write with `_label` omitted from one incoming item produces that block without `_label`, even though the previous version had one (Review Focus 2).
  - `mergeLocaleData`: the target block's `_label` survives a copy from another locale. An array item with an authored `_label` field is merged as ordinary field data, as today.
  - Duplication: `stripMetaIdsInPlace` on a labelled block removes `_id` and keeps `_label`.
  - Normalisation: a create with `_label: '  Intro  '` stores `Intro`; with `_label: '   '` stores no label.
  - Defaults: `[{ _type: 'news', _label: ' Lead ' }]` normalises to an item with `_label: 'Lead'`; an 81-character label is reported by `checkBlocksDefault` with the item position.
  - Host validator: a patch list containing `{ kind: 'array.insert', … }` then `{ kind: 'block.setLabel', path, blockId, label: 'Intro' }` is accepted; `label: 7` is rejected; a missing `blockId` is rejected.

- [ ] **Step 2: Run and confirm failure**

Run: `pnpm --filter @byline/core test` and `pnpm --filter @byline/host-tanstack-start test`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** in the order: patch type and application, normalisation, the two merges, defaults, host validator.

- [ ] **Step 4: Run and confirm pass**

Run: `pnpm --filter @byline/core build && pnpm --filter @byline/core test && pnpm --filter @byline/host-tanstack-start test && pnpm typecheck && pnpm knip && pnpm knip:exports`
Expected: all exit 0. If `knip:exports` reports `BlockSetLabelPatch` as unconsumed, it is deliberate public API: record it with `pnpm knip:exports:update` and say why in the commit message.

- [ ] **Step 5: Commit**: `feat(core): added block.setLabel and kept labels through locale merges`

---

### Task 6: Lifecycle acceptance on both engines

**Files:**
- Create: `packages/db-conformance/src/suites/block-label-lifecycle.ts`, registered the way the existing suites are. Follow `delete-locale.ts` or `document-revisions.ts`, which drive the document lifecycle against each adapter, for how a suite reaches the lifecycle services.

This task runs against the `_test` databases for both engines. It depends on Tasks 1 to 5.

The unit tests in Task 5 call `mergeWriteLocale` directly. They do not prove that the lifecycle selects that path for a single-locale structural save, nor that a full write through the lifecycle clears an omitted label. These cases do, with two content locales configured and a collection that has a `blocks` field with one localized text field per block:

- [ ] **Step 1: Write the suite.** Every write and read goes through the lifecycle services, not `db.commands`.
  1. Create a document in the default locale with blocks A and B. Update it in the default locale giving A `_label: 'Intro'`. Record that version's id.
  2. In the second content locale, update with the blocks reordered to B, A and A's label changed to `Lead`. This is a structural change in a non-default locale.
  3. Read the current version in the second locale and in the default locale. In both, block A is at index 1 with `_label: 'Lead'`, and block B has no `_label` key. A's localized text in the default locale is unchanged.
  4. Read the version recorded in step 1: A is at index 0 with `_label: 'Intro'`.
  5. Update with a full document in which A keeps its `_id` and `_label` is omitted. Read the current version: A has no `_label` key. Read the version from step 2: A still has `_label: 'Lead'`.
  6. Update with A carrying `_label: '  '`. Read: no `_label` key. Update with an 81-character label: the write is rejected with `ERR_VALIDATION`, `details.reason` `invalid_document_fields`, and an issue whose `message` is `blockLabel.tooLong` and whose `field` is A's item path.

- [ ] **Step 2: Run on PostgreSQL**

Run, from `packages/db-postgres`: `pnpm vitest run --mode=integration <the conformance test file>`
Expected: PASS.

- [ ] **Step 3: Run on MySQL**

Run, from `packages/db-mysql`: `pnpm vitest run --mode=integration <the conformance test file>`
Expected: PASS.

- [ ] **Step 4: Commit**: `test(db): covered block labels through the lifecycle on both engines`

---

### Task 7: Content boundaries

**Files:**
- Test only: the test files beside `packages/core/src/services/build-search-document.ts` and `document-to-markdown.ts`; `packages/core/src/storage/collection-fingerprint.test.node.ts`

These walkers read a block's schema fields, so no code change is expected. The tests pin the anti-goal.

- [ ] **Step 1: Write the tests.** Give one block the label `Zzyzx-label-probe`. Assert that the search document's body, the Markdown export and the collection fingerprint are identical with and without the label, and that neither output contains the probe string.

- [ ] **Step 2: Run**

Run: `pnpm --filter @byline/core test`
Expected: PASS. If any fails, that walker is copying unknown keys; make it skip `_label` and note the change in the handoff.

- [ ] **Step 3: Commit**: `test(core): pinned block labels out of search, markdown and the fingerprint`

---

### Task 8: Admin header and rename

**Files:**
- Modify: `packages/admin/src/fields/blocks/blocks-field.tsx:240-296`, `packages/admin/src/fields/sortable-item.tsx`, `packages/admin/src/fields/draggable-context-menu.tsx`, their CSS modules
- Create: `packages/admin/src/fields/blocks/block-label.ts`, `block-label.test.node.ts`, `blocks-field-label.test.tsx`
- Modify: `packages/admin/src/lib/translate-validation-error.ts`
- Modify: all eight files in `packages/i18n/src/admin/`
- Modify: `packages/admin/src/forms/form-assistant.test.tsx`

**Interfaces:**
- Consumes: `BlockSetLabelPatch` from Task 5; `BLOCK_LABEL_MAX_LENGTH`, `BLOCK_LABEL_ERROR_CODES`, `cleanBlockLabel` and `blockLabelIssue` from `@byline/core` (Task 1).
- Produces: `SortableItem` and `StaticItem` accept three optional props: `secondaryLabel?: ReactNode`, `labelError?: string` and `onRename?: (input: string) => BlockLabelErrorCode | undefined`. Array fields pass none and render as today.

Behaviour:
- **Header text.** When the block has `_label`, `label` is the editor's label and `secondaryLabel` is the block type's label, rendered muted after it. Without `_label`, `label` is the block type's label and there is no secondary text, exactly as today.
- **Rename.** The context menu gains "Rename" above "Remove" when `onRename` is provided. Choosing it replaces the label with a focused text input holding the current label. The input has **no** DOM `maxLength`: a pasted 80-character label with surrounding spaces is valid after trimming, and `maxLength` would silently cut it.
- **Commit.** Enter or blur calls `onRename(input)` once: a blur that follows Enter must not commit a second time. Escape cancels and restores the previous text. A blank value clears the label. An unchanged value does nothing.
- **One rule.** `onRename` applies `blockLabelIssue` to the input. When it returns a code, nothing is written, the input stays open with the editor's text intact, and the translated message shows beside it. When it returns `undefined`, the input closes.
- **Writing.** A commit reads the current array with `getFieldValue(path)`, finds the block by `_id`, and writes that live item with `_label` set or removed. It must not write from the widget's render-time snapshot, which would discard an unsaved edit to one of the block's fields. It updates the form store with `setFieldStore`, updates the local `items` state, and appends `{ kind: 'block.setLabel', path, blockId, label }`.
- **Server-side error.** The header reads `useFieldError(arrayElementPath)`. When the message is a block-label code, it passes the translated text as `labelError`, shown beside the label and, when the input is open, beside the input. This is how an error from a save reaches the control.
- **Read-only.** A read-only blocks field passes no `onRename`.
- **Drag isolation.** The grip stays the only drag handle. The input stops pointer and key events from reaching the sortable listeners and the collapse toggle, so typing a space or selecting text does not start a drag or collapse the block.
- **Translation.** Add to `VALIDATION_CODE_KEYS`: `'blockLabel.tooLong': 'validation.blockLabel.tooLong'` and `'blockLabel.invalid': 'validation.blockLabel.invalid'`. `translateValidationError` takes only `t` and a message today; extend it with an optional values argument so that `validation.blockLabel.tooLong` receives `{ max: BLOCK_LABEL_MAX_LENGTH }`.
- **New keys, in every locale:** `fields.blocks.rename` ("Rename"), `fields.blocks.labelInputAriaLabel` ("Block label"), `fields.blocks.labelPlaceholder` ("Label this block"), `validation.blockLabel.tooLong` ("A block label must be at most {max, number} characters."), `validation.blockLabel.invalid` ("A block label must be text."). Non-English locales get a translation, not the English text.

- [ ] **Step 1: Write the failing unit test** for the pure function in `block-label.ts`:

```ts
/** The outcome of a rename commit against the live item. */
export function renameBlock(
  path: string,
  item: { _id: string; _type: string; _label?: string } & Record<string, unknown>,
  input: string
):
  | { kind: 'unchanged' }
  | { kind: 'invalid'; code: BlockLabelErrorCode }
  | { kind: 'renamed'; item: Record<string, unknown>; patch: BlockSetLabelPatch }

expect(renameBlock('content', { _id: 'a', _type: 'q', text: 'kept' }, ' Intro ')).toEqual({
  kind: 'renamed',
  item: { _id: 'a', _type: 'q', text: 'kept', _label: 'Intro' },
  patch: { kind: 'block.setLabel', path: 'content', blockId: 'a', label: 'Intro' },
})
expect(renameBlock('content', { _id: 'a', _type: 'q', _label: 'Intro' }, '  ')).toEqual({
  kind: 'renamed',
  item: { _id: 'a', _type: 'q' },
  patch: { kind: 'block.setLabel', path: 'content', blockId: 'a', label: null },
})
expect(renameBlock('content', { _id: 'a', _type: 'q', _label: 'Intro' }, 'Intro')).toEqual({ kind: 'unchanged' })
expect(renameBlock('content', { _id: 'a', _type: 'q' }, '')).toEqual({ kind: 'unchanged' })
expect(renameBlock('content', { _id: 'a', _type: 'q' }, `  ${'x'.repeat(80)}  `).kind).toBe('renamed')
expect(renameBlock('content', { _id: 'a', _type: 'q' }, 'x'.repeat(81))).toEqual({
  kind: 'invalid',
  code: 'blockLabel.tooLong',
})
```

- [ ] **Step 2: Write the failing widget tests** in `blocks-field-label.test.tsx`, a jsdom test. Mount a `blocks` field inside the real form provider, reusing the harness of `field-dom-ids.test.tsx`; do not build a new fixture. Keep these to the behaviours a unit test cannot establish:
  1. **Unsaved child value survives a rename.** Type into one of the block's text fields, rename the block, then read the form store and the patch list: the block item has both the typed value and `_label`, and the patches contain the field edit and exactly one `block.setLabel`.
  2. **Enter then blur commits once.** Press Enter in the input and let focus leave: exactly one `block.setLabel` patch.
  3. **Escape cancels.** Type, press Escape: no patch, and the header shows the previous label.
  4. **Over-long input stays open.** Enter 81 characters and press Enter: no patch, the input still holds the 81 characters, and the translated `validation.blockLabel.tooLong` message is in the document.
  5. **Server error reaches the control.** Set a form error on the block's item path with message `blockLabel.tooLong`: the translated message renders in the block header.

- [ ] **Step 3: Extend `form-assistant.test.tsx`**, which already mounts the assistant against a live form: with the assistant's tree expanded, rename a block without saving and assert that the tree node for that block shows the new label. This proves the tree reads the live store. If that file cannot reach a blocks field without a new fixture, put the assertion in `blocks-field-label.test.tsx` by calling the assistant's target listing on the live form values after the rename, and say so in the handoff.

- [ ] **Step 4: Run and confirm failure**

Run: `pnpm --filter @byline/core build && pnpm --filter @byline/admin test`
Expected: the new tests FAIL.

- [ ] **Step 5: Implement** `renameBlock`, the header, the menu item, the inline input, the error display, the translator change, the styles and the locale strings.

- [ ] **Step 6: Run and confirm pass**

Run: `pnpm --filter @byline/admin test && pnpm typecheck && pnpm lint`
Expected: all exit 0. `pnpm lint` writes fixes; include any it makes.

- [ ] **Step 7: Commit**: `feat(admin): added editable labels to block headers`

---

### Task 9: AI assistant tree

**Files:**
- Modify: `packages/ai/src/assist/types.ts:78`, `packages/ai/src/assist/targets.ts:118-137`, `packages/ai/src/assistant/scope.ts:44-60`, `packages/ai/src/assistant/scope-tree.tsx:94`, `packages/ai/src/assistant/assistant.css`
- Test: `packages/ai/src/assist/targets.test.node.ts`, `packages/ai/src/assistant/scope.test.node.ts`, and the test file that covers the assembled model request (`context.test.node.ts` or `execute.test.node.ts`, whichever builds the request)

**Interfaces:**
- Produces: a trail step is `{ path: string; label: string; detail?: string }`. The scope tree's group node gains the same optional `detail`.
- Behaviour: for a block whose `_label` is a non-blank string, the step's `label` is the editor's label in full and `detail` is the block type's label. Neither passes through `truncate`: `TRAIL_LABEL_MAX` is 60 and a label may be 80 characters, so truncating the pair would drop the block type for a valid label. For a block without a label, `label` is `itemLabel(...)` as today and there is no `detail`. Array items are unchanged.
- The tree renders `label` followed by `detail` in muted text. The label may be shortened visually with a CSS ellipsis, and the node carries a `title` attribute holding the full `label · detail` pair.

- [ ] **Step 1: Write the failing tests.**
  - `targets`: a block `{ _id, _type: 'quote', _label: 'Zzyzx-label-probe', text: 'Hello' }` yields a trail step with `label: 'Zzyzx-label-probe'` and `detail: 'Quote Block'`; the same block without `_label` yields `label: 'Quote Block: Hello'` and no `detail`.
  - Long label: with `_label: 'x'.repeat(80)`, the step's `label` is the full 80 characters and `detail` is `Quote Block`.
  - `scope`: the group node built from that step carries `detail: 'Quote Block'`.
  - Model request: build the request for a document containing the probe-labelled block, with one of its fields selected, and assert that `JSON.stringify(request)` does not contain `Zzyzx-label-probe`.

- [ ] **Step 2: Run and confirm failure**

Run: `pnpm --filter @byline/ai test`
Expected: the `targets` and `scope` tests FAIL. The model-request test is expected to PASS already, because trail labels are used only by the scope tree. If it fails, the request is carrying trail labels and that must be fixed in this task.

- [ ] **Step 3: Implement** the type change, the label choice in `targets.ts`, the node field in `scope.ts` and the rendering in `scope-tree.tsx`.

- [ ] **Step 4: Run and confirm pass**

Run: `pnpm --filter @byline/ai test && pnpm typecheck`
Expected: all exit 0.

- [ ] **Step 5: Commit**: `feat(ai): showed block labels in the assistant tree`

---

### Task 10: Documentation and browser check

**Files:**
- Modify: `docs/04-collections/02-blocks.md`, `docs/03-architecture/01-document-storage.md`, the document that lists patch kinds (find it with `grep -rn "array.updateItem" docs`), `docs/10-api-reference/03-fields.md`

Use the `writing-docs` skill.

- [ ] **Step 1: Document.**
  - `02-blocks.md`: a section "Editorial labels" covering what a label is for, how an editor sets it, the 80-character rule, that it is versioned and shared by all content locales, and that `_label` is visible on public reads.
  - The same section states the write rules in the spec's §8 words: a full-document write that supplies a block with an existing `_id` and omits `_label` saves a version in which that block has no label; a read, change and write-back that keeps `_label` keeps the label; an admin save that does not touch the label keeps it; `block.setLabel` with `null` clears it.
  - `01-document-storage.md`: the `store_meta` `meta` column now holds `{ label }` for a labelled block.
  - Patch reference: `block.setLabel`, and that it is the first `block.*` kind the admin emits.
  - `03-fields.md`: `_label?: string` in the block value shape.
  - `02-blocks.md`, an admonition titled "Upgrading a block that already has a `_label` field": the name is now reserved on blocks and the server will not start with it. Before upgrading, on the release you are running: add a new field to the block under another name, copy each document's value into it with a script that reads and writes through `@byline/client`, publish as needed, and remove the `_label` field from the schema. Then upgrade. State that fields named `_label` inside a group or an array are not affected.
  - Add a changeset for the lockstep packages that carries the same upgrade note in one sentence and links to the section.

- [ ] **Step 2: Check the documentation**

Run: `pnpm docs:check && git diff --check`
Expected: both pass.

- [ ] **Step 3: Browser check, by hand.** The running dev server registers schemas at boot, so restart it or use a production build on a second port. Record what you observed for each line:
  1. Rename a block from the ⋯ menu; the header shows the label, then the block type in muted text. Collapse the block; both remain.
  2. Reorder the labelled block, save, reload: the label is on the same block in its new position.
  3. Open the AI Assistant and expand the tree: it shows the label and block type for that block. Rename the block again without saving: the open tree updates. Give a block an 80-character label: the block type is still shown, and hovering shows the full pair.
  4. Add a new block, rename it before saving, save: no error, and the label persists after reload.
  5. Switch to a second content locale, reorder the blocks, save, reload in both locales: the label is unchanged and on the same block.
  6. Clear the label by renaming to blank, save, reload: the header shows only the block type. Open the earlier version in history: it shows the label.
  7. A read-only blocks field shows labels and no Rename action.
  8. Typing a space in the rename input does not collapse the block or start a drag.
  9. Paste a label of 80 characters with a space either side: it is accepted. Type 81 characters and press Enter: the input stays open with the text and shows the translated message. Switch the admin interface to another language and repeat: the message is translated.
  10. Edit a field inside a block, rename the block, then save for the first time: both the field edit and the label persist.

- [ ] **Step 4: Run the gates**

Run: `pnpm lint && pnpm typecheck && pnpm knip && pnpm knip:exports && pnpm byline:generate:check && pnpm test`
Expected: all exit 0.

- [ ] **Step 5: Commit**: `docs: documented editorial block labels`

---

## Proposed implementation checkpoints

| Checkpoint | Tasks | What a reviewer can verify alone |
| --- | --- | --- |
| L2 | 1, 2 | Core carries, types and validates the label and reserves the name; no adapter involved |
| L3 | 3, 4 | Both engines persist it; storage round trip, reorder and history |
| L4 | 5, 6, 7 | Patch, merges, defaults, host validator; lifecycle acceptance on both engines; content boundaries |
| L5 | 8, 9, 10 | Admin, AI tree, docs, browser check |
