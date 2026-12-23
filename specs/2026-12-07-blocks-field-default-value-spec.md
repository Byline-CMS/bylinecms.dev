---
title: "Default blocks for a blocks field — specification"
path: "blocks-field-default-value-spec"
summary: "Let a blocks field declare a defaultValue so that new documents created in the admin start with a chosen list of blocks."
---

# Default blocks for a blocks field — specification

Companions:

- [Blocks](../docs/04-collections/02-blocks.md)
- [Fields](../docs/04-collections/01-fields.md)
- [Editorial block labels specification](./2026-12-07-block-editorial-labels-spec.md), the independent follow-up feature.

**Current status — 2026-12-24:** Implemented and released in 7.1.0.

This is a short design for a small change. Tony approved it on 7 December 2026.

## 1. Intent

Some blocks need no authored input. A "recent news" block, for example, only signals the front end to render a list that it populates itself. A site that wants such blocks in a sidebar on every new document currently relies on each editor remembering to add them.

A blocks field should be able to declare the blocks a new document starts with. The motivating case is a `sidebar` blocks field that should start with two input-free blocks, in a fixed order.

## 2. Goals, non-goals and anti-goals

Goals:

- A `blocks` field accepts `defaultValue`, typed and validated like other field defaults.
- A document created in the admin starts with those blocks, and they are saved even if the editor never opens the tab that holds the field.
- Seeded blocks behave like blocks the editor added: they can be edited, reordered, removed and targeted by the AI assistant before the first save.

Non-goals:

- Defaults for `array` fields. `buildInitialDataFromFields` deliberately skips them, and nothing here changes that.
- Applying defaults to documents created through `@byline/client`, the importer or seeds. No field default applies there today, and this change keeps blocks consistent with that.
- Backfilling existing documents.

Anti-goal:

- Blocks that reappear after an editor removes them. The default seeds a new document once. After that the field's value belongs to the editor.

## 3. How it works today

- `BlocksField` declares no `defaultValue` (`packages/core/src/@types/field-types.ts:461`).
- `buildInitialDataFromFields` resolves `defaultValue` on any field without checking its type (`packages/core/src/defaults/default-values.ts:44`). The collection create route and the empty singleton route both call it.
- The admin form seeds its store from the route's `initialData` (`packages/admin/src/forms/form-context.tsx:332`), and the create handler submits the whole store. A value present in `initialData` therefore reaches the first save untouched.
- The blocks widget renders from the store value. For an item without `_id` it invents a display-only id (`packages/admin/src/fields/blocks/blocks-field.tsx:120`).
- The AI assistant's target walk skips any block whose `_id` is not a string (`packages/ai/src/assist/targets.ts:119`).

## 4. Approaches

1. **Schema `defaultValue`, normalised in core (chosen).** The field declares the default. `buildInitialDataFromFields` turns it into complete block items with fresh ids. The admin needs no new code path, because it already consumes `initialData`.
2. **Seed in the blocks widget.** The widget would insert defaults when it mounts in create mode. This fails the main goal: a field on an unopened tab never mounts, so its defaults would not be saved.
3. **Front-end fallback when the field is empty.** The front end would render the default blocks whenever the sidebar has none. An editor could then never choose an empty sidebar, and the admin would not show what the page renders.

## 5. Design

### 5.1 Declaration

```ts
{
  name: 'sidebar',
  type: 'blocks',
  optional: true,
  blocks: [AttachmentsBlock, RecentNewsBlock, RecentStoriesBlock],
  defaultValue: [RecentStoriesBlock, RecentNewsBlock],
}
```

`BlocksField` gains `defaultValue?: DefaultValue<BlockDefaultItem[]>`. An item takes one of two forms, and one list may mix them:

- **A block definition**, as in the example. This is the usual form. It mirrors the `blocks` list, cannot be mistyped, and follows a renamed `blockType`. It seeds the block with its own field defaults.
- **An explicit item**, `{ _type: 'recentNewsBlock', heading: 'Latest' }`, for a default that pre-fills some of the block's fields.

Core tells the two apart by shape, and `_type` takes precedence: an object with a string `_type` is an explicit item, even if the block declares content fields named `blockType` and `fields`. Otherwise an object with `blockType` and `fields` is a block definition. The function form receives the usual `DefaultValueContext` and returns the same list.

### 5.2 Normalisation

When `buildInitialDataFromFields` resolves a default for a `blocks` field, it normalises each item:

- It converts a block definition into `{ _type: definition.blockType }`. No definition object reaches `initialData`, which must stay serialisable.
- It assigns a fresh `_id` from `ctx.uuid`, falling back to the same UUID v7 generator that `storage-flatten.ts` uses. An `_id` written in the declaration is always replaced, because a static id would be shared by every document.
- It looks the block type up in the field's `blocks` list, for both declaration forms, and takes field defaults from that registered block.
- It evaluates a field's default only when the item omits that field. An explicit `heading: 'Latest'` therefore wins and its default function, if any, never runs.
- When it evaluates the defaults of omitted fields, `ctx.data` includes the item's explicit values. A default function that reads `data.heading` sees `'Latest'`.
- It gives identity to composite content that an explicit item supplies. A blocks list supplied for a nested blocks field is normalised by these same rules, and each item supplied for a nested array field gets a fresh `_id`. Both are reached through group fields. A hard-coded nested `_id` is replaced. Values of every other field type, rich text JSON included, are kept as written.
- It does not add the admin's empty placeholders. Stored documents already omit unset optional fields, so the widget handles their absence.

The same normalisation must run wherever a field default is resolved, not only in `buildInitialDataFromFields`. When an editor adds a block or an array item, the admin fills the new item's fields through `defaultScalarForField` (`packages/admin/src/fields/field-helpers.ts:55`), which calls `resolveFieldDefaultValue`. A blocks field nested inside that new item would otherwise receive raw block definitions with no `_type` or `_id`. The normalisation therefore belongs in the shared resolution path in core.

### 5.3 Validation

`validateCollections` checks a static default at boot: it must be an array, and every item's block type, whether given as a definition or as `_type`, must be one of the field's `blocks`. The boot error names the collection and the field's full declaration path, and the check covers blocks fields nested inside blocks. Blocks that an explicit item supplies for a nested blocks field are checked by the same rules. A declared default must resolve to a list: a function default that returns `undefined` is an error, and only a field that declares no default stays absent. A function default cannot be evaluated at boot. It is checked the same way when it resolves, and that error names the field only, because the shared resolver does not know the collection.

### 5.4 What does not change

Storage, patches, generated types and the blocks widget are unchanged. The builder must confirm that `defaultValue` does not enter the collection fingerprint.

## 6. Left to the builder

- The exact type of the explicit item. A union discriminated on `_type` and derived from the `blocks` tuple is preferred if it stays readable. `{ _type: string } & Record<string, unknown>` with boot validation is acceptable.
- Whether normalisation lives in `default-values.ts` or a sibling module.

## 7. Verification

- Unit tests in `packages/core` for normalisation: fresh ids per call, declared ids replaced, block field defaults applied, declared values kept, and the function form.
- A regression test that adds a parent block, and a parent array item, containing a blocks field with a default, and asserts that the nested blocks arrive normalised.
- Unit tests for boot validation: unknown `_type`, and a non-array default.
- A manual browser check, recorded with what was observed: create a document without opening the tab that holds the field, save, reload and confirm the blocks persisted in order. Before the first save, confirm the AI assistant tree lists the seeded blocks and that they can be reordered and removed.
- Documentation: the blocks and fields guides and the fields API reference.
