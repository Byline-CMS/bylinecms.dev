---
title: "Blocks"
path: "blocks"
summary: "Block architecture: defineBlock, the per-block schema/admin split (defineBlockAdmin), tailoring editors per block, blocks in type generation and storage, inline uploads with upload.location, and the reference blocks."
---

# Blocks

Companions:
- [Fields](./01-fields.md) — field types (including `code`), the schema-vs-admin split, conditional visibility, virtual fields.
- [Rich Text](./07-rich-text.md) — the Lexical adapter, `lexicalEditor()`, and per-field editor overrides.
- [Relationships](./03-relationships.md) — relation fields and populate (block fields participate identically).
- [File / Media Uploads](./06-file-media-uploads.md) — inline upload fields and `upload.location`.

## Overview

A block is a reusable, typed unit of structured content that editors compose
inside a `type: 'blocks'` field: a quote, a photo with a caption, a code
sample. You reach for a block when a field needs to hold a mix-and-match
sequence of these units rather than one fixed shape.

Read this document when you are defining a new block, tailoring one block's
editor, or wiring blocks into a collection. Like collections, blocks live on
two sides of the schema/admin split:

```ts
// apps/webapp/byline/blocks/quote-block.ts (schema — React-free, tsx-loadable)
export const QuoteBlock = defineBlock({
  blockType: 'quoteBlock',
  label: 'Quote Block',
  fields: [ /* ordinary Field[] — text, select, relation, richText, code, … */ ],
})

// apps/webapp/byline/blocks/quote-block.admin.ts (admin — may carry React)
export const QuoteBlockAdmin = defineBlockAdmin(QuoteBlock, {
  fields: { quoteText: { editor: PlainLexicalEditor } },
})
```

A collection consumes blocks through a normal field:

```ts
{ name: 'content', type: 'blocks', optional: true, blocks: [RichTextBlock, PhotoBlock, CodeBlock, QuoteBlock] }
```

Stored data is a flat array of `{ _id, _type, ...fields }` items: `_type`
discriminates the union, `_id` (UUIDv7, held in `store_meta`) is the stable
item identity that drag-reordering and the patch system key on.

Everything that works for collection fields works for block child fields:
conditional visibility (`condition(data, siblingData)`), virtual fields,
field-level hooks and validation, localization per child field, relations
(with populate), and inline upload fields.

## Key machinery

| Concern | Where |
|---|---|
| `Block` / `BlocksField` interfaces | `packages/core/src/@types/field-types.ts` |
| `defineBlock`, `BlockFieldData`, `BlockData`, `BlocksUnion` | `packages/core/src/@types/collection-types.ts` |
| `BlockAdminConfig`, `defineBlockAdmin` | `packages/core/src/@types/admin-types.ts` |
| Registration | `AdminConfig.blockAdmin` (`packages/core/src/@types/site-config.ts`) |
| Boot validation | `validateBlockAdminConfigs` in `packages/core/src/config/validate-admin-configs.ts` |
| Admin rendering | `packages/admin/src/fields/blocks/blocks-field.tsx`: each block instance renders through a synthesized `GroupField` → `FieldRenderer` per child |
| Storage | flat EAV rows; item identity (`_id`, `_type`) in `store_meta` (UUIDv7) |
| Type generation | `packages/core/src/codegen/index.ts`: structural dedup of block contracts across collections; emits `<X>BlockData` (+ `AllLocales`) discriminated on `_type`, inside `declare module '@byline/generated-types'` |
| Frontend registry | `apps/webapp/src/ui/byline/render-blocks.tsx`: exhaustive `switch (block._type)` with a `never` guard |
| Reference blocks | `apps/webapp/byline/blocks/{richtext,photo,code,quote,faq,video,video-embed}-block.ts` (+ `.admin.ts` where tailored; `faq-block.admin.ts` is the dotted schema-path reference) |

---

## Per-block admin config (`defineBlockAdmin`)

Blocks keep the collections' contract: **schema files stay React-free**; admin
config lives separately and may carry React (editor components, slot
components).

### API (`@byline/core`)

