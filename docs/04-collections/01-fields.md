---
title: "Fields"
path: "fields"
summary: "Fields in Byline: built-in types, optional, localized, validation, hooks, conditional visibility, cross-field writes, the schema-vs-admin split, and how to build reusable field helpers like publishedOnField."
---

# Fields

Companions:
- [Rich Text](./07-rich-text.md) — the Lexical adapter and how `lexicalEditor()` / per-field editor overrides plug in.
- [Collections](./index.md) — collection-level admin (columns, layout, preview URL, custom list views).
- [Architecture](../03-architecture/index.md) — the schema / admin split (Django-style model vs ModelAdmin) at the framework level.
- [Fields API](../10-api-reference/03-fields.md) — all 22 built-in field kinds, common properties, value shapes, validation, hooks, defaults, and admin overrides.

## Overview

A field is one piece of a collection's content: a title, a body, a publish date. You declare fields on two sides of a deliberate split, and knowing which side a thing belongs on is most of what this document teaches.

- The **schema** side describes what the field *is*: its name, type, validation, defaults, and schema-level adapter config. It is pure data and must stay tsx-loadable.
- The **admin** side describes how the field *renders* in the dashboard: slot-component overrides for the label, input, help text, and adornments, plus the per-field richtext editor swap. React lives here.

Read this document when you are adding fields to a collection, reaching for a reusable field helper, or replacing part of a field's rendering. It is the working reference for both sides: how the split works, how to write helpers for each side, and how the field-level component slots compose.

Use the [Fields API](../10-api-reference/03-fields.md) when you need an exhaustive lookup of field discriminators and properties. This document concentrates on how field schemas and admin presentation compose in a real application.

The split mirrors Django's `Model` / `ModelAdmin`. The same field name appears on both sides: the schema's `fields[]` array declares the data, and the admin's `fields{}` map attaches presentation, keyed by [schema path](#schema-paths-vs-instance-paths): a top-level name, or a dotted path to a declaration nested in group or array structure.

```
fields: [                                  fields: {
  { name: 'caption', type: 'richText' },     caption: compactRichTextAdmin(),
]                                          }
schema (array, data)                       admin (map, keyed by schema name)
```

---

## Quick reference

Each entry is the minimal shape for one task. The "Edit" line tells you which file you actually change; the link at the end of each entry points at the deeper architecture section.

### 1. Drop in a schema-side helper

Use a pre-built field definition from `apps/webapp/byline/fields/`. Schema-side helpers are pure data: drop them in the schema's `fields[]` array.

**Edit:** `apps/webapp/byline/collections/<name>/schema.ts`

```ts
import { publishedOnField } from '../../fields/published-on-field.js'

export const News = defineCollection({
  path: 'news',
  fields: [
    { name: 'title', type: 'text', localized: true },
    { name: 'content', type: 'richText' },
    publishedOnField,
  ],
})
```

