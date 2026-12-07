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
      current = parent[key]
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
      if (parent == null) {
        throw new Error('ensurePath encountered null/undefined parent before field segment')
      }

      // If this field is followed by an index/id segment, it represents
      // an array-like field (e.g. "content[0]", "reviews[id=...]"),
      // so initialise it as [] when missing. Otherwise initialise as {}.
      const isArrayLikeNext = next && (next.kind === 'index' || next.kind === 'id')
      if (parent[key] === undefined || parent[key] === null) {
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

function applyFieldPatch(doc: any, patch: FieldPatch) {
  const segments = parsePatchPath(patch.path)
  if (segments.length === 0) {
    // Covers both an empty path and one that did not parse.
    throw new Error(
      `Empty or unparseable path for field patch: ${JSON.stringify(patch.path ?? '')}`
    )
  }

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

function resolveArrayAtPath(doc: any, path: PatchPath): any[] {
  const segments = parsePatchPath(path)
  const { parent, key } = ensurePath(doc, segments)
  if (key === null) {
    throw new Error('Array path must point to an array field')
  }
  if (!Array.isArray(parent[key])) {
    parent[key] = []
  }
  return parent[key]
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

function applyArrayPatch(doc: any, patch: ArrayPatch, definition: CollectionDefinition) {
  const array = resolveArrayAtPath(doc, patch.path)

  if (patch.kind === 'array.insert') {
    const index = patch.index ?? array.length
    array.splice(index, 0, patch.item)
  } else if (patch.kind === 'array.move') {
    const index = resolveItemIndex(array, patch.itemId)

    if (index === -1) {
      throw new Error(`array.move: item with idOrIndex=${patch.itemId} not found`)
    }

    const [moved] = array.splice(index, 1)
    const toIndex = patch.toIndex ?? array.length
    array.splice(toIndex, 0, moved)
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
    const { doc: updated, errors } = applyPatches(definition, current, patch.patches)
    if (errors.length > 0) {
      throw new Error(
        `array.updateItem produced nested errors: ${errors.map((e) => e.message).join('; ')}`
      )
    }
    array[index] = updated
  }
}

/**
 * Whether `path` addresses a schema-declared blocks field in this document.
 *
 * The walk follows the document beside the schema, because a block's child
 * fields depend on the `_type` of the item the path selects. It is exact where
 * `resolveFieldForPath` is best-effort, and it creates nothing in the document.
 */
function isBlocksFieldAtPath(definition: CollectionDefinition, doc: any, path: PatchPath): boolean {
  let fields: readonly Field[] | undefined = definition.fields
  let field: Field | undefined
  let data: any = doc

  for (const segment of parsePatchPath(path)) {
    if (segment.kind === 'field') {
      // A field segment directly after a list would skip the item selector.
      if (field && field.type !== 'group') return false
      field = fields?.find((candidate) => candidate.name === segment.key)
      if (!field) return false
      data = data?.[segment.key]
      if (field.type === 'group') fields = field.fields
      continue
    }
    if (!field || !Array.isArray(data)) return false
    const item =
      segment.kind === 'index'
        ? data[segment.index]
        : data.find((candidate) => candidate && candidate._id === segment.id)
    if (field.type === 'array') fields = field.fields
    else if (field.type === 'blocks')
      fields = field.blocks.find((block) => block.blockType === item?._type)?.fields
    else return false
    if (!fields) return false
    field = undefined
    data = item
  }

  return field?.type === 'blocks'
}

function applyBlockPatch(doc: any, patch: BlockPatch, definition: CollectionDefinition) {
  if (patch.kind === 'block.setLabel') {
    // The label is a property of a block. An array item may declare authored
    // fields named `_label` or `_type`, so the item's shape cannot stand in
    // for the schema: the path itself must be a declared blocks field.
    if (!isBlocksFieldAtPath(definition, doc, patch.path)) {
      throw new Error(`block.setLabel: path "${patch.path}" is not a blocks field`)
    }
    if (patch.label !== null && typeof patch.label !== 'string') {
      throw new Error('block.setLabel: label must be text or null')
    }
  }

  // Blocks are just arrays of objects with stable ids under the hood.
  const array = resolveArrayAtPath(doc, patch.path)

  if (patch.kind === 'block.add') {
    const _id = crypto.randomUUID()
    const base: any = { _id, _type: patch.blockType }
    if (patch.initialValue && typeof patch.initialValue === 'object') {
      Object.assign(base, patch.initialValue)
    }
    const index = patch.index ?? array.length
    array.splice(index, 0, base)
  } else if (patch.kind === 'block.move') {
    const index = array.findIndex((item) => item && item._id === patch.blockId)
    if (index === -1) {
      throw new Error(`block.move: block with id=${patch.blockId} not found`)
    }
    const [item] = array.splice(index, 1)
    const toIndex = Math.max(0, Math.min(patch.toIndex, array.length))
    array.splice(toIndex, 0, item)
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
    const fieldPatch: FieldSetPatch = {
      kind: 'field.set',
      path: patch.fieldPath,
      value: patch.value,
    }
    const { doc: updated, errors } = applyPatches(definition, block, [fieldPatch])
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

// Main entry point: apply all patches against a cloned document.
export function applyPatches(
  definition: CollectionDefinition,
  doc: Record<string, any>,
  patches: DocumentPatch[]
): ApplyPatchesResult {
  const working = structuredClone(doc)
  const errors: ApplyPatchesResult['errors'] = []
  const warnings: ApplyPatchesResult['warnings'] = []

  patches.forEach((patch, index) => {
    try {
      // Best-effort schema-aware validation: warn (but don't reject) patches
      // whose paths do not resolve against the collection definition. This is
      // intentionally conservative — the resolver only understands a subset of
      // the path grammar, so a null result does not necessarily mean the path
      // is invalid.
      const resolvedField = resolveFieldForPath(definition, patch.path)
      if (!resolvedField) {
        warnings.push({
          index,
          message: `Patch path could not be resolved against schema: ${String(patch.path ?? '')}`,
          patch,
        })
      }

      if (patch.kind === 'field.set' || patch.kind === 'field.clear') {
        applyFieldPatch(working, patch)
      } else if (
        patch.kind === 'array.insert' ||
        patch.kind === 'array.move' ||
        patch.kind === 'array.remove' ||
        patch.kind === 'array.updateItem'
      ) {
        applyArrayPatch(working, patch, definition)
      } else if (
        patch.kind === 'block.add' ||
        patch.kind === 'block.move' ||
        patch.kind === 'block.remove' ||
        patch.kind === 'block.updateField' ||
        patch.kind === 'block.setLabel'
      ) {
        applyBlockPatch(working, patch, definition)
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

  return { doc: working, errors, warnings }
}
