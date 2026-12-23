---
title: "Default blocks for a blocks field — implementation plan"
path: "blocks-field-default-value-plan"
summary: "Task-by-task plan for adding defaultValue to blocks fields, normalised in core's shared default-resolution path."
---

# Default blocks for a blocks field — implementation plan

**Current status — 2026-12-24:** Implemented and released in 7.1.0. The tasks below record the plan as written.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `blocks` field can declare `defaultValue`, and a document created in the admin starts with those blocks, each with a durable `_id`.

**Architecture:** `resolveFieldDefaultValue` in `@byline/core` is the single place every caller resolves a field default: the create and singleton routes reach it through `buildInitialDataFromFields`, and the admin's add-block and add-array-item paths reach it through `defaultScalarForField`. Normalising blocks defaults inside it covers all of them, so the admin needs no new code. Boot validation rejects a static default that names a block the field does not allow.

**Tech Stack:** TypeScript, Vitest in node mode, Biome.

**Spec:** [specs/2026-12-07-blocks-field-default-value-spec.md](./2026-12-07-blocks-field-default-value-spec.md)

## Global Constraints

- Seeding happens once, for new documents created in the admin. No change to `@byline/client` writes, the importer, seeds or existing documents.
- `array` fields gain no default. `buildInitialDataFromFields` keeps skipping them.
- Storage, patches, generated types and the blocks widget do not change. `pnpm byline:generate:check` must pass with no regenerated output.
- `defaultValue` must not enter the collection fingerprint.
- Normalised output is plain JSON: no block definition objects and no functions. The singleton route serialises it.
- Commit with `git commit -s`. The DCO sign-off is the only trailer. Messages are conventional, lowercase and past tense.
- Do not add Playwright or any browser test runner. The browser check in Task 4 is manual and recorded.
- Build core (`pnpm --filter @byline/core build`) before running admin tests or type checks, because other packages read core's `dist`.

## Review Focus

Each line is pinned by a named test in the task shown.

1. `defaultValue: []` seeds an empty list and raises no error. (Task 1)
2. The same block definition listed twice yields two blocks with different `_id` values. (Task 1)
3. An explicit item that names a field the block does not declare, such as a misspelt `heading`, fails at boot, not on the editor's first save. (Tasks 1 and 2)
4. A function default that returns something other than an array throws an error that names the field. (Task 1)
5. A blocks field with a default, nested inside a block or array item that an editor adds, arrives normalised and not as raw definitions. (Tasks 1 and 3)

---

## File structure

| File | Responsibility |
| --- | --- |
| `packages/core/src/@types/field-types.ts` | `BlockDefaultItem` type; `defaultValue` on `BlocksField` |
| `packages/core/src/defaults/default-values.ts` | `checkBlocksDefault`, `normalizeBlocksDefault`; the call from `resolveFieldDefaultValue` |
| `packages/core/src/defaults/default-values.test.node.ts` (new) | Normalisation tests |
| `packages/core/src/config/validate-collections.ts` | Boot validation of static blocks defaults |
| `packages/core/src/config/validate-collections.test.node.ts` | Boot validation tests |
| `packages/core/src/storage/collection-fingerprint.test.node.ts` | Fingerprint is unchanged by a default |
| `packages/admin/src/fields/field-helpers.test.node.ts` (new) | Add-item path receives normalised nested defaults |
| `docs/04-collections/01-fields.md`, `docs/04-collections/02-blocks.md`, `docs/10-api-reference/03-fields.md` | Documentation |

---

### Task 1: Types and normalisation in core

**Files:**
- Modify: `packages/core/src/@types/field-types.ts:461-464`
- Modify: `packages/core/src/defaults/default-values.ts`
- Test: `packages/core/src/defaults/default-values.test.node.ts` (create)

**Interfaces:**
- Produces, in `field-types.ts`:

```ts
/** One entry of a blocks field's `defaultValue`: a block definition, or an explicit item. */
export type BlockDefaultItem = Block | ({ _type: string } & Record<string, unknown>)

export interface BlocksField extends NonlocalizableField {
  type: 'blocks'
  blocks: Block[]
  defaultValue?: DefaultValue<BlockDefaultItem[]>
}
```