```ts
export interface BlockAdminConfig {
  blockType: string
  /** Per-field overrides, keyed by index-free schema paths relative to the block root. */
  fields?: Record<string, FieldAdminConfig>
}

export function defineBlockAdmin<B extends Block>(
  block: B,
  config: {
    fields?: Partial<
      Record<Extract<keyof BlockFieldData<B>, string> | (string & {}), FieldAdminConfig>
    >
  }
): BlockAdminConfig
```

`FieldAdminConfig` is reused unchanged (`components` slots + `editor`
override). Keys are **schema paths** relative to the block root: a top-level
field name (`quoteText`, which the type parameter autocompletes) or a dotted,
index-free path through the block's `group` / `array` structure
(`faq.answer`; see [Schema paths vs instance paths](./01-fields.md#schema-paths-vs-instance-paths)).
A schema path addresses a field *declaration*, so one entry applies to that
field in every array item. Paths never traverse a nested `blocks` field: an
inner block resolves its own registry entry wherever it renders. The
collection-level `fields{}` map speaks the same notation for non-block
nesting.

### Registration — blockType-keyed registry

```ts
// byline/admin.config.ts
blockAdmin: [QuoteBlockAdmin, PhotoBlockAdmin],
```

Registered site-wide on `AdminConfig.blockAdmin` and applied wherever the
block renders: any collection, any nesting. Rationale for a registry over
per-collection nesting:

- Blocks are cross-collection deduped units: codegen already treats the same
  block in `docs` and `pages` as one contract; a blockType-keyed registry gives
  it one admin identity to match.
- Zero path-threading: `BlocksField` resolves by `item._type` wherever it
  renders (inside tabs, groups, drag-reordered, freshly inserted).
- Per-collection variance escape hatch: define a second block with a different
  `blockType`; a per-collection override layer can be added later without
  breaking this API.

Boot validation (`validateBlockAdminConfigs`, run by `defineAdminConfig`)
walks all collections' fields collecting `blockType → Block` declaration
sites and fails on unknown blockTypes, duplicate entries, or `fields` keys
that don't resolve as schema paths within the block (an index-carrying key,
a path through a value field or a nested `blocks` field, or a leaf that
isn't declared, checked against the union of declaration sites when the
same `blockType` appears in several collections).

### How the override reaches the widget

`BlocksField` has no child-rendering machinery of its own: each block
instance renders by synthesizing a structural-group field object
(`{ type: 'group', name: blockType, fields: block.fields }`) and handing it to
`GroupField`, which loops the children through `FieldRenderer`. The admin
config rides that hand-off: `BlocksField` resolves the registry by
`item._type` and passes the entry's `fields` map as `GroupField`'s
`fieldAdmin` prop. Each structural widget then consumes the map one level at
a time: a child's exact-name entry becomes its `components`/`editor` props,
and its descendant entries are re-keyed with the prefix stripped
(`sliceFieldAdmin`, `packages/admin/src/fields/field-admin.ts`) and threaded
on through `FieldRenderer` into the child's own `GroupField`/`ArrayField`.
That is how a dotted key like `faq.answer` walks the widget tree to the
right leaf, where the existing resolution
(`editor ?? getAdminConfig().fields.richText.editor`) lets the per-block
override beat the site-wide default.

> **The three "group" concepts.** Byline has (1) the **structural `group`
> field** (`type: 'group'` in a schema: shapes stored data; rendered by
> `packages/admin/src/fields/group/group-field.tsx`), (2) the **admin layout
> group primitive** (`groups:` in `CollectionAdminConfig`: pure visual
> clustering of top-level fields; rendered by the presentation layer), and
> (3) the **synthesized GroupField inside `BlocksField`** described above.
> The `fieldAdmin` prop lands on the structural widget because blocks render
> *through* it; plain schema `group` and `array` fields receive the same prop
> from the collection admin config's `fields{}` map (sliced per level by
> `FormRenderer` → `FieldRenderer`), so dotted keys work identically inside
> and outside blocks.

### Arrays inside blocks — structural editing and sorting

