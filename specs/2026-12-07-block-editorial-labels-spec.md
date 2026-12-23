---
title: "Editorial block labels — specification"
path: "block-editorial-labels-spec"
summary: "Let an editor give each block in a blocks field a short label, stored as block metadata and shown in the block header and the AI assistant tree."
---

# Editorial block labels — specification

Companions:

- [Blocks](../docs/04-collections/02-blocks.md)
- [Document storage](../docs/03-architecture/01-document-storage.md)
- [Path grammar](../docs/03-architecture/04-path-grammar.md)
- [Default blocks specification](./2026-12-07-blocks-field-default-value-spec.md), the independent feature that ships first.

**Current status — 2026-12-24:** Implemented and released in 7.1.0. See [blocks](../docs/04-collections/02-blocks.md#editorial-labels).

Tony approved this design for planning on 7 December 2026. Section 5 records the choices he made.

## 1. Intent

A blocks field shows each block under its block type's label, such as "Richtext Block" or "Photo Block". A document with six rich text blocks therefore shows six identical headers when the blocks are collapsed, and the AI assistant's tree repeats the same names. An editor who wants to reorder the page has to expand blocks to find out which is which.

An editor should be able to label a block, for example "Intro", "Lead Photo" or "Closing Remarks". The label is a visual cue in the admin. It is not content.

## 2. Goals, non-goals and anti-goals

Goals:

- An editor can set, change and clear a label on any block, in any blocks field, with no schema change in the host application.
- The label shows in the block header, expanded or collapsed, and in the AI assistant's tree.
- The label follows the block when it is reordered, and belongs to the document version it was saved in.

Non-goals:

- Labels on `array` items. Array items use the same storage, so this can follow later.
- Translated labels. There is one label per block, shared by every content locale.
- Front-end use. Nothing in delivery, search or Markdown export reads the label.
- Other block metadata that the `meta` column's comment mentions, such as an icon or a persisted collapsed state.

Anti-goals:

- A label that behaves like content: one that is indexed for search, exported to Markdown, sent to the AI assistant as text to translate or rewrite, or that changes the collection fingerprint.
- A label that is lost or moves to a different block when blocks are reordered, or when a single locale is saved.

## 3. How it works today

- Each block and array item writes one row to `byline_store_meta`, carrying its durable `item_id`. The table has a `meta` JSON column in both the PostgreSQL and MySQL schemas, intended for attributes such as a label. `storage-flatten.ts` always writes `meta: null` (`packages/core/src/storage/storage-flatten.ts:163`).
- Both adapters select `meta` when reading (`storage-queries.ts`, about line 2079 in PostgreSQL and 2167 in MySQL), but the payload is dropped before it can reach a document. The insert builders omit it from the row (`storage-insert.ts`, about line 59 in each adapter). `reconstructStoredFields` discards it when it turns meta rows into flattened values (`packages/core/src/storage/storage-reconstruct.ts:126`). The unified-row path has no payload column (`storage-row-types.ts:167`, `storage-restore.ts:624`). `storage-restore.ts` uses only `item_id` and the block type, to set `_id` and `_type` (about line 390).
- Meta rows belong to a document version and are stored once for all locales (`locale: 'all'`).
- The block header takes its text from the block definition: `subField.label ?? _type` (`packages/admin/src/fields/blocks/blocks-field.tsx:251`), rendered by `SortableItem` or `StaticItem`.
- The AI assistant's tree takes the block definition's label and appends the item's first non-empty text value (`itemLabel`, defined at `packages/ai/src/assist/targets.ts:65` and called at line 135).
- Core defines the block patch kinds `block.add`, `block.move`, `block.remove` and `block.updateField`, addressed by the field path and the block's `_id` (`packages/core/src/patches/patch-types.ts`). The admin does not emit them. Its blocks field emits `array.move`, `array.insert` and `array.remove` (`packages/admin/src/fields/blocks/blocks-field.tsx:150`), and edits inside a block are `field.set` patches. Only tests reach `applyBlockPatch` today.
- A save in a single content locale that changes structure goes through `mergeWriteLocale`, which rebuilds each block from `_id`, `_type` and its schema fields (`packages/core/src/services/document-lifecycle/merge-write-locale.ts:49`). `mergeLocaleData` serves copy-to-locale only.
- Generated types and the Zod builder declare `_id` and `_type` on every block (`packages/core/src/codegen/index.ts:465`, `packages/core/src/schemas/zod/builder.ts:235`).

## 4. Approaches

1. **Reserved `_label` key stored in the `meta` column (chosen).** Every block type gets the feature with no host schema change and no database migration. The label stays out of the block's fields, so content walkers ignore it by construction. The cost is that core's flatten, restore, patch and type-generation code must learn one more reserved key.
2. **A real text field per block, named by a `useAsLabel` option on the block definition.** This needs almost no core work. It was rejected because every block in every host application would need an extra field, and that field would be content: present in the read shape, eligible for localisation, and visible to search and export.
3. **Labels kept outside the document, keyed by block id, for example in an admin preferences table.** This avoids touching the document shape. It was rejected because labels would not be versioned with the content they describe, and would need their own storage, cleanup and permission rules.

## 5. Decided

1. **A dedicated patch kind.** `block.setLabel` carries the blocks field path, the block's `_id` and the label, or `null` to clear it. `block.updateField` is not reused, because its `fieldPath` is validated against the block's schema fields. The decision was confirmed after the review found that the admin emits no `block.*` patches (§3). The operation means "rename one block by its durable id without changing its content fields", and `block.setLabel` becomes the first `block.*` kind the admin emits.
2. **Label changes are versioned.** A rename marks the form dirty and is saved with the next version, like any other edit. Earlier versions keep the label they were saved with.
3. **`_label` appears on reads as an optional key, including public reads.** It is treated like `_id`: one read shape and one generated type, with no stripping by read mode. Editors' labels are therefore visible in public JSON. The documentation must say so.
4. **Blocks only.** Array items are out of scope.
5. **Header layout.** The label leads and the block type's label follows as muted secondary text. An unlabelled block looks as it does today.

6. **Full-document writes are authoritative.** See §8.

```
⠿  ▸  Intro            Richtext Block        ⋯
⠿  ▸  Lead Photo       Photo Block           ⋯
⠿  ▸  Richtext Block                         ⋯
```

## 6. Design

### 6.1 Data shape

A block item may carry `_label?: string` beside `_id` and `_type`. The stored form is `{ "label": "Intro" }` in the meta row's `meta` column, and `null` when there is no label.

Normalisation happens in the lifecycle before storage: the label is trimmed first, a blank result clears the label, and a trimmed label longer than 80 characters fails validation with a stable error code that the admin shows beside the input. A label that is not a string also fails. An unlabelled block has no `_label` key on reads. It is never an empty string or `null`.

### 6.2 Storage

- `storage-flatten.ts` reads `_label` off a block item with `_id` and `_type`, so that it is not treated as field data, and writes it into the meta row's `meta` payload.
- `storage-restore.ts` sets `_label` on the item when the meta row's payload has a non-empty string `label`. It ignores any other key in the payload.
- Both adapters' insert builders must add the payload to the meta row. Only `null` has ever been written, so the integration tests must prove that the JSON value round-trips on both engines.
- `reconstructStoredFields` must carry the payload through to the flattened meta value, and the unified-row type and its restore branch must gain the payload column.
- No migration is needed in either adapter.

### 6.3 Patches

```ts
export interface BlockSetLabelPatch extends BasePatch {
  kind: 'block.setLabel'
  path: PatchPath
  blockId: string
  label: string | null
}
```

`applyBlockPatch` finds the block by id, as `block.updateField` does, and throws if it is missing. It sets `_label`, or deletes the key when the label is `null` or empty after trimming.

A block added in the current session exists server-side only once its `array.insert` patch has been applied. Patches apply in the order they were appended, and the inserted item carries its `_id`, so a `block.setLabel` appended after the insert finds the block. The admin does not fold the label into the queued insert. The host's patch-input validator currently rejects patch kinds it does not recognise before they reach core. It must accept `block.setLabel` as part of this change. A test covers insert, rename and save in one session through that validator.

### 6.4 Types and validation

- The code generator and the Zod builder add an optional `_label` string to every block type. The inferred types in `packages/core/src/@types` must match, because `collection-types.contract.ts` compares generated types with inference exactly.
- Document field validation accepts `_label` on block items and applies the rules in §6.1.
- `_label` is not a schema field. It does not appear in declaration paths, the path grammar or the collection fingerprint.
- `_label` is reserved as the name of a field declared directly on a block. `validateCollections` rejects such a field at boot with a message that names the collection, the block and the fix. A field of that name inside a group or an array is unaffected. The documentation carries an upgrade note for a host that already has one.

### 6.5 Lifecycle

- **Single-locale saves.** `mergeWriteLocale` must copy `_label` from the incoming item when it rebuilds a block, as it does `_id` and `_type`. Without this, a rename and reorder saved in one content locale would drop the label.
- **Copy to locale.** `mergeLocaleData` preserves `_id` and `_type` on the target item and must preserve `_label` in the same way.
- **Which side wins.** In both merges the incoming write is authoritative for the label, subject to the open question in §8.
- **Structural change detection.** `hasStructuralChanges` only selects the merge strategy (`persistence.ts:168`), and meta rows are flattened again on every write. A label-only edit is therefore saved as a new version without any change to that function.
- **Duplicated documents.** Duplicating a document strips each block's `_id` (`document-lifecycle/internals.ts:290`), so the copy's blocks receive fresh ids. It keeps `_label`, because the label describes the block's purpose and the copy has the same blocks.
- **Defaults and inserted blocks.** An explicit default item (see the default blocks specification) and a `block.add` patch's `initialValue` may carry `_label`. The default-item check that the default blocks feature introduces, `checkBlocksDefault`, rejects keys a block does not declare. It must accept `_label` and apply the rules in §6.1.
- **Removed block types.** A block whose type is no longer registered is reported through `_unavailableBlocks`. Its label is not carried into that report.

### 6.6 Things that ignore the label

Search indexing (`build-search-document.ts`), Markdown export (`document-to-markdown.ts`) and the AI assistant's edit targets walk a block's schema fields, so they do not see `_label`. Each gets a test that proves it, because the anti-goal in §2 depends on it.

### 6.7 Admin

- The block header shows the label and the block type as in §5. `SortableItem` and `StaticItem` already accept a `ReactNode` label, so the blocks field composes the two parts.
- The header's context menu gains "Rename", next to add-below and remove. Choosing it turns the label into an inline text input. Enter or blur commits, and Escape cancels. Committing an empty value clears the label. The input applies the same rule as every other write (§6.1), with no separate length cap of its own: an over-long label keeps the input open, with the editor's text intact and the translated message beside it.
- Committing updates the form store, so that the header re-renders, and appends a `block.setLabel` patch.
- A read-only blocks field shows labels and offers no rename.
- New admin strings are added to every bundled locale.

### 6.8 AI assistant tree

For a block with a label, the tree node shows the label followed by the block type's label, matching the header. The two are separate parts of the node, so a long label never pushes the block type out; the label may be shortened visually as long as the full pair stays available. For a block without one, it keeps today's behaviour, including the derived text snippet. The label is display text only. It is not sent to the model as content, and it is not an edit target.

## 7. Compatibility

- Adding an optional `_label` to generated block types is additive for readers. Host code that builds block items for writes is unaffected, because the key is optional.
- `block.setLabel` is a new patch kind. Patch kinds are a compatibility contract, so the change is documented with the patch reference.
- Existing documents have `meta: null` on every row and restore unchanged.

## 8. Writes that omit the label (decided)

A full-document write through `@byline/client`, the importer or host code is authoritative for the label. Two approaches were considered.

- **The write is authoritative (chosen).** An omitted `_label` clears the label, exactly as an omitted optional field clears that field. Code that reads a document, changes it and writes it back keeps labels, because `_label` is on every read. Code that builds block items from scratch and reuses ids clears them. This needs no new lifecycle behaviour.
- **The label is carried forward by `_id` (rejected).** The lifecycle would copy the label from the previous version when a write omits it, and clearing would need an explicit `_label: null`. Non-admin writers could then never clear a label by accident, at the cost of a rule that no other key in a block follows.

The resulting behaviour, which the documentation must state:

- A full-document write that supplies a block with an existing `_id` and omits `_label` saves a version in which that block has no label.
- A write that reads a document, changes it and writes it back with `_label` intact keeps the label.
- An admin save that does not touch the label keeps it, because the admin applies patches to the stored document.
- `block.setLabel` with `null` clears it.

## 9. Left to the builder

- The wording of the admin translations for the two validation codes, `blockLabel.tooLong` and `blockLabel.invalid`.
- CSS for the two-part header and the inline input, within the existing sortable item styles.
- Whether clearing a label through the patch deletes the key or sets `undefined`, provided reads never show an empty label.

## 10. Verification

- Unit tests in `packages/core`: flatten and restore round-trip with and without a label; `block.setLabel` set, change, clear and missing block; validation limits; `mergeWriteLocale` and `mergeLocaleData` preserve the label; duplication keeps it; search and Markdown walks ignore it; code generation fixture updated.
- A test in `packages/ai` that gives a block a distinctive label and asserts that the label appears in the tree and is absent from the assembled model request.
- A lifecycle test that writes a full document omitting `_label` on a previously labelled block and asserts that the new version has no label and the earlier version keeps it.
- Integration tests on both SQL adapters: a label survives a write and read; a rename followed by a reorder and save keeps the label on the same block id, both in the default locale and in a second content locale; the earlier version still returns its original label.
- A manual browser check, recorded with what was observed: rename, reorder, save and reload; confirm the header and the AI assistant tree agree; confirm version history shows the earlier label; confirm a read-only field offers no rename.
- Documentation: the blocks guide, the document storage and patch references, and the read-shape note that `_label` is visible on public reads.