- Produces, in `default-values.ts`:

```ts
export interface NormalizedBlockDefault {
  _id: string
  _type: string
  [fieldName: string]: unknown
}

/**
 * Synchronous shape check shared by boot validation and normalisation.
 * Returns one message per problem, each beginning with `prefix`; an empty array means valid.
 */
export function checkBlocksDefault(
  field: BlocksField,
  value: unknown,
  prefix: string
): string[]

/** Throws `Error(messages.join(' '))` when `checkBlocksDefault` reports anything. */
export async function normalizeBlocksDefault(
  field: BlocksField,
  value: unknown,
  ctx: DefaultValueContext
): Promise<NormalizedBlockDefault[]>
```

- Changes: `resolveFieldDefaultValue` returns the normalised list when `field.type === 'blocks'` and the resolved value is not `undefined`. Its signature does not change.

**Rules `checkBlocksDefault` enforces** (message text after the prefix):

| Condition | Message |
| --- | --- |
| value is not an array | `default must be an array of blocks.` |
| item is neither a definition nor an explicit item | `default item ${index + 1} must be a block definition or an object with _type.` |
| block type not in `field.blocks` | `default item ${index + 1} names block type "${type}", which is not in the field's blocks list.` |
| explicit item has a key other than `_type`, `_id` or a field the block declares | `default item ${index + 1} sets "${key}", which block "${type}" does not declare.` |

An item is an explicit item when it has a string `_type`. Otherwise it is a definition when it has a string `blockType` and an array `fields`. Test for `_type` first: a block may declare content fields named `blockType` and `fields`.

**Normalisation, per item, in order:**

1. Resolve the block type and look the block up in `field.blocks`. Use that registered block for everything below, including when the item was a definition object.
2. Start the output with `_id: ctx.uuid?.() ?? uuidv7()` (import `v7` from `uuid`, as `storage-flatten.ts` does) and `_type`.
3. Copy the explicit item's field values, excluding `_type` and `_id`.
4. Call `buildInitialDataFromFields` on only those block fields whose names the item omits, and merge the result in. A default function for a field the item sets must not run. Pass `data: { ...ctx.data, ...explicitValues }`, so a default function for an omitted field can read the item's explicit values.

The prefix `normalizeBlocksDefault` passes is `` `Blocks field "${field.name}":` ``.

- [ ] **Step 1: Write the failing tests** in `default-values.test.node.ts`. Declare two blocks, `news` with fields `heading` (text, optional) and `limit` (integer, `defaultValue: 5`), and `stories` with field `heading` (text, optional). Build `field: BlocksField` with `blocks: [news, stories]`.