→ [Schema-side helpers](#schema-side-helpers)

### 2. Drop in an admin-side helper

Use a pre-built `FieldAdminConfig` from `apps/webapp/byline/fields/`. Admin-side helpers can include React: drop them in the admin's `fields{}` map, keyed by the schema field's name.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```ts
import { compactRichTextAdmin } from '../../fields/richtext/lexical-richtext-compact-admin.js'

export const NewsAdmin = defineAdmin(News, {
  fields: {
    caption: compactRichTextAdmin(),
  },
})
```

→ [Admin-side helpers](#admin-side-helpers)

### 3. Replace the entire input (`Field` slot)

When the built-in widget isn't right, swap the entire input via `components.Field`. The component receives `FieldInputSlotProps` and must call `onChange` to commit changes back to the form store.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```tsx
import type { FieldInputSlotProps } from '@byline/core'

function ColorSwatchInput({ value, onChange }: FieldInputSlotProps) {
  return <input type="color" value={value ?? '#000000'} onChange={(e) => onChange(e.target.value)} />
}

export const ProductAdmin = defineAdmin(Product, {
  fields: {
    accentColor: { components: { Field: ColorSwatchInput } },
  },
})
```

→ [Field component slots](#field-component-slots)

### 4. Customise the label

Replace the default `<Label>` for one field via `components.Label`. Useful for adding an icon, a status pill, or a toggle next to the label.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```tsx
import type { FieldLabelSlotProps } from '@byline/core'

function RequiredLabel({ label, required }: FieldLabelSlotProps) {
  return <span>{label}{required && <em className="text-red-500"> *</em>}</span>
}

export const NewsAdmin = defineAdmin(News, {
  fields: {
    title: { components: { Label: RequiredLabel } },
  },
})
```

→ [Field component slots](#field-component-slots)

### 5. Replace the help text

Replace the default help-text line via `components.HelpText`. Reactive to form state: the slot can read live field values to render things like character counts.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```tsx
import type { FieldHelpTextSlotProps } from '@byline/core'
import { useFieldValue } from '@byline/admin/react'

function CharacterCount({ path, helpText }: FieldHelpTextSlotProps) {
  const value = useFieldValue<string>(path) ?? ''
  return <span>{helpText && `${helpText} — `}{value.length} chars</span>
}

export const NewsAdmin = defineAdmin(News, {
  fields: {
    summary: { components: { HelpText: CharacterCount } },
  },
})
```

→ [Field component slots](#field-component-slots)

### 6. Add a before/after adornment

`beforeField` renders between the label and the input; `afterField` renders between the input and the help text.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```tsx
import type { FieldAdornmentSlotProps } from '@byline/core'

function Hint(_props: FieldAdornmentSlotProps) {
  return <p className="text-xs text-gray-500">Editable in any locale; defaults from primary locale.</p>
}

fields: {
  body: { components: { afterField: Hint } },
}
```

→ [Field component slots](#field-component-slots)

### 7. Per-field richtext editor override

For `type: 'richText'` fields only: swap the editor component itself (not just its settings). Lives on the admin side because it carries a React reference. Site-wide override is in `admin.config.ts`; per-field override goes here.

**Edit:** `apps/webapp/byline/collections/<name>/admin.tsx`

```ts
import { compactRichTextAdmin } from '../../fields/richtext/lexical-richtext-compact-admin.js'

fields: {
  caption: compactRichTextAdmin(),   // sets `editor: LexicalRichTextCompact` for this field
}
```

→ [Per-field richtext editor](#per-field-richtext-editor)

### 8. Write a new schema-side helper

A factory that returns a typed schema field. Pure data, tsx-loadable.

**Edit:** `apps/webapp/byline/fields/<my-helper>.ts`

```ts
import type { TextField } from '@byline/core'

type Options = Partial<Omit<TextField, 'type'>>

export function taglineField(options: Options = {}): TextField {
  return {
    name: 'tagline',
    label: 'Tagline',
    ...options,
    type: 'text',
    validation: { maxLength: 80, ...options.validation },
  }
}
```

→ [Schema-side helpers](#schema-side-helpers)

### 9. Write a new admin-side helper

A factory that returns a `FieldAdminConfig`. React is welcome here.

**Edit:** `apps/webapp/byline/fields/<my-helper>.tsx`

```tsx
import type { FieldAdminConfig, FieldHelpTextSlotProps } from '@byline/core'
import { useFieldValue } from '@byline/admin/react'

function CharacterCount({ path, helpText }: FieldHelpTextSlotProps) {
  const value = useFieldValue<string>(path) ?? ''
  return <span>{helpText ? `${helpText} — ` : ''}{value.length} chars</span>
}

export function characterCountAdmin(): FieldAdminConfig {
  return { components: { HelpText: CharacterCount } }
}
```

→ [Admin-side helpers](#admin-side-helpers)

### 10. Mix schema preset + admin override on one field

The two layers stack cleanly. A schema-side helper bakes data into `editorConfig`; an admin-side helper attaches React components. The field-renderer resolves both at render time.

**Edit:** `apps/webapp/byline/collections/<name>/schema.ts` *and* `apps/webapp/byline/collections/<name>/admin.tsx`

```ts
// schema.ts — compact toolbar baked into editorConfig (data)
fields: [
  lexicalRichTextCompact({ name: 'caption', label: 'Caption' }),
]
```

```ts
// admin.tsx — compact editor component override (React)
fields: {
  caption: compactRichTextAdmin(),
}
```

→ [Mixing both layers](#mixing-both-layers)

### 11. Show a field conditionally (`condition`)

Schema-side. When `condition` is present, the admin form renders the field only while the function returns `true`, re-evaluated on every form edit. `siblingData` is the field's immediate scope (the enclosing group / array item), so conditions inside array items observe their own item.

**Edit:** `apps/webapp/byline/collections/<name>/schema.ts`

```ts
fields: [
  { name: 'hasExpiry', label: 'Has Expiry', type: 'checkbox' },
  {
    name: 'expiresOn',
    label: 'Expires On',
    type: 'datetime',
    optional: true,
    condition: (_data, siblingData) => Boolean(siblingData.hasExpiry),
  },
]
```

→ [Conditional visibility](#conditional-visibility-condition)

### 12. Write across fields from a field hook (`setFieldValue`)

Schema-side. Field hooks receive `ctx.setFieldValue(path, value)` for cross-field behaviour: mutual exclusivity, clearing a dependent field when its driver changes. It's a raw store write: the target field's own hooks do not run, but the write emits a normal `field.set` patch, so it persists on save.

**Edit:** `apps/webapp/byline/collections/<name>/schema.ts`

```ts
{
  name: 'featured',
  type: 'checkbox',
  hooks: {
    beforeChange: ({ value, path, data, setFieldValue }) => {
      if (value !== true) return
      // Checking this item unchecks every other item's `featured`. `path`
      // selects this item by stable id (`items[id=…]`), or by position
      // (`items[2]`) when the item carries no `_id`.
      const ownItem = path.slice(0, path.indexOf(']') + 1)
      ;(data.items ?? []).forEach((item: any, index: number) => {
        // Same rule as the form: an id selector needs a nonempty string id
        // with no '.', '[' or ']'; anything else is addressed by position.
        const id = item?._id
        const usableId = typeof id === 'string' && id !== '' && !/[.[\]]/.test(id)
        const itemPath = usableId ? `items[id=${id}]` : `items[${index}]`
        if (itemPath !== ownItem && item?.featured === true) {
          setFieldValue(`${itemPath}.featured`, false)
        }
      })
    },
  },
}
```

→ [Field hooks and cross-field writes](#field-hooks-and-cross-field-writes)

---

## Architecture

### The schema / admin split

A field lives in two places at once:

- **Schema** (`collections/<name>/schema.ts`) — a `CollectionDefinition` returned by `defineCollection`. Pure data plus plain functions over data: field names, types, validation, defaults, schema-level adapter config (`editorConfig`, `embedRelationsOnSave`, `localized`, …), and the editor-behaviour hints that are functions of form data (`validate`, `condition`, client-side `hooks`). **Must be tsx-loadable**: the server bootstrap in `apps/webapp/byline/server.config.ts` imports schemas directly so seeds and migrations can run outside Vite. No React. No CSS modules. No browser-only globals.
- **Admin** (`collections/<name>/admin.tsx`) — a `CollectionAdminConfig` returned by `defineAdmin`. UI overrides: per-field slot components, the per-field editor swap, columns, layout, preview URL. React is allowed here. Pulled in by `admin.config.ts`, which the `_byline` route registers from `beforeLoad` for child loaders and from `route.lazy.tsx` for component render and hydration.

The schema declares what the field *is*; the admin declares how it *renders*. The two cooperate at render time (schema declares `richText` and the admin attaches the editor component) and never collide because they target different layers of the pipeline.

**Why the split is strict.** The server-side bootstrap loads collection schemas under raw `tsx` for seeds, migrations, and ESM imports outside the Vite graph. The moment a schema file (or any of its imports, transitively) reaches React, CSS modules, or a Lexical runtime, that bootstrap breaks. The split forces React-bearing code onto the admin side, where it stays inside the Vite-managed admin module graph.

### Schema-side helpers

A schema-side helper is a factory that returns a typed field definition. The result drops into the schema's `fields[]` array.

**Rules of thumb.**
- Return a typed schema field (`TextField`, `RichTextField`, `GroupField`, …). Type the return value so callers get autocomplete and `FieldData<typeof helper>` resolves correctly.
- Accept `Options = Partial<Omit<TheFieldType, 'type'>>` so callers can override anything except the discriminant.
- Keep imports data-only: `@byline/core` types, `defineField`, `defineCollection`, the project's i18n locale list. When unsure, ask "will this file load under raw `tsx`?"

**What's forbidden.**
- React component references on schema fields.
- Imports from `@byline/admin/react`, `@byline/ui/react`, `@byline/richtext-lexical` (the root barrel), `@byline/ai/assistant`, or any package whose evaluation pulls CSS modules or a Lexical runtime.

**Data-only subpaths.** Some packages publish a separate entry point for the schema-relevant data: `@byline/richtext-lexical/server` re-exports `defaultEditorConfig` precisely so schema-side helpers can use it without dragging the React entry along. Import from those subpaths when they exist.

**Two patterns:**

```ts
// Plain value — define once, drop in many collections.
export const publishedOnField = defineField({
  name: 'publishedOn',
  label: 'Published On',
  type: 'datetime',
  mode: 'datetime',
})
```

```ts
// Factory — accept caller overrides.
export function lexicalRichTextCompact(options: Options = {}): RichTextField {
  const { configure, ...rest } = options
  const base = applyCompactPreset(structuredClone(defaultEditorConfig))
  const editorConfig = configure ? configure(base) : base
  return { name: 'richText', label: 'RichText', ...rest, type: 'richText', editorConfig }
}
```

### Admin-side helpers

An admin-side helper is a factory that returns a `FieldAdminConfig`. The result drops into the admin's `fields{}` map, keyed by the schema field's name.

```ts
// packages/core/src/@types/admin-types.ts (excerpt)
export interface FieldAdminConfig {
  components?: FieldComponentSlots
  editor?: RichTextEditorComponent  // only meaningful on richText fields
}
```

**Rules of thumb.**
- Return `FieldAdminConfig`. Don't widen the return type: callers should get the same shape `defineAdmin` expects.
- React, hooks, CSS modules: all fine. This file is only evaluated in the admin module graph.
- Slot components can use the form-context hooks (`useFieldValue`, `useFieldError`, `useFormContext`). No need to plumb props in from the caller.

**Worked example: the compact editor helper.** `compactRichTextAdmin()` sets the `editor` for one rich-text field to a Lexical editor with the block structures and embeds removed. It pairs with the `lexicalRichTextCompact()` schema helper, which carries the JSON-safe toolbar settings.

```tsx
// apps/webapp/byline/fields/richtext/lexical-richtext-compact-admin.tsx
import type { FieldAdminConfig, RichTextEditorProps } from '@byline/core'
import { builtInExtensions, lexicalEditor } from '@byline/richtext-lexical/config'

export const LexicalRichTextCompact = lexicalEditor((c) => {
  c.extensions
    .remove(builtInExtensions.Heading)
    .remove(builtInExtensions.List)
    .remove(builtInExtensions.Table)
  // …the full file removes every block structure and embed.
  return c
}) satisfies (props: RichTextEditorProps) => React.JSX.Element

export function compactRichTextAdmin(): FieldAdminConfig {
  return { editor: LexicalRichTextCompact }
}
```

A helper that returns slot components has the same shape. The webapp's `SummaryLength` component, for example, is attached as `summary: { components: { HelpText: SummaryLength } }`.

### Field component slots

`FieldComponentSlots` is the per-field surface for swapping or augmenting the default rendering. Every value field (anything that isn't `array`, `blocks`, or `group`) accepts the same five slots.

| Slot | Effect | Props |
|---|---|---|
| `Label` | Replaces the default `<Label>`. | `FieldLabelSlotProps` |
| `HelpText` | Replaces the default help-text line. | `FieldHelpTextSlotProps` |
| `Field` | Replaces the entire input widget. | `FieldInputSlotProps` |
| `beforeField` | Adornment between label and input. | `FieldAdornmentSlotProps` |
| `afterField` | Adornment between input and help text. | `FieldAdornmentSlotProps` |

**Slot prop shapes.** Every slot prop interface extends `FieldSlotBaseProps`, which carries the underlying `field` definition, the field's `path`, its current `value`, its current `error` message when there is one, and the HTML `id` of the field element. The two replacement slots add specifics:

```ts
// FieldInputSlotProps (Field replacement)
{
  onChange: (value: any) => void   // call this to write a new value
  defaultValue?: any
  placeholder?: string
  // …plus the base props (field, path, value, error, id)
}

// FieldLabelSlotProps
{ label?: string; required?: boolean; /* + base */ }

// FieldHelpTextSlotProps
{ helpText?: string; /* + base */ }

// FieldAdornmentSlotProps
{ /* base only */ }
```

**Two important behaviours:**

1. **`Field` *replaces*, not augments.** When a `Field` slot is provided, the default input is not rendered. The slot is responsible for calling `onChange` to commit changes back into the form store (the form hook pipeline runs from there).
2. **Form-context hooks work everywhere.** Slot components can call `useFieldValue(path)`, `useFieldError(path)`, `useFormContext()` etc. directly. There's no need to plumb live data in through props. This is what makes the `CharacterCount` HelpText example one short component.

### Per-field richtext editor

For `type: 'richText'` fields only, `FieldAdminConfig.editor` swaps the entire editor *component*, not just its settings. Use it to opt one specific field into an alternate editor (for example a compact editor for captions) without changing the site-wide registration.

```ts
// admin.tsx
fields: {
  caption: { editor: LexicalRichTextCompact },
}
```

Lives on the admin side because it carries a React component reference, and schemas must stay tsx-loadable. Per-field `editor` takes precedence over the globally registered `AdminConfig.fields.richText.editor`. Ignored on non-`richText` fields.

For *settings* differences only (placeholder, toolbar toggles, the inline-image upload collection), use a schema-side preset like `lexicalRichTextCompact` instead. That data is JSON-safe and rides along in `RichTextField.editorConfig`. See [Rich Text](./07-rich-text.md) for the full editor configuration story.

### Schema paths vs instance paths

Byline addresses fields with two notations, and every config option takes exactly one of them. Which one depends on whether the thing being addressed is a *declaration* or a *value*.

- **Schema paths** are dotted and **index-free**: `files.filesGroup.publicationFile`, `faq.answer`. They address a field *declaration*, so one entry names the field wherever it occurs: in every array item. A `blocks` field is followed by a block type (`content.photoBlock.alt`), which is what tells two blocks declaring the same field name apart. You write these in the admin `fields{}` maps and in the upload hook registry (`ServerConfig.hooks.uploads`, prefixed with the collection path); boot-validation errors quote them back to you.
- **Instance paths** carry bracket selectors: `files[id=file-id].filesGroup.publicationFile`, `content[id=block-id].faq[id=item-id].answer`. They address a *value* in one item of one document. No block type here: the addressed item carries its own `_type`. The form and patch systems prefer stable `_id` selectors and retain positional `[2]` selectors for id-less compatibility data. These are what the patch system, the form store, field-hook `ctx.path`, and `setFieldValue` deal in; you rarely write one by hand.

**Admin `fields{}` keys are the one deliberate exception**: they never traverse a `blocks` field at all, even with a block type. Fields inside a block take their overrides from the blockType-keyed `blockAdmin` registry instead, so that one registration applies wherever the block renders. Boot validation rejects a collection-level key that reaches into a block, and points at `blockAdmin`.

Boot validation also rejects `fields{}` keys that carry a selector or don't resolve to a declaration, so a mixed-up notation fails at startup rather than silently at render time.

See [Path Grammar](../03-architecture/04-path-grammar.md) for the full model: the shared segment AST behind both notations, the storage and patch formats, and why each is shaped the way it is.

### Per-field admin config for nested fields

A collection's `fields{}` map reaches nested declarations directly with a dotted schema-path key:

```ts
// admin.tsx — override the editor of a richText field inside an array item's group
fields: {
  'files.filesGroup.notes': { editor: PlainLexicalEditor },
}
```

The override applies to that field in **every** item of the array: schema paths address declarations, not items. The one boundary is `blocks`: a collection-level key never reaches into a block; that's `defineBlockAdmin`'s job below.

### Per-block field admin config (`defineBlockAdmin`)

Fields inside a block are addressed by the block-scoped counterpart, `defineBlockAdmin`: an admin config keyed by schema paths relative to the block root, registered site-wide on `AdminConfig.blockAdmin` and applied wherever the block renders: any collection, any nesting. Nested declarations inside the block use the same dotted keys (`faq.answer`; see `apps/webapp/byline/blocks/faq-block.admin.ts`, the reference).

```ts
// blocks/quote-block.admin.ts (admin-side — may carry React)
import { defineBlockAdmin } from '@byline/core'
import { QuoteBlock } from './quote-block.js'

export const QuoteBlockAdmin = defineBlockAdmin(QuoteBlock, {
  fields: {
    quoteText: { editor: PlainLexicalEditor },  // same FieldAdminConfig shape
  },
})

// admin.config.ts
blockAdmin: [QuoteBlockAdmin],
```

The same schema/admin split applies: `defineBlock()` files stay React-free; the `.admin.ts` companion imports the schema, never the reverse. Registration is keyed by `blockType` because blocks are cross-collection units: the same block object shared by several collections gets one admin identity (mirroring how type generation dedupes block contracts). Boot validation rejects unknown `blockType`s, duplicates, and `fields` keys that don't resolve as schema paths within the block. See [Blocks](./02-blocks.md) for the full design.

### Mixing both layers

Because the helpers live at different layers, they stack freely on the same field.

```ts
// schema.ts — compact toolbar baked into editorConfig (data)
fields: [
  lexicalRichTextCompact({ name: 'caption', label: 'Caption' }),
]

// admin.tsx — compact editor component override (React)
fields: {
  caption: compactRichTextAdmin(),
}
```

At render time the field-renderer resolves the editor component admin-side first (the compact editor wins over the global registration), and that component reads `field.editorConfig` from the schema (the compact preset). The result is an editor that offers the compact toolbar and accepts only the compact set of structures, with no special wiring required. The same applies across helper kinds: a schema-side `publishedOnField` and a future `publishedOnAdmin()` would coexist the same way.

### Conditional visibility (`condition`)

Every field accepts an optional visibility predicate:

```ts
condition?: (data: Record<string, any>, siblingData: Record<string, any>) => boolean
```

When present, the admin form renders the field only while the function returns `true`. The predicate is re-evaluated on every form edit (the same meta-subscribe loop that drives tab-level `condition` functions), and the field only re-renders when the boolean actually flips: a stable condition costs one function call per edit.

**The two arguments.** `data` is the full live form data. `siblingData` is the field's *immediate scope*: the enclosing group or array item's values. For a field at `files[id=file-id].filesGroup.thumbnailPage`, `siblingData` is that item's `filesGroup` object, so a condition inside an array item observes its own item, not the document root (and not item 0). For root-level fields, `siblingData` is the same object as `data`. This scoping is what lets one field definition drive per-item behaviour across an entire array.

**A rendering hint, not enforcement.** `condition` sits in the same family as `readOnly`: schema-side properties that shape the editing experience without any server-side effect. Consequences worth knowing:

- **The hidden field's stored value is retained.** Hiding emits no clearing write; re-showing the field restores its last value (the widget re-seeds from the live form store, so an edit made before hiding is not visually reverted).
- **Condition-hidden fields are exempt from client-side validation**: a field the editor cannot see must not block submit. Submit-time `beforeValidate` hooks are likewise skipped while hidden.
- **Server-side schema validation knows nothing about conditions.** A required conditional field must still arrive with a value, so pair conditionally-hidden required fields with `optional: true` or a `defaultValue`.

Conditions are plain functions over form data, so they are safe in the isomorphic schema, the same rule as inline field hooks (no server-only imports).

Tab-level conditions are the admin-side sibling of this feature: `TabDefinition.condition(data)` on a `CollectionAdminConfig` shows/hides an entire tab. Field-level `condition` lives on the schema because it is *data-dependent per item*: a condition inside an array item observes its own item's values, which a declaration-addressed admin override (one entry per schema path) has no way to express.

### Field hooks and cross-field writes

Fields accept two **client-side** hooks that run in the admin form while editing (distinct from collection lifecycle hooks, which run server-side; see [Collections](./index.md)):

```ts
hooks: {
  beforeValidate?: FieldBeforeValidateFn | FieldBeforeValidateFn[]
  beforeChange?: FieldBeforeChangeFn | FieldBeforeChangeFn[]
}
```

- **`beforeValidate`** is advisory: the value is always committed; returning `{ error }` displays a per-field error without blocking typing. Also runs once at submit time, before form validation.
- **`beforeChange`** runs before the value is committed and a patch is emitted. Returning `{ value }` substitutes the committed value (trim, slug); returning `{ error }` blocks the change entirely.

Both receive a `FieldHookContext`:

```ts
{
  value: any                      // the incoming value
  previousValue: any
  data: Record<string, any>       // full live form data
  path: string                    // e.g. 'files[id=file-id].filesGroup.generateThumbnail'
  field: Field                    // the field definition
  operation: 'change' | 'submit'
  setFieldValue: (path: string, value: any) => void  // cross-field write
}
```

**`setFieldValue` semantics.** It writes *another* field's value in the form store. It is a **raw** write (the target field's own hooks do not run, which forecloses hook recursion), but it is otherwise a normal form edit: it emits a `field.set` patch (so the write persists on save), marks the form dirty, and store-subscribed widgets re-render immediately. Paths use the same dot + bracket notation as `ctx.path`.

**Worked example: mutual exclusivity across array items.** A collection carries a `files` array where each item can request a generated thumbnail, but only *one* file may be the thumbnail source. Checking one item's box must uncheck the others. `ctx.path` begins with the selector of the item being edited — `files[id=…]` for an item with a stable `_id`, `files[2]` for one without — so the hook knows which item it is:

```ts
// schema.ts — inside the files array's item group
{
  name: 'generateThumbnail',
  label: 'Generate Thumbnail',
  type: 'checkbox',
  hooks: {
    // Only one file may be the thumbnail source: checking this box
    // unchecks every other item's checkbox. The unchecks are normal
    // field.set patches, so they persist on save.
    beforeChange: ({ value, path, data, setFieldValue }) => {
      if (value !== true) return
      const ownItem = path.slice(0, path.indexOf(']') + 1)
      const items: any[] = Array.isArray(data.files) ? data.files : []
      items.forEach((item, index) => {
        // Same rule as the form: an id selector needs a nonempty string id
        // with no '.', '[' or ']'; anything else is addressed by position.
        const id = item?._id
        const usableId = typeof id === 'string' && id !== '' && !/[.[\]]/.test(id)
        const itemPath = usableId ? `files[id=${id}]` : `files[${index}]`
        if (itemPath !== ownItem && item?.filesGroup?.generateThumbnail === true) {
          setFieldValue(`${itemPath}.filesGroup.generateThumbnail`, false)
        }
      })
    },
  },
},
{
  name: 'thumbnailPage',
  type: 'integer',
  defaultValue: 1,
  // Rendered only while this item's checkbox is checked — `siblingData`
  // is this array item's scope, so each item follows its own checkbox.
  condition: (_data, siblingData) => Boolean(siblingData.generateThumbnail),
  helpText: 'Choose a page number from the PDF file to use as the thumbnail.',
},
```

The radio-group behaviour composes from the two features: checking a box unchecks its siblings (persisted patches) → each write re-evaluates conditions → the old item's `thumbnailPage` hides and the new item's appears.

**Server-side backstop.** Client hooks are UI-only: API writes, seeds, and pre-existing documents can still arrive with several boxes checked. If the invariant matters beyond the editor, normalise it in the collection's server-side `beforeCreate` / `beforeUpdate` hooks. Prefer the item that was *not* checked in the previous version (the newly checked one); match items across versions by their stable `_id` (read-only use; never write `_id` yourself):

```ts
// hooks.ts (collection lifecycle hooks — server-side)
const enforceSingleThumbnailSource = (
  data: Record<string, any>,
  previousFields: Record<string, any> = {}
): void => {
  const items: any[] = Array.isArray(data.files) ? data.files : []
  const checked = items.filter((item) => item?.filesGroup?.generateThumbnail === true)
  if (checked.length <= 1) return

  const previousItems: any[] = Array.isArray(previousFields.files) ? previousFields.files : []
  const previouslyCheckedIds = new Set(
    previousItems
      .filter((item) => item?.filesGroup?.generateThumbnail === true)
      .map((item) => item?._id)
      .filter(Boolean)
  )

  const winner =
    checked.find((item) => item?._id && !previouslyCheckedIds.has(item._id)) ?? checked[0]

  for (const item of checked) {
    if (item !== winner) item.filesGroup.generateThumbnail = false
  }
}

export default defineHooks({
  beforeCreate: ({ data }) => enforceSingleThumbnailSource(data),
  beforeUpdate: ({ data, originalData }) => {
    // `originalData` is the previous version's document envelope in every
    // update operation. The previous field values are under `fields`.
    enforceSingleThumbnailSource(data, originalData.fields)
  },
})
```

`data` is always the field tree of the next version, so `data.files` is the array. `originalData` is the previous version's document envelope, typed as `OriginalDocument`. It has the same shape in every operation that runs `beforeUpdate` and `afterUpdate`:

| Property | Meaning |
|---|---|
| `originalData.fields` | The previous field values. `originalData.files` is `undefined`; read `originalData.fields.files`. |
| `originalData.path` | The document's path before the operation. |
| `originalData.document_id`, `originalData.document_version_id`, `originalData.status` | System attributes of the previous version. |

The envelope is read in the locale of the operation:

| Operation that runs `beforeUpdate` | Locale of `originalData` |
|---|---|
| Ordinary update, patch update, restore of a historical version | The locale of the request. |
| Copy-to-locale (`copyToLocale` is set on the context) | The target locale, before the copy. |
| Delete-locale (`deleteLocale` is set on the context) | The locale being removed. `data` is a separate copy of `originalData.fields`, because this operation computes no next field tree. |

`data` and `originalData.fields` are never the same object, so a hook can change `data` without changing the record of the previous version.

Before version 7.2, copy-to-locale and delete-locale passed the field values themselves as `originalData`, with no envelope. A hook written for that shape must now read `originalData.fields`. Singleton save hooks are a separate contract and still receive field values; see [Singletons](./09-singletons.md).

(`before*` hooks may mutate `data` in place by contract. If the collection-hook
module imports server-only code, omit it from the schema and register its loader
through `ServerConfig.hooks.collections`; see
[Collections](./index.md#server-only-hook-registry).)

---

## Common pitfalls

### Putting a React component reference on a schema field

The trap: a schema-side factory that bakes a React component into the returned schema (e.g. an `editor: MyEditor` assignment on a `RichTextField`). The factory's *output* contains a runtime reference to React, so the chain `schema.ts` → `server.config.ts` now imports React and Lexical. Seeds via `tsx` start failing on CSS module imports.

If a field needs a React swap, put it on the admin side via `FieldAdminConfig.editor` (or `components.Field` for non-rich-text fields). Never on the schema.

### Importing from a React-y barrel inside a schema-side helper

A subtler version of the same trap. The factory's *output* is fine (data only), but its import statement reaches into a barrel that re-exports React components, triggering their evaluation when the schema module loads. Example: `import { defaultEditorConfig } from '@byline/richtext-lexical'`: `defaultEditorConfig` is data, but the root barrel re-exports `RichTextField` and friends, which loads CSS.

The fix is always the same: find or create a data-only subpath of the package (`@byline/richtext-lexical/server` re-exports the schema-relevant data here) and import from there.

### Using `lexicalRichTextCompact` to narrow what a field accepts

`lexicalRichTextCompact` is schema-side; it customises `editorConfig` (data). It cannot swap the editor *component*, so on its own it hides toolbar controls without removing the node types behind them. Use `compactRichTextAdmin()` admin-side for that, or, for a site-wide change, register an editor as `AdminConfig.fields.richText.editor` in `admin.config.ts`.

### Adding the AI assistant per field

The AI assistant is not a field helper. You register it once on `AdminConfig.assistant`, and it then offers a button beside every `text`, `textArea` and `richText` field it can write to. Do not add a `Label` or `afterField` slot to bring it to a field. [AI assistant](../09-admin-ui/06-ai-assistant.md) describes the registration.

### Hiding a required field without a default

A `condition` only hides the widget: server-side validation still expects the value. A required field that is hidden on first save (its condition starts `false`) arrives empty and fails the server's schema validation, even though the client skipped it. Give conditional required fields `optional: true` or a `defaultValue`.

### Expecting `condition` to prune data

Hiding a field does not clear it. The stored value rides along in every save while hidden (that's deliberate: re-showing restores it, and toggling a checkbox doesn't destroy a carefully chosen sibling value). If downstream code must not see the value while the condition is off, gate on the driving field server-side (e.g. ignore `thumbnailPage` when `generateThumbnail` is false). Don't assume absence.

---

## Code map

| Concern | Location |
|---|---|
| `FieldComponentSlots` + slot prop interfaces | `packages/core/src/@types/field-types.ts` |
| `FieldCondition` + `BaseField.condition` | `packages/core/src/@types/field-types.ts` |
| `FieldHooks` + `FieldHookContext` (incl. `setFieldValue`) | `packages/core/src/@types/field-types.ts` |
| Condition evaluation (meta-subscribe loop) | `packages/admin/src/fields/use-field-condition.ts` |
| Field-hook pipeline (change-time) | `packages/admin/src/fields/use-field-change-handler.ts` |
| Field-hook pipeline (submit-time) + validation exemption | `packages/admin/src/forms/form-context.tsx` |
| `FieldAdminConfig` (per-field admin shape) | `packages/core/src/@types/admin-types.ts` |
| `CollectionAdminConfig` (collection-level admin shape) | `packages/core/src/@types/admin-types.ts` |
| `BlockAdminConfig` + `defineBlockAdmin` (per-block admin) | `packages/core/src/@types/admin-types.ts` |
| Block admin boot validation | `packages/core/src/config/validate-admin-configs.ts` |
| Block admin resolution + threading | `packages/admin/src/fields/blocks/blocks-field.tsx` → `group/group-field.tsx` |
| `CodeField` (code field schema type) | `packages/core/src/@types/field-types.ts` |
| Code field widget (lazy CodeMirror 6) | `packages/admin/src/fields/code/` |
| `RichTextEditorComponent` (per-field richtext override type) | `packages/core/src/@types/field-types.ts` |
| Field-renderer dispatch (resolves slots + per-field editor) | `packages/admin/src/fields/field-renderer.tsx` |
| Form-renderer (reads `adminConfig.fields[name]`) | `packages/admin/src/forms/form-renderer.tsx` |
| Existing schema-side helpers | `apps/webapp/byline/fields/published-on-field.ts`, `apps/webapp/byline/fields/richtext/lexical-richtext-{compact,minimal}.ts` |
| Existing admin-side helpers | `apps/webapp/byline/fields/richtext/lexical-richtext-{compact,minimal}-admin.tsx` |
| Site-wide rich-text editor registration | `apps/webapp/byline/fields/richtext/lexical-richtext-site.tsx` |
| Reference admin config (admin-side wiring) | `apps/webapp/byline/admin.config.ts` |
| Reference server config (schema-only wiring) | `apps/webapp/byline/server.config.ts` |
