// Core implementation of the patch engine

import { isBlocksField, isStructureField } from '../@types/field-types.js'
import { parseInstancePath } from '../paths/parse-path.js'
import { cleanBlockLabel } from '../storage/block-label.js'
import type { CollectionDefinition } from '../@types/collection-types.js'
import type { BlocksField, Field } from '../@types/field-types.js'
import type {
  ApplyPatchesResult,
  ArrayPatch,
  BlockPatch,
  DocumentPatch,
  FieldPatch,
  FieldSetPatch,
  PatchPath,
} from './patch-types.js'

interface PathSegmentField {
  kind: 'field'
  key: string
}

interface PathSegmentIndex {
  kind: 'index'
  index: number
}

interface PathSegmentId {
  kind: 'id'
  id: string
}

type PathSegment = PathSegmentField | PathSegmentIndex | PathSegmentId

// Instance-path grammar — see `@byline/core` `paths/`. Patch paths address
// items, so they carry selectors and no block type (the item holds `_type`).
//
// Historical shapes, unchanged:
// - "foo.bar" -> [{field: 'foo'}, {field: 'bar'}]
// - "reviews[0].rating" -> [{field: 'reviews'}, {index: 0}, {field: 'rating'}]
// - "reviews[id=abc].rating" -> [{field: 'reviews'}, {id: 'abc'}, {field: 'rating'}]
// - "content[id=xyz]" -> [{field: 'content'}, {id: 'xyz'}]
export function parsePatchPath(path: PatchPath): PathSegment[] {
  if (!path) return []

  const parsed = parseInstancePath(String(path))
  // An unparseable path yields no segments, so callers reject the patch
  // rather than applying it somewhere else. The previous hand-rolled parser
  // was lenient — `"a["` produced `[field: 'a']`, and the patch was then
  // applied at `a`, a path the client never addressed. Silent misapplication
  // is a worse failure than a rejected patch.
  if (!parsed.ok) return []

  return parsed.segments.map((segment) =>
    segment.kind === 'field'
      ? // The grammar names this `name`; the patch resolver has always called
        // it `key`. Renamed at the boundary rather than churning consumers.
        ({ kind: 'field', key: segment.name } satisfies PathSegment)
      : (segment as PathSegment)
  )
}

// Very small, best-effort resolver that walks the CollectionDefinition to find
// the field targeted by a patch path. This is intentionally conservative and
// currently only understands top-level fields and simple nested paths.
export function resolveFieldForPath(
  definition: CollectionDefinition | null | undefined,
  path: PatchPath
): Field | null {
  if (!definition || !path) return null

  const segments = parsePatchPath(path)
  if (segments.length === 0) return null

  const [first, ...rest] = segments
  if (first?.kind !== 'field') return null

  let current: Field | undefined = definition.fields.find((f) => f.name === first.key)
  if (!current) return null

  for (const segment of rest) {
    if (!current) return null

    if (segment.kind === 'index') {
      // Index segments step into array/block children
      if (isStructureField(current)) {
        // For array/blocks fields, stay at the container level
        // so the next field segment can find a child field.
        continue
      }
      return null
    } else if (segment.kind === 'field') {
      if (isBlocksField(current)) {
        // BlocksField: search across all blocks' child fields by name.
        // The segment may match a field in any of the block variants.
        const blocksField = current as BlocksField
        let found: Field | undefined
        for (const block of blocksField.blocks ?? []) {
          found = block.fields.find((f) => f.name === segment.key)
          if (found) break
        }
        current = found
      } else if (isStructureField(current) && current.fields) {
        // Search child fields — handles array and group
        current = current.fields.find((f) => f.name === segment.key)
      } else {
        return null
      }
    } else if (segment.kind === 'id') {
      // ID-addressed arrays/blocks — stay at current level
      if (isStructureField(current)) {
        continue
      }
      return null
    }
  }

  return current ?? null
}

/**
 * What a patch path addresses once it is followed through the schema.
 *
 * - `field`: a declared field, at any depth.
 * - `item`: one item of an array or blocks field. `fields` is the field set
 *   that item carries: the array's own, or the block's, chosen by its `_type`.
 */