```ts
it('converts block definitions to items with fresh ids', async () => {
  const out = await resolveFieldDefaultValue({ ...field, defaultValue: [stories, news] })
  expect(out).toEqual([
    { _id: expect.any(String), _type: 'stories' },
    { _id: expect.any(String), _type: 'news', limit: 5 },
  ])
})

it('gives two entries of the same definition different ids', async () => {
  const [a, b] = await normalizeBlocksDefault(field, [news, news], ctx)
  expect(a._id).not.toBe(b._id)
})

it('uses ctx.uuid when supplied and replaces a declared _id', async () => {
  const out = await normalizeBlocksDefault(field, [{ _type: 'news', _id: 'static' }], {
    ...ctx,
    uuid: () => 'fresh',
  })
  expect(out[0]._id).toBe('fresh')
})

it('keeps explicit values and does not run the default for a field the item sets', async () => {
  const spy = vi.fn(() => 9)
  const counted = { ...news, fields: [news.fields[0], { ...news.fields[1], defaultValue: spy }] }
  const out = await normalizeBlocksDefault(
    { ...field, blocks: [counted] },
    [{ _type: 'news', limit: 2, heading: 'Latest' }],
    ctx
  )
  expect(out[0]).toMatchObject({ limit: 2, heading: 'Latest' })
  expect(spy).not.toHaveBeenCalled()
})

it('treats an object with _type as an explicit item even when it has blockType and fields keys', async () => {
  const odd = {
    blockType: 'odd',
    fields: [
      { name: 'blockType', type: 'text', optional: true },
      { name: 'fields', type: 'array', optional: true, fields: [{ name: 'x', type: 'text' }] },
    ],
  }
  const out = await normalizeBlocksDefault(
    { ...field, blocks: [odd] },
    [{ _type: 'odd', blockType: 'x', fields: [] }],
    ctx
  )
  expect(out[0]).toMatchObject({ _type: 'odd', blockType: 'x', fields: [] })
})

it('lets the default for an omitted field read the explicit values', async () => {
  const reads = { ...news, fields: [news.fields[0], { ...news.fields[1], defaultValue: (c) => (c.data.heading === 'Latest' ? 3 : 5) }] }
  const out = await normalizeBlocksDefault({ ...field, blocks: [reads] }, [{ _type: 'news', heading: 'Latest' }], ctx)
  expect(out[0].limit).toBe(3)
})

it('resolves an empty default to an empty list', async () => {
  expect(await resolveFieldDefaultValue({ ...field, defaultValue: [] })).toEqual([])
})

it('normalises the result of a function default', async () => {
  const out = await resolveFieldDefaultValue({ ...field, defaultValue: () => [stories] })
  expect(out).toEqual([{ _id: expect.any(String), _type: 'stories' }])
})

it('throws naming the field when a function default returns a non-array', async () => {
  await expect(
    resolveFieldDefaultValue({ ...field, defaultValue: () => 'news' as never })
  ).rejects.toThrow('Blocks field "sidebar": default must be an array of blocks.')
})

it('rejects a block type the field does not allow', async () => {
  await expect(normalizeBlocksDefault(field, [{ _type: 'gallery' }], ctx)).rejects.toThrow(
    'default item 1 names block type "gallery", which is not in the field\'s blocks list.'
  )
})

it('rejects a key the block does not declare', () => {
  expect(checkBlocksDefault(field, [{ _type: 'news', headng: 'x' }], 'P:')).toEqual([
    'P: default item 1 sets "headng", which block "news" does not declare.',
  ])
})

it('normalises a defaulted blocks field nested in a seeded block', async () => {
  const outer = { blockType: 'outer', fields: [{ ...field, name: 'inner', defaultValue: [stories] }] }
  const out = await normalizeBlocksDefault({ ...field, blocks: [outer] }, [outer], ctx)
  expect(out[0].inner).toEqual([{ _id: expect.any(String), _type: 'stories' }])
})

it('produces JSON-serialisable output', async () => {
  const out = await normalizeBlocksDefault(field, [stories, { _type: 'news' }], ctx)
  expect(JSON.parse(JSON.stringify(out))).toEqual(out)
})

it('seeds a top-level blocks default through buildInitialDataFromFields', async () => {
  const data = await buildInitialDataFromFields([{ ...field, defaultValue: [stories] }])
  expect(data.sidebar).toEqual([{ _id: expect.any(String), _type: 'stories' }])
})
```

`ctx` is `{ data: {}, now: () => new Date() }`. Name the field `sidebar`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `pnpm --filter @byline/core exec vitest run --mode=node src/defaults/default-values.test.node.ts`
Expected: FAIL. `normalizeBlocksDefault` and `checkBlocksDefault` are not exported.

- [ ] **Step 3: Add `BlockDefaultItem` and `BlocksField.defaultValue`** to `field-types.ts` as given under Interfaces. Give `defaultValue` a doc comment that states both item forms and that the default seeds new admin-created documents only.

- [ ] **Step 4: Implement `checkBlocksDefault` and `normalizeBlocksDefault`** in `default-values.ts`, and call `normalizeBlocksDefault` from `resolveFieldDefaultValue` with the normalised context.

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `pnpm --filter @byline/core exec vitest run --mode=node src/defaults/default-values.test.node.ts`
Expected: PASS, 14 tests.

- [ ] **Step 6: Type check and build core**

