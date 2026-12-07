import { v7 as uuidv7 } from 'uuid'

import { isStructureField } from '../@types/field-types.js'
import {
  blockLabelIssue,
  cleanBlockLabel,
  describeBlockLabelIssue,
} from '../storage/block-label.js'
import type {
  Block,
  BlocksField,
  DefaultValue,
  DefaultValueContext,
  FieldSet,
} from '../@types/field-types.js'

function normalizeCtx(ctx?: Partial<DefaultValueContext>): DefaultValueContext {
  return {
    data: ctx?.data ?? {},
    locale: ctx?.locale,
    now: ctx?.now ?? (() => new Date()),
    uuid: ctx?.uuid,
  }
}

export async function resolveDefaultValue<T>(
  defaultValue: DefaultValue<T> | undefined,
  ctx?: Partial<DefaultValueContext>
): Promise<T | undefined> {
  if (defaultValue === undefined) {
    return undefined
  }

  const normalized = normalizeCtx(ctx)

  if (typeof defaultValue === 'function') {
    return (defaultValue as (c: DefaultValueContext) => T | Promise<T>)(normalized)
  }

  return defaultValue
}

export async function resolveFieldDefaultValue(
  field: { defaultValue?: DefaultValue } & Record<string, any>,
  ctx?: Partial<DefaultValueContext>
): Promise<unknown | undefined> {
  const resolved = await resolveDefaultValue(field.defaultValue, ctx)
  // A blocks default is declared as block definitions and/or explicit items.
  // Every caller — the create and singleton routes, and the admin's add-block
  // and add-array-item paths — resolves defaults here, so normalising here
  // gives all of them complete block items with durable ids.
  // A declared blocks default must resolve to a list, so a function default
  // that returns `undefined` is an error and not an absent field. A field
  // that declares no default stays absent.
  if (field.type === 'blocks' && field.defaultValue !== undefined) {
    return normalizeBlocksDefault(field as BlocksField, resolved, normalizeCtx(ctx))
  }
  return resolved
}

/** A block item produced from a blocks field's `defaultValue`. */
interface NormalizedBlockDefault {
  _id: string
  _type: string
  [fieldName: string]: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The block type a default item names, or `undefined` when the item is
 * neither form. `_type` is tested first: a block may declare content fields
 * named `blockType` and `fields`, and an explicit item that sets them must
 * still resolve by its `_type`.
 */
function defaultItemBlockType(item: unknown): string | undefined {
  if (!isRecord(item)) return undefined
  if (typeof item._type === 'string') return item._type
  if (typeof item.blockType === 'string' && Array.isArray(item.fields)) return item.blockType
  return undefined
}

/** The field values an explicit item supplies. A block definition supplies none. */
function explicitValues(item: unknown): Record<string, unknown> {
  if (!isRecord(item) || typeof item._type !== 'string') return {}
  const { _type, _id, _label, ...values } = item
  return values
}

/**
 * Check values that a default supplies for a set of declared fields, looking
 * for blocks fields at any depth: directly, inside a group, or inside the
 * items of an array. Anything else — rich text JSON included — is opaque.
 */
function checkSuppliedValues(
  fields: FieldSet,
  values: Record<string, unknown>,
  prefix: string
): string[] {
  const messages: string[] = []
  for (const child of fields) {
    if (!Object.hasOwn(values, child.name)) continue
    const value = values[child.name]
    const childPrefix = `${prefix} field "${child.name}":`
    if (child.type === 'blocks') {
      messages.push(...checkBlocksDefault(child, value, childPrefix))
    } else if (child.type === 'group' && isRecord(value)) {
      messages.push(...checkSuppliedValues(child.fields, value, childPrefix))
    } else if (child.type === 'array' && Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (isRecord(entry)) {
          messages.push(
            ...checkSuppliedValues(child.fields, entry, `${childPrefix} item ${index + 1}`)
          )
        }
      })
    }
  }
  return messages
}

/**
 * Check the shape of a blocks field's default. Boot validation calls this for
 * static defaults, and normalisation calls it for every resolved default.
 * Blocks that an explicit item supplies for a nested blocks field are checked
 * the same way.
 *
 * Returns one message per problem, each beginning with `prefix`. An empty
 * array means the default is valid.
 */
export function checkBlocksDefault(field: BlocksField, value: unknown, prefix: string): string[] {
  if (!Array.isArray(value)) {
    return [`${prefix} default must be an array of blocks.`]
  }

  const messages: string[] = []
  value.forEach((item, index) => {
    const position = `default item ${index + 1}`
    const type = defaultItemBlockType(item)
    if (type === undefined) {
      messages.push(`${prefix} ${position} must be a block definition or an object with _type.`)
      return
    }
    const block = field.blocks.find((candidate) => candidate.blockType === type)
    if (block === undefined) {
      messages.push(
        `${prefix} ${position} names block type "${type}", which is not in the field's blocks list.`
      )
      return
    }
    const labelIssue = isRecord(item) ? blockLabelIssue(item._label) : undefined
    if (labelIssue) messages.push(`${prefix} ${position}: ${describeBlockLabelIssue(labelIssue)}.`)
    const explicit = explicitValues(item)
    const declared = new Set(block.fields.map((child) => child.name))
    for (const key of Object.keys(explicit)) {
      if (!declared.has(key)) {
        messages.push(
          `${prefix} ${position} sets "${key}", which block "${type}" does not declare.`
        )
      }
    }
    messages.push(...checkSuppliedValues(block.fields, explicit, `${prefix} ${position}`))
  })
  return messages
}