type PatchTarget =
  | { kind: 'field'; field: Field }
  | { kind: 'item'; list: Field; fields: readonly Field[] }

function ownValue(container: unknown, key: string | number): unknown {
  return container != null && typeof container === 'object' && Object.hasOwn(container, key)
    ? (container as Record<string | number, unknown>)[key]
    : undefined
}

/**
 * Follow a patch path through the schema, beside the document it addresses.
 *
 * The document is needed because a block's child fields depend on the `_type`
 * of the item the path selects. The walk is exact: a path that names an
 * undeclared field, steps below a value field, or selects an item of something
 * that is not a list does not resolve, and the patch is rejected. It creates
 * nothing in the document.
 */
function resolvePatchTarget(
  rootFields: readonly Field[],
  doc: unknown,
  segments: readonly PathSegment[]
): PatchTarget | null {
  let fields: readonly Field[] = rootFields
  let field: Field | undefined
  let item: { list: Field; fields: readonly Field[] } | undefined
  let data: unknown = doc

  for (const segment of segments) {
    if (segment.kind === 'field') {
      // Only a group has named children. A field segment directly after a list
      // would skip the item selector; after a value field it addresses nothing.
      if (field && field.type !== 'group') return null
      const next = fields.find((candidate) => candidate.name === segment.key)
      if (!next) return null
      field = next
      item = undefined
      data = ownValue(data, segment.key)
      if (field.type === 'group') fields = field.fields
      continue
    }

    if (!field) return null
    const selected = Array.isArray(data)
      ? segment.kind === 'index'
        ? data[segment.index]
        : data.find((candidate) => candidate && candidate._id === segment.id)
      : undefined

    let itemFields: readonly Field[] | undefined
    if (field.type === 'array') itemFields = field.fields
    else if (field.type === 'blocks') {
      const blockType = ownValue(selected, '_type')
      itemFields = field.blocks.find((block) => block.blockType === blockType)?.fields
    }
    if (!itemFields) return null

    item = { list: field, fields: itemFields }
    fields = itemFields
    field = undefined
    data = selected
  }

  if (field) return { kind: 'field', field }
  if (item) return { kind: 'item', ...item }
  return null
}

function describePath(path: PatchPath): string {
  return JSON.stringify(String(path ?? ''))
}

/** Parse a patch path, refusing an empty or unparseable one. */
function requireSegments(path: PatchPath): PathSegment[] {
  const segments = parsePatchPath(path)
  if (segments.length === 0) {
    // Covers both an empty path and one that did not parse.
    throw new Error(`Empty or unparseable path for patch: ${describePath(path)}`)
  }
  return segments
}

function requireTarget(
  fields: readonly Field[],
  doc: unknown,
  path: PatchPath,
  segments: readonly PathSegment[]
): PatchTarget {
  const target = resolvePatchTarget(fields, doc, segments)
  if (!target) {
    throw new Error(`Patch path does not resolve against the schema: ${describePath(path)}`)
  }
  return target
}

function getBySegments(
  root: any,
  segments: PathSegment[]
): { parent: any; key: string | number | null } {
  let current = root
  let parent: any = null
  let key: string | number | null = null

  for (const segment of segments) {
    parent = current
    if (parent == null) {
      break
    }

    if (segment.kind === 'field') {
      key = segment.key
      current = ownValue(parent, key)
    } else if (segment.kind === 'index') {
      if (!Array.isArray(parent)) {
        throw new Error(`Expected array when resolving index segment in path`)
      }
      key = segment.index
      current = parent[segment.index]
    } else if (segment.kind === 'id') {
      if (!Array.isArray(parent)) {
        throw new Error(`Expected array when resolving id segment in path`)
      }
      const foundIndex = parent.findIndex((item: any) => item && item._id === segment.id)
      if (foundIndex === -1) {
        throw new Error(`Item with id=${segment.id} not found in array`)
      }
      key = foundIndex
      current = parent[foundIndex]
    }
  }

  return { parent, key }
}