An `array` field renders its title, add-row, and per-item add-below / remove
controls at **every** nesting depth: structural editing never depends on
sortability. Drag-reordering is governed by a `disableSorting` flag threaded
through the structural widgets: `BlocksField` passes `false` on its
synthesized group, so arrays anywhere inside a block (directly or via a
`group`) are fully drag-sortable, safe because each `DraggableSortable` is
an independent dnd-kit `DndContext` with grip-scoped listeners, so an inner
array's drags can't leak into the block-level context. Arrays inside plain
top-level groups and arrays nested inside another array's items keep the
conservative drag-free default (add/remove still available; grip-less items
render through `StaticItem`, the non-dnd sibling of `SortableItem`).
Verify add, fill, save, keyboard drag-reorder, and remove by hand against the
reference FAQBlock, reloading after each saved change. The former automated
browser suite has been removed; see [Browser verification](../13-testing.md#browser-verification).

### What block admin config never touches

`defineBlock` / `BlockData` / serialization / codegen / storage / zod: admin
config never enters the schema graph. Adding or changing a block's admin
entry changes no generated type and no stored byte.

---

## Tailoring editors per block

The worked pattern for giving one block's richText field its own editor
(reference implementations: `apps/webapp/byline/blocks/photo-block{.ts,.admin.ts}`
and `quote-block{.ts,.admin.ts}`):

- **Settings half (schema)** — build an `EditorConfig` from
  `structuredClone(defaultEditorConfig)` (imported from
  `@byline/richtext-lexical/server`, the data-only subpath) and bake it into
  the block field's `editorConfig`. JSON-safe: toolbar toggles, placeholder,
  markdown behavior.
- **Extension half (admin)** — build the editor component inline with
  `lexicalEditor((c) => …removals…)` from `@byline/richtext-lexical/config`
  in the block's `.admin.ts`, registered via `defineBlockAdmin`. React-safe:
  which node extensions (Insert-menu items, links, floating UI) survive.

The two reference blocks deliberately differ: PhotoBlock's caption keeps
`Link`/`AutoLink` (photo credits carry links); QuoteBlock's quotation removes
them. Both replace the site-wide editor for that one field while every other
richText field keeps it.

FAQBlock (`faq-block{.ts,.admin.ts}`) extends the same pattern to a **nested**
field: its answer editor's settings half is baked into the `answer` field
inside the block's `faq` array, and the extension half is registered with the
dotted schema-path key `faq.answer`, one entry that applies to the answer
field of every FAQ item.

---

## Default blocks

A `blocks` field can declare `defaultValue`: the blocks a new document starts
with, in order. You reach for it when every new document should carry the same
blocks, and most often for blocks that need no authored input. A block that
tells the frontend to render a list of recent items is one example.

```ts
{
  name: 'sidebar',
  type: 'blocks',
  optional: true,
  blocks: [AttachmentsBlock, RecentNewsBlock, RecentStoriesBlock],
  defaultValue: [RecentStoriesBlock, RecentNewsBlock],
}
```

Each entry of `defaultValue` takes one of two forms, and one list may mix them:

| Form | Example | Effect |
| --- | --- | --- |
| A block definition | `RecentNewsBlock` | Seeds the block with its own field defaults. |
| An explicit item | `{ _type: 'recentNewsBlock', heading: 'Latest' }` | Seeds the block and sets the fields you name. |

An object with a string `_type` is always read as an explicit item. `defaultValue`
also accepts a function that returns the same list. The function receives the
context described in
[Default values](../10-api-reference/03-fields.md#default-values).

**What Byline does with the default.** When Byline's admin user interface opens
the create form, Byline resolves the default into complete block items:

- Each block receives a fresh `_id`, so an editor can edit, reorder and remove a
  seeded block before the first save. An `_id` written in the declaration is
  replaced.
- A field that an entry does not set takes that block's own `defaultValue`, when
  the field declares one. A field that an entry does set keeps the value you
  wrote, and its default is not evaluated.
- An explicit item may set a nested `blocks` or `array` field. Byline gives
  each nested block and each nested array item a fresh `_id` in the same way,
  including inside a `group` field.
- The blocks are part of the form's initial data. They are saved with the
  document even if the editor never opens the tab that holds the field.

The same resolution runs when an editor adds a block or an array item that
contains a `blocks` field with a default.

**Validation.** At server start, `validateCollections` rejects a static default
that is not an array, that names a block type missing from the field's `blocks`
list, or that sets a field the block does not declare. The error names the
collection and the field's declaration path. A function default cannot be
checked at start-up. Byline applies the same checks when the function resolves,
and that error names the field only. A function default must return a list:
returning `undefined` is an error.

**Where the default does not apply.**

- The default seeds a document once. After that the field belongs to the editor:
  a removed block does not come back.
- Documents created through `@byline/client`, the document importer or a seed
  script do not receive it. No field's `defaultValue` applies on those paths.
- Existing documents are not changed.
- `array` fields have no equivalent. `defaultValue` on an `array` field is not
  supported.

---

## Editorial labels

An editorial label is a short name that an editor gives to one block in a
document, such as "Intro" or "Lead photo". It helps editors find a block in a
long list. Byline's admin user interface shows the label in the block's header,
and the AI assistant shows it in its list of fields. The label is not content:
you do not declare it in the schema, and your frontend has no reason to render
it.

**How an editor sets a label.** Each block's menu in the blocks field has a
**Rename** action. It opens a text input in the block's header. Enter or
leaving the input saves the label to the form, and Escape cancels. Saving an
empty input removes the label. A labelled block shows the label followed by the
block type in muted text, whether the block is expanded or collapsed. A block
without a label shows the block type, as before. A read-only blocks field shows
labels and has no **Rename** action.

**Rules.**

- A label is plain text of at most 80 characters, counted after leading and
  trailing spaces are removed. Byline stores the trimmed text.
- A block has one label, shared by every content locale. It is not translated.
- The label is saved with the document version. An earlier version keeps the
  label it had, and restoring that version restores it.
- The label belongs to the block's `_id`. It stays with the block when the
  block moves, including when an editor reorders blocks while working in a
  second content locale.
- Duplicating a document copies the labels. Copying content from one locale to
  another leaves them unchanged.

**The value shape.** A labelled block carries a `_label` property beside `_id`
and `_type`. An unlabelled block has no `_label` property.

```ts
{
  _id: '0198c0de-0000-7000-8000-000000000001',
  _type: 'quoteBlock',
  _label: 'Intro',
  quote: 'Structured content, composed by editors.',
}
```

The generated block types include `_label?: string`. `_label` is returned by
every read, including public reads through `@byline/client`. Do not put
anything in a label that must stay private. Byline keeps labels out of the
search index, the Markdown export and the text sent to an AI model.

**Writing labels from code.** These rules apply to writes through
`@byline/client` and the document lifecycle services:

- A full-document write that supplies a block with an existing `_id` and omits
  `_label` saves a version in which that block has no label.
- A read, change and write-back that keeps `_label` keeps the label.
- A save from Byline's admin user interface that does not touch the label
  keeps it.
- A `_label` that is longer than 80 characters, or that is not a string, fails
  the write with `ERR_VALIDATION`. The issue's `field` is the block's path,
  such as `content[id=…]`, and its `message` is the code `blockLabel.tooLong`
  or `blockLabel.invalid`. Byline's admin user interface translates these
  codes.

A patch-based write can set a label with the `block.setLabel` patch:

```ts
{ kind: 'block.setLabel', path: 'content', blockId: '0198c0de-…', label: 'Intro' }
```

`path` names the blocks field and `blockId` names the block by its `_id`. A
`label` of `null`, or of blank text, removes the label. Byline rejects the patch
when `path` is not a blocks field in the schema, or when `label` is neither text
nor `null`. `block.setLabel` is the only `block.*` patch that Byline's admin
user interface sends. It sends `array.*` and `field.set` patches for every other
change to a blocks field.

**Labels in default blocks.** An explicit item in a blocks field's
[`defaultValue`](#default-blocks) may set `_label`, so a seeded block starts
with a label:

```ts
defaultValue: [{ _type: 'recentNewsBlock', _label: 'Latest news' }]
```

:::warning[Upgrading a block that already has a `_label` field]
`_label` is now a reserved name on blocks. If one of your blocks declares a
field named `_label` directly in its `fields`, the server does not start and
`validateCollections` names the block. Fields named `_label` inside a `group`
or an `array` are not affected, including when that group or array is inside a
block.

Move the content before you upgrade, on the release you are running now:

1. Add a field with a different name to the block.
2. Copy each document's value from `_label` to the new field with a script that
   reads and writes through `@byline/client`, and publish the documents that
   need it.
3. Remove the `_label` field from the block's schema.

Then upgrade.
:::

---

## Blocks and type generation

Blocks are fully covered by `emitCollectionTypes` (see the generate script in
`apps/webapp/byline/scripts/generate-types.ts`):

- Block contracts are **structurally deduped across collections**: the same
  block object (or two blocks with identical `blockType` + field signature)
  emits one exported alias (`QuoteBlockData` + `QuoteBlockDataAllLocales`).
- A `blocks` field renders as `Array<A | B | …>` discriminated on `_type`,
  which is what makes the frontend registry's exhaustive `switch` + `never`
  guard work: register a block in any schema, regenerate, and the typecheck
  fails until a renderer exists.
- Admin config, upload config, and `editorConfig` are **not** part of the
  structural contract: per-collection block-factory instances (see below)
  share one generated type as long as `blockType` and field shapes match.

---

## Blocks with inline uploads (`upload.location`)

Blocks may carry their own `image`/`file` fields instead of relating to a
media collection: right when the asset is document-owned (uploaded in place,
never reused). Because the same block is typically consumed by several
collections, write upload-carrying blocks as **factories** so each collection
instantiates its own storage scope:

```ts
export const attachmentsBlock = (opts: { location: string }) =>
  defineBlock({
    blockType: 'attachmentsBlock',
    fields: [
      {
        name: 'attachments', type: 'array',
        fields: [{
          name: 'file', type: 'file',
          upload: { mimeTypes: ['application/pdf'], location: opts.location },
        }],
      },
    ],
  })

// news schema: attachmentsBlock({ location: 'news/attachments' })
// pages schema: attachmentsBlock({ location: 'pages/attachments' })
```

`upload.location` is boot-validated plain data; see
[File / Media Uploads → Scope a field's storage location](./06-file-media-uploads.md#5-scope-a-field-s-storage-location-upload-location).
Factory instances dedupe to one generated block type (upload config is not
part of the codegen contract). Keep the field *structure* identical across
instances: structural drift forks the contract.

For library assets (reused, curated, own lifecycle) prefer a relation to a
media collection instead: the reference PhotoBlock relates to `media`.

---

## Code map

| Concern | Location |
|---|---|
| `defineBlock` + block data types | `packages/core/src/@types/collection-types.ts` |
| `defineBlockAdmin` + `BlockAdminConfig` | `packages/core/src/@types/admin-types.ts` |
| `blockAdmin` registration slot | `packages/core/src/@types/site-config.ts` (`AdminConfig`) |
| Boot validation + tests | `packages/core/src/config/validate-admin-configs{.ts,.test.node.ts}` |
| BlocksField (picker, D&D, registry resolution) | `packages/admin/src/fields/blocks/blocks-field.tsx` |
| Editorial label rules and `store_meta` payload | `packages/core/src/storage/block-label.ts` |
| `block.setLabel` patch | `packages/core/src/patches/apply-patches.ts` |
| Block header rename | `packages/admin/src/fields/sortable-item.tsx`, `packages/admin/src/fields/blocks/block-label.ts` |
| GroupField `fieldAdmin` threading | `packages/admin/src/fields/group/group-field.tsx` |
| Codegen (dedup, `_type` unions) | `packages/core/src/codegen/index.ts` |
| Reference block schemas | `apps/webapp/byline/blocks/*.ts` |
| Reference block admin configs | `apps/webapp/byline/blocks/*.admin.ts` |
| Reference frontend registry + components | `apps/webapp/src/ui/byline/render-blocks.tsx`, `src/ui/byline/blocks/*` |