Run: `pnpm --filter @byline/core typecheck && pnpm --filter @byline/core build`
Expected: both exit 0.

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/@types/field-types.ts packages/core/src/defaults
git commit -s -m "feat(core): added defaultValue to blocks fields with normalised block items"
```

---

### Task 2: Boot validation and fingerprint guard

**Files:**
- Modify: `packages/core/src/config/validate-collections.ts`
- Test: `packages/core/src/config/validate-collections.test.node.ts`
- Test: `packages/core/src/storage/collection-fingerprint.test.node.ts`

**Interfaces:**
- Consumes: `checkBlocksDefault(field, value, prefix): string[]` from Task 1.
- Produces: `validateCollections` throws on an invalid static blocks default. A function default is not evaluated at boot; Task 1's normalisation checks it when it resolves.

Add a `validateBlocksDefaults(collection)` function beside `validateVirtualFields`, built on `walkFieldsWithPath`, and call it from `validateCollections`. For each `blocks` field whose `defaultValue` is defined and is not a function, call `checkBlocksDefault` with the prefix `` `Collection "${collection.path}" blocks field "${fieldPath}":` `` and throw `new Error(messages.join(' '))` if any message comes back. `walkFieldsWithPath` descends into block fields and includes the block type in the path, so a nested blocks field is checked too.

- [ ] **Step 1: Write the failing tests.** Follow the existing fixtures in `validate-collections.test.node.ts`.

```ts
it('rejects a static blocks default naming a block the field does not allow', () => {
  expect(() => validateCollections([withSidebarDefault([{ _type: 'gallery' }])])).toThrow(
    'Collection "news" blocks field "sidebar": default item 1 names block type "gallery", which is not in the field\'s blocks list.'
  )
})

it('rejects a static blocks default that is not an array', () => {
  expect(() => validateCollections([withSidebarDefault('news' as never)])).toThrow(
    'Collection "news" blocks field "sidebar": default must be an array of blocks.'
  )
})

it('rejects a misspelt field in an explicit default item', () => {
  expect(() =>
    validateCollections([withSidebarDefault([{ _type: 'news', headng: 'x' }])])
  ).toThrow('sets "headng", which block "news" does not declare.')
})

it('rejects an invalid default on a blocks field nested inside a block', () => {
  // `outer` is a block whose `inner` blocks field allows `stories` and defaults to `gallery`.
  expect(() => validateCollections([withContentBlocks([outer])])).toThrow(
    'default item 1 names block type "gallery", which is not in the field\'s blocks list.'
  )
})

it('accepts definitions, explicit items and function defaults', () => {
  expect(() => validateCollections([withSidebarDefault([stories, { _type: 'news' }])])).not.toThrow()
  expect(() => validateCollections([withSidebarDefault(() => [stories])])).not.toThrow()
})
```

In `collection-fingerprint.test.node.ts`:

```ts
it('ignores a blocks field defaultValue', async () => {
  expect(await fingerprintCollection(withSidebarDefault([stories]))).toBe(
    await fingerprintCollection(withSidebarDefault(undefined))
  )
})
```

`withSidebarDefault(defaultValue)` returns a collection with path `news` and one `sidebar` blocks field allowing `news` and `stories`. Define it locally in each test file.

- [ ] **Step 2: Run and confirm the validation tests fail**

Run: `pnpm --filter @byline/core exec vitest run --mode=node src/config/validate-collections.test.node.ts src/storage/collection-fingerprint.test.node.ts`
Expected: the three rejection tests FAIL because nothing throws. The fingerprint test is expected to PASS already, because `canonicalField` builds its output from named properties. If it fails, remove `defaultValue` from the canonical form in `collection-fingerprint.ts` as part of this task.

- [ ] **Step 3: Implement `validateBlocksDefaults`** and call it from `validateCollections`.

- [ ] **Step 4: Run and confirm all pass**

Run: the command from Step 2, then `pnpm --filter @byline/core test`
Expected: PASS, with no other core test changed.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/config packages/core/src/storage/collection-fingerprint.test.node.ts
git commit -s -m "feat(core): validated static blocks field defaults at boot"
```

---