function ensurePath(
  root: any,
  segments: PathSegment[]
): { parent: any; key: string | number | null } {
  if (segments.length === 0) {
    return { parent: root, key: null }
  }

  let current = root
  let parent: any = null
  let key: string | number | null = null

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!
    const next = segments[i + 1]
    parent = current

    if (segment.kind === 'field') {
      key = segment.key
      if (parent == null || typeof parent !== 'object') {
        throw new Error('ensurePath encountered a non-object parent before field segment')
      }

      // If this field is followed by an index/id segment, it represents
      // an array-like field (e.g. "content[0]", "reviews[id=...]"),
      // so initialise it as [] when missing. Otherwise initialise as {}.
      // Only the document's own keys count as present: an inherited member of
      // the same name is not document data.
      const isArrayLikeNext = next && (next.kind === 'index' || next.kind === 'id')
      const existing = ownValue(parent, key)
      if (existing === undefined || existing === null) {
        parent[key] = isArrayLikeNext ? [] : {}
      }
      current = parent[key]
    } else if (segment.kind === 'index') {
      if (parent == null) {
        throw new Error('ensurePath encountered null/undefined parent before index segment')
      }
      if (!Array.isArray(parent)) {
        throw new Error('ensurePath expected array parent for index segment')
      }
      key = segment.index
      if (parent[key] === undefined || parent[key] === null) {
        parent[key] = {}
      }
      current = parent[key]
    } else if (segment.kind === 'id') {
      if (parent == null) {
        throw new Error('ensurePath encountered null/undefined parent before id segment')
      }
      if (!Array.isArray(parent)) {
        throw new Error('ensurePath expected array parent for id segment')
      }
      let idx = parent.findIndex((item: any) => item && item._id === segment.id)
      if (idx === -1) {
        idx = parent.length
        parent.push({ _id: segment.id })
      }
      key = idx
      current = parent[idx]
    }
  }

  return { parent, key }
}

function applyFieldPatch(fields: readonly Field[], doc: any, patch: FieldPatch) {
  const segments = requireSegments(patch.path)
  // A field patch may address a declared field or one item of a list.
  requireTarget(fields, doc, patch.path, segments)

  if (patch.kind === 'field.set') {
    const { parent, key } = ensurePath(doc, segments)
    if (key === null) throw new Error('Invalid target for field.set')
    ;(parent as any)[key] = patch.value
  } else if (patch.kind === 'field.clear') {
    const { parent, key } = getBySegments(doc, segments)
    if (parent && key !== null && Object.hasOwn(parent, key)) {
      if (Array.isArray(parent) && typeof key === 'number') {
        parent.splice(key, 1)
      } else {
        delete (parent as any)[key]
      }
    }
  }
}

/**
 * Resolve the list a structural patch addresses.
 *
 * Path resolution and operation compatibility are separate checks. A path can
 * name a perfectly good text field and still be the wrong target for
 * `array.insert`, so the resolved field's type is checked against the patch
 * family: array operations apply to array and blocks fields (blocks are lists
 * of items with stable ids, and the editor reorders them with array patches),
 * block operations to blocks fields only.
 */
function resolveListAtPath(
  fields: readonly Field[],
  doc: any,
  patch: ArrayPatch | BlockPatch
): { array: any[]; list: Field } {
  const segments = requireSegments(patch.path)
  const target = requireTarget(fields, doc, patch.path, segments)
  const family = patch.kind.startsWith('block.') ? 'block' : 'array'
  const compatible =
    target.kind === 'field' &&
    (target.field.type === 'blocks' || (family === 'array' && target.field.type === 'array'))
  if (!compatible) {
    throw new Error(
      `${patch.kind}: path ${describePath(patch.path)} is not ${
        family === 'block' ? 'a blocks field' : 'an array or blocks field'
      }`
    )
  }

  // The target is a declared field, so the last segment names it. Create the
  // containers above it, then read the field itself without creating a value:
  // a missing list starts empty, and anything else stored there is left alone.
  const last = segments[segments.length - 1]!
  if (last.kind !== 'field') {
    throw new Error('Array path must point to an array field')
  }
  let parent: any = doc
  if (segments.length > 1) {
    const above = ensurePath(doc, segments.slice(0, -1))
    parent = above.parent[above.key as string | number]
  }
  const key = last.key
  const existing = ownValue(parent, key)
  if (existing === undefined || existing === null) {
    parent[key] = []
  } else if (!Array.isArray(existing)) {
    throw new Error(`${patch.kind}: value at ${describePath(patch.path)} is not a list`)
  }
  return { array: parent[key], list: target.field }
}