/**
 * Give identity to the composite content a default supplies. A supplied
 * blocks list becomes complete block items, and each supplied array item gets
 * a fresh `_id`; both are reached through groups too. A hard-coded `_id` is
 * always replaced, because every document would otherwise share it. Values of
 * every other field type are returned as written.
 */
async function normalizeSuppliedValues(
  fields: FieldSet,
  values: Record<string, unknown>,
  ctx: DefaultValueContext
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { ...values }
  for (const child of fields) {
    if (!Object.hasOwn(values, child.name)) continue
    const value = values[child.name]
    if (child.type === 'blocks' && Array.isArray(value)) {
      out[child.name] = await buildBlockItems(child, value, ctx)
    } else if (child.type === 'group' && isRecord(value)) {
      out[child.name] = await normalizeSuppliedValues(child.fields, value, ctx)
    } else if (child.type === 'array' && Array.isArray(value)) {
      const items: unknown[] = []
      for (const entry of value) {
        if (!isRecord(entry)) {
          items.push(entry)
          continue
        }
        const { _id, ...rest } = entry
        items.push({
          ...(await normalizeSuppliedValues(child.fields, rest, ctx)),
          _id: ctx.uuid?.() ?? uuidv7(),
        })
      }
      out[child.name] = items
    }
  }
  return out
}

/** Build complete block items from a list that `checkBlocksDefault` has accepted. */
async function buildBlockItems(
  field: BlocksField,
  value: unknown[],
  ctx: DefaultValueContext
): Promise<NormalizedBlockDefault[]> {
  const out: NormalizedBlockDefault[] = []
  for (const item of value) {
    const type = defaultItemBlockType(item) as string
    // Always the registered block, including when the item was a definition
    // object — the field's `blocks` list is the authority for field defaults.
    const block = field.blocks.find((candidate) => candidate.blockType === type) as Block
    const explicit = await normalizeSuppliedValues(block.fields, explicitValues(item), ctx)
    // Own properties only: a declared field named `toString` is not "set"
    // merely because every object inherits that name.
    const label = isRecord(item) ? cleanBlockLabel(item._label) : undefined
    const omitted = block.fields.filter((child) => !Object.hasOwn(explicit, child.name))
    const defaults = await buildInitialDataFromFields(omitted, {
      ...ctx,
      data: { ...ctx.data, ...explicit },
    })
    out.push({
      ...defaults,
      ...explicit,
      _id: ctx.uuid?.() ?? uuidv7(),
      _type: type,
      ...(label === undefined ? {} : { _label: label }),
    })
  }
  return out
}

/**
 * Turn a blocks field's resolved default into complete block items.
 *
 * Each item gets a fresh `_id` (a declared `_id` is replaced, because a
 * static one would be shared by every document) and its `_type`. Fields the
 * item omits take the registered block's own defaults; fields it sets are
 * kept, and their defaults are never evaluated. Blocks and array items that an
 * explicit item supplies for nested fields get fresh ids in the same way.
 */
async function normalizeBlocksDefault(
  field: BlocksField,
  value: unknown,
  ctx: DefaultValueContext
): Promise<NormalizedBlockDefault[]> {
  const messages = checkBlocksDefault(field, value, `Blocks field "${field.name}":`)
  if (messages.length > 0) {
    throw new Error(messages.join(' '))
  }
  return buildBlockItems(field, value as unknown[], ctx)
}

/**
 * Build initial document data from a field list.
 *
 * This is intentionally conservative: it only sets values that are explicitly defaulted
 * (either via `defaultValue` or via nested structure fields that have child defaults).
 */
export async function buildInitialDataFromFields(
  fields: FieldSet,
  ctx?: Partial<DefaultValueContext>
): Promise<Record<string, any>> {
  const normalized = normalizeCtx(ctx)
  const out: Record<string, any> = {}

  for (const field of fields) {
    const currentData = { ...normalized.data, ...out }

    const explicit = await resolveFieldDefaultValue(field, {
      ...normalized,
      data: currentData,
    })

    if (explicit !== undefined) {
      out[field.name] = explicit
      continue
    }

    if (!isStructureField(field)) {
      continue
    }

    // If this is a structure field with child defaults, build a nested default.
    // For arrays we avoid guessing a default shape.
    if (field.type === 'group') {
      // Group fields are represented as a plain object keyed by child field names.
      const nested = await buildInitialDataFromFields(field.fields, {
        ...normalized,
        data: currentData,
      })
      if (Object.keys(nested).length > 0) {
        out[field.name] = nested
      }
    }
  }

  return out
}