### Task 3: Admin add-item path

**Files:**
- Test: `packages/admin/src/fields/field-helpers.test.node.ts` (create)
- Modify: none expected. `defaultScalarForField` already calls `resolveFieldDefaultValue`.

**Interfaces:**
- Consumes: Task 1's behaviour through `@byline/core`'s built `dist`.

This task proves that when an editor adds a block or an array item whose fields include a defaulted blocks field, the new item's nested blocks arrive normalised. `blocks-field.tsx:177` and `array-field.tsx:145-149` both fill a new item's fields with `defaultScalarForField`, so a test of that helper covers both without a DOM fixture.

- [ ] **Step 1: Write the test**

```ts
it('returns normalised blocks for a defaulted blocks field', async () => {
  const value = await defaultScalarForField(
    { name: 'sidebar', type: 'blocks', blocks: [stories], defaultValue: [stories] },
    () => ({})
  )
  expect(value).toEqual([{ _id: expect.any(String), _type: 'stories' }])
})

it('returns the placeholder for a blocks field with no default', async () => {
  const field = { name: 'sidebar', type: 'blocks', blocks: [stories] } as const
  expect(await defaultScalarForField(field, () => ({}))).toEqual(placeholderForField(field))
})
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @byline/core build && pnpm --filter @byline/admin exec vitest run --mode=node src/fields/field-helpers.test.node.ts`
Expected: PASS. If the first test fails, the admin is not reaching Task 1's code; find out why before changing `field-helpers.ts`. A stale core `dist` is the usual cause.

- [ ] **Step 3: Type check the admin and the webapp**

Run: `pnpm --filter @byline/admin typecheck && pnpm --filter @byline/webapp typecheck && pnpm byline:generate:check`
Expected: all exit 0, and the generated types are reported as current.

- [ ] **Step 4: Commit**

```bash
git add packages/admin/src/fields/field-helpers.test.node.ts
git commit -s -m "test(admin): covered blocks field defaults on the add-item path"
```

---

### Task 4: Documentation and browser check

**Files:**
- Modify: `docs/04-collections/02-blocks.md`, `docs/04-collections/01-fields.md`, `docs/10-api-reference/03-fields.md`

Use the `writing-docs` skill for the edits.

- [ ] **Step 1: Document the feature.**
  - `02-blocks.md`: a new section, "Default blocks", with the two declaration forms from spec §5.1, the statement that both forms may be mixed, and these limits in the spec's words: the default seeds a new document created in the admin once; it does not apply to documents created through `@byline/client`, the importer or seeds; existing documents are not changed; `array` fields have no equivalent.
  - `01-fields.md`: one paragraph in the default-values coverage that points to the new section.
  - `10-api-reference/03-fields.md`: add `defaultValue` to the `blocks` row of the field table.

- [ ] **Step 2: Check the documentation**

Run: `pnpm docs:check && git diff --check`
Expected: both pass.

- [ ] **Step 3: Browser check, by hand, against `pnpm dev`.** Temporarily add `defaultValue` to a blocks field of a collection in `apps/webapp/byline`, mixing one definition and one explicit item. Do not commit that change. Record what you observed for each line:
  1. Open the create form and do not open the tab that holds the field. Save. Reload the document. The default blocks are present, in the declared order.
  2. On a fresh create form, before saving, open the AI assistant. Its tree lists the seeded blocks.
  3. Before saving, reorder the seeded blocks and remove one. Save and reload. The order and removal persisted, and the removed block did not return.
  4. Open an existing document of the same collection. Its blocks field is unchanged.

- [ ] **Step 4: Run the CI gates that this change can affect**

Run: `pnpm lint && pnpm typecheck && pnpm knip && pnpm knip:exports && pnpm test`
Expected: all exit 0. `pnpm lint` writes fixes; include any it makes. If `knip:exports` flags `NormalizedBlockDefault` or `checkBlocksDefault` as unused exports, stop exporting whichever has no consumer outside its module.

- [ ] **Step 5: Commit**

```bash
git add docs
git commit -s -m "docs: documented default blocks for blocks fields"
```