/** The field set one item of `list` carries, or null for an unknown block type. */
function itemFieldsOf(list: Field, item: unknown): readonly Field[] | null {
  if (list.type === 'array') return list.fields
  if (list.type === 'blocks') {
    const blockType = ownValue(item, '_type')
    return list.blocks.find((block) => block.blockType === blockType)?.fields ?? null
  }
  return null
}

function clampIndex(index: number | undefined, length: number): number {
  if (index === undefined || !Number.isFinite(index)) return length
  return Math.max(0, Math.min(Math.trunc(index), length))
}

/**
 * Resolve an `itemId` to an array index: stable `_id` match first, then —
 * only when `itemId` is a *pure* integer string — an index fallback for
 * items that have no stable id yet (e.g. added client-side by an older
 * admin that did not assign `_id` at add time). The strict `^\d+$` test
 * matters: `Number.parseInt` accepts leading digits, so a real-but-absent
 * uuid like `'3f2a…'` would otherwise silently resolve to index 3 and the
 * patch would hit the wrong item.
 *
 * Returns -1 when the item cannot be located either way.
 */
function resolveItemIndex(array: any[], itemId: string): number {
  const byId = array.findIndex((item) => item && item._id === itemId)
  if (byId !== -1) return byId
  if (/^\d+$/.test(itemId)) {
    const index = Number.parseInt(itemId, 10)
    if (index >= 0 && index < array.length) return index
  }
  return -1
}

function applyArrayPatch(fields: readonly Field[], doc: any, patch: ArrayPatch) {
  const { array, list } = resolveListAtPath(fields, doc, patch)

  if (patch.kind === 'array.insert') {
    array.splice(clampIndex(patch.index, array.length), 0, patch.item)
  } else if (patch.kind === 'array.move') {
    const index = resolveItemIndex(array, patch.itemId)

    if (index === -1) {
      throw new Error(`array.move: item with idOrIndex=${patch.itemId} not found`)
    }

    const [moved] = array.splice(index, 1)
    array.splice(clampIndex(patch.toIndex, array.length), 0, moved)
  } else if (patch.kind === 'array.remove') {
    const index = resolveItemIndex(array, patch.itemId)
    if (index === -1) {
      // Removal is idempotent — an item that is already gone stays gone.
      // (Historically this branch also swallowed a client bug where the
      // admin sent a positional id for `_id`-carrying items; the admin now
      // sends `_id` and the index fallback above covers id-less items, so
      // reaching here should be rare.)
      return
    }
    array.splice(index, 1)
  } else if (patch.kind === 'array.updateItem') {
    const index = array.findIndex((item) => item && item._id === patch.itemId)
    if (index === -1) {
      throw new Error(`array.updateItem: item with id=${patch.itemId} not found`)
    }
    const current = array[index]
    // Nested patch paths are relative to the item, so they resolve against the
    // item's own fields rather than the collection's.
    const itemFields = itemFieldsOf(list, current)
    if (!itemFields) {
      throw new Error(`array.updateItem: item with id=${patch.itemId} has an unknown block type`)
    }
    const { doc: updated, errors } = applyPatchList(itemFields, current, patch.patches)
    if (errors.length > 0) {
      throw new Error(
        `array.updateItem produced nested errors: ${errors.map((e) => e.message).join('; ')}`
      )
    }
    array[index] = updated
  }
}

function applyBlockPatch(fields: readonly Field[], doc: any, patch: BlockPatch) {
  if (patch.kind === 'block.setLabel') {
    if (patch.label !== null && typeof patch.label !== 'string') {
      throw new Error('block.setLabel: label must be text or null')
    }
  }

  // Blocks are just arrays of objects with stable ids under the hood. An array
  // item may declare authored fields named `_label` or `_type`, so the item's
  // shape cannot stand in for the schema: `resolveListAtPath` requires the
  // path itself to be a declared blocks field.
  const { array, list } = resolveListAtPath(fields, doc, patch)

  if (patch.kind === 'block.add') {
    const _id = crypto.randomUUID()
    const base: any = { _id, _type: patch.blockType }
    if (patch.initialValue && typeof patch.initialValue === 'object') {
      Object.assign(base, patch.initialValue)
    }
    array.splice(clampIndex(patch.index, array.length), 0, base)
  } else if (patch.kind === 'block.move') {
    const index = array.findIndex((item) => item && item._id === patch.blockId)
    if (index === -1) {
      throw new Error(`block.move: block with id=${patch.blockId} not found`)
    }
    const [item] = array.splice(index, 1)
    array.splice(clampIndex(patch.toIndex, array.length), 0, item)
  } else if (patch.kind === 'block.remove') {
    const index = array.findIndex((item) => item && item._id === patch.blockId)
    if (index === -1) {
      return
    }
    array.splice(index, 1)
  } else if (patch.kind === 'block.updateField') {
    const index = array.findIndex((item) => item && item._id === patch.blockId)
    if (index === -1) {
      throw new Error(`block.updateField: block with id=${patch.blockId} not found`)
    }
    const block = array[index]
    const blockFields = itemFieldsOf(list, block)
    if (!blockFields) {
      throw new Error(`block.updateField: block with id=${patch.blockId} has an unknown block type`)
    }
    const fieldPatch: FieldSetPatch = {
      kind: 'field.set',
      path: patch.fieldPath,
      value: patch.value,
    }
    const { doc: updated, errors } = applyPatchList(blockFields, block, [fieldPatch])
    if (errors.length > 0) {
      throw new Error(
        `block.updateField produced nested errors: ${errors.map((e) => e.message).join('; ')}`
      )
    }
    array[index] = updated
  } else if (patch.kind === 'block.setLabel') {
    const block = array.find((item) => item && item._id === patch.blockId)
    if (!block) {
      throw new Error(`block.setLabel: block with id=${patch.blockId} not found`)
    }
    // Trimmed here, but not cut to the limit: field validation reports an
    // over-long label with its stable code.
    const label = cleanBlockLabel(patch.label)
    if (label === undefined) delete block._label
    else block._label = label
  }
}

/**
 * Apply patches against a cloned value whose shape `fields` describes: a
 * document's field data, or one array or block item for nested patches.
 *
 * Every patch path must resolve through `fields`, and the patch family must
 * suit the field it resolves to. A patch that fails either check is reported
 * in `errors` and changes nothing.
 */
function applyPatchList(
  fields: readonly Field[],
  doc: Record<string, any>,
  patches: DocumentPatch[]
): ApplyPatchesResult {
  const working = structuredClone(doc)
  const errors: ApplyPatchesResult['errors'] = []

  patches.forEach((patch, index) => {
    try {
      if (patch.kind === 'field.set' || patch.kind === 'field.clear') {
        applyFieldPatch(fields, working, patch)
      } else if (
        patch.kind === 'array.insert' ||
        patch.kind === 'array.move' ||
        patch.kind === 'array.remove' ||
        patch.kind === 'array.updateItem'
      ) {
        applyArrayPatch(fields, working, patch)
      } else if (
        patch.kind === 'block.add' ||
        patch.kind === 'block.move' ||
        patch.kind === 'block.remove' ||
        patch.kind === 'block.updateField' ||
        patch.kind === 'block.setLabel'
      ) {
        applyBlockPatch(fields, working, patch)
      } else {
        errors.push({
          index,
          message: `Unsupported patch kind: ${(patch as { kind: string }).kind}`,
          patch,
        })
      }
    } catch (err) {
      errors.push({
        index,
        message: err instanceof Error ? err.message : 'Unknown patch error',
        patch,
      })
    }
  })

  // `warnings` stays in the result for compatibility. An unresolved path used
  // to be a warning; it is now an error, so nothing produces one.
  return { doc: working, errors, warnings: [] }
}

// Main entry point: apply all patches against a cloned document.
export function applyPatches(
  definition: CollectionDefinition,
  doc: Record<string, any>,
  patches: DocumentPatch[]
): ApplyPatchesResult {
  return applyPatchList(definition.fields, doc, patches)
}
