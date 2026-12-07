/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { v7 as uuidv7 } from 'uuid'

import { ERR_DATABASE } from '../lib/errors.js'
import { getLogger } from '../lib/logger.js'
import { isCanonicalNumericValue } from '../services/normalize-numeric-fields.js'
import { cleanBlockLabel, encodeBlockMeta } from './block-label.js'
import type {
  Field,
  FieldSet,
  RelatedDocumentValue,
  StoredFileValue,
  ValueField,
} from '../@types/index.js'
import type { FlattenedFieldValue } from './storage-row-types.js'

// ------------------------------------------------------------------------------
// Flattening logic: take a document's nested field data and flatten it into an
// array of field values with associated metadata such as field path and locale.
// ------------------------------------------------------------------------------

/**
 * Main entrypoint for flattening a document's (nested) field data into a flat
 * array of field values.
 *
 * @param fields - The field definitions for the collection.
 * @param data - The document's field data to flatten.
 * @param locale - The locale to flatten for (or 'all' to flatten all locales).
 */
export const flattenFieldSetData = (
  fields: FieldSet,
  data: unknown,
  locale: string
): FlattenedFieldValue[] => {
  return Array.from(flattenFieldSetDataGen(fields, data, locale))
}

/**
 * Flatten data for a FieldSet (Field[]) -- this could be the top-level field
 * data for a document, or the data inside a group, array or blocks field.
 *
 * @param fields - The field definitions for the current field set.
 * @param data - The field data for the current field set.
 * @param locale - The locale to flatten for (or 'all' to flatten all locales).
 * @param parent_path - The path segments leading up to the current field set.
 * @returns
 */
function* flattenFieldSetDataGen(
  fields: FieldSet,
  data: unknown,
  locale: string,
  parent_path: string[] = []
): Generator<FlattenedFieldValue> {
  if (data == null) {
    return
  }

  const fieldData = data as Record<string, unknown>
  for (const field of fields) {
    yield* flattenFieldDataGen(field, fieldData[field.name], locale, [...parent_path, field.name])
  }
}

/**
 * Flatten data for a single field.
 *
 * @param field - The field definition for the current field.
 * @param data - The field data for the current field.
 * @param locale - The locale to flatten for (or 'all' to flatten all locales).
 * @param field_path - The path segments up to and including the current field.
 * @returns
 */
function* flattenFieldDataGen(
  field: Field,
  data: unknown,
  locale: string,
  field_path: string[]
): Generator<FlattenedFieldValue> {
  // Virtual fields are never persisted. The value participated in the write
  // pipeline (patches applied it, lifecycle hooks saw and could act on it),
  // but no store_* row is written, so reads reconstruct the field as absent
  // and the next editing session starts clean. This is the single
  // enforcement point for the `virtual` contract — every nesting level
  // (top-level, group children, array items, block fields) funnels through
  // this function, and a virtual structure field omits its whole subtree.
  // See `BaseField.virtual` in @byline/core.
  if (field.virtual === true) {
    return
  }

  // Treat `null` the same as `undefined` — a removed/cleared field emits no
  // storage rows for the new version, so reads reconstruct as absent. Without
  // this guard, downstream value extractors (relation, file/image, group,
  // localized) dereference `null` and crash.
  if (data == null) {
    return
  }

  // Group fields are simple -- just use flattenFieldSetDataGen.  It will handle
  // adding the appropriate field names to field_path.
  if (field.type === 'group') {
    yield* flattenFieldSetDataGen(field.fields, data, locale, field_path)
  }

  // For array fields, we must emit a single FlattenedMetaFieldData for each
  // item to capture the item's stable ID, and then flatten the fields within
  // each item using flattenFieldSetDataGen().
  else if (field.type === 'array') {
    const items = data as ({ _id?: string } & Record<string, unknown>)[]
    for (let i = 0; i < items.length; i++) {
      // biome-ignore lint/style/noNonNullAssertion: i is always in-bounds
      const { _id, ...item_data } = items[i]!
      const item_path = [...field_path, `${i}`]

      yield {
        locale: 'all',
        field_path: item_path,
        field_type: 'meta',
        type: 'array_item',
        item_id: _id ?? uuidv7(),
        meta: null,
      }

      yield* flattenFieldSetDataGen(field.fields, item_data, locale, item_path)
    }
  }

  // Blocks are similar to arrays, but with an additional type discriminator for
  // block variants.
  else if (field.type === 'blocks') {
    const items = data as ({ _id?: string; _type: string; _label?: unknown } & Record<
      string,
      unknown
    >)[]
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item == null || typeof item !== 'object' || Array.isArray(item)) {
        throw ERR_DATABASE({
          message: `${field_path.join('.')}[${i}]: Block item is missing or must be an object`,
          details: { fieldPath: field_path, index: i },
        })
      }
      // `_label` is the editor's label for this block: identity metadata held
      // in the meta row's payload, never flattened as field data.
      const { _id, _type, _label, ...item_data } = item
      const item_path = [...field_path, `${i}`, _type]

      const block = field.blocks.find((f) => f.blockType === _type)
      if (!block) {
        throw ERR_DATABASE({
          message: `invalid block type: ${_type}`,
          details: { blockType: _type },
        }).log(getLogger())
      }

      yield {
        locale: 'all',
        field_path: item_path,
        field_type: 'meta',
        type: 'group',
        item_id: _id ?? uuidv7(),
        meta: encodeBlockMeta(cleanBlockLabel(_label)),
      }

      yield* flattenFieldSetDataGen(block.fields, item_data, locale, item_path)
    }
  }

  // Ordered multi-target relation: emit one relation row per item at an
  // indexed path (`<field>.0`, `<field>.1`, …), mirroring the array path
  // convention. `restoreFieldSetData` reassembles the ordered array.
  // Relations are non-localized, so every row carries locale 'all'. Identity
  // is the `targetDocumentId` (the widget dedups), so no `store_meta` rows are
  // needed. Must intercept before the generic value branch, which would
  // otherwise read the whole array as a single relation value.
  else if (field.type === 'relation' && field.hasMany) {
    const items = data as RelatedDocumentValue[]
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item == null) continue
      yield flattenValueFieldData(field, [...field_path, `${i}`], item, 'all')
    }
  }

  // Handle localized fields separately.
  else if (field.localized) {
    // If locale is 'all', data is expected to be an object that maps locales to
    // the corresponding localized values, and we emit a separate
    // FlattenedFieldData for each.
    if (locale === 'all') {
      const localizedData = data as Record<string, unknown>
      for (const [locale, value] of Object.entries(localizedData)) {
        if (value !== undefined) {
          yield flattenValueFieldData(field, field_path, value, locale)
        }
      }
    }

    // If locale is not 'all', data is expected to be a single localized value
    // for the specified locale, and we emit a single FlattenedFieldData for
    // that locale.
    else {
      yield flattenValueFieldData(field, field_path, data, locale)
    }
  }

  // For non-localized fields, data is expected to be the (non-localized) field
  // value, and we emit a single FlattenedFieldData with locale 'all'.
  else {
    yield flattenValueFieldData(field, field_path, data, 'all')
  }
}

const flattenValueFieldData = (
  field: ValueField,
  field_path: string[],
  value: unknown,
  locale: string
): FlattenedFieldValue => {
  const field_type = field.type

  switch (field_type) {
    case 'text':
    case 'textArea':
    case 'code':
    case 'select':
      return {
        locale,
        field_path,
        field_type: 'text',
        value: value as string,
      }

    case 'float':
      assertCanonicalNumericValue(field_type, value, field_path)
      return {
        locale,
        field_path,
        field_type: 'numeric',
        number_type: 'float',
        value_float: value as number,
      }

    case 'integer':
      assertCanonicalNumericValue(field_type, value, field_path)
      return {
        locale,
        field_path,
        field_type: 'numeric',
        number_type: 'integer',
        value_integer: value as number,
      }

    case 'counter':
      if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
        throwNonCanonicalNumericValue(field_type, value, field_path)
      }
      return {
        locale,
        field_path,
        field_type: 'numeric',
        number_type: 'integer',
        value_integer: value,
      }

    case 'decimal':
      assertCanonicalNumericValue(field_type, value, field_path)
      return {
        locale,
        field_path,
        field_type: 'numeric',
        number_type: 'decimal',
        value_decimal: value as string,
      }

    case 'boolean':
    case 'checkbox':
      return {
        locale,
        field_path,
        field_type: 'boolean',
        value: value as boolean,
      }

    case 'time':
      return {
        locale,
        field_path,
        field_type: 'datetime',
        date_type: 'time',
        value_time: value as string,
      }

    case 'date':
      return {
        locale,
        field_path,
        field_type: 'datetime',
        date_type: 'date',
        value_date: value as Date,
      }

    case 'datetime':
      return {
        locale,
        field_path,
        field_type: 'datetime',
        date_type: 'datetime',
        value_timestamp_tz: value as Date,
      }

    case 'file':
    case 'image': {
      const v = value as StoredFileValue
      return {
        locale,
        field_path,
        field_type: 'file',
        file_id: v.fileId,
        filename: v.filename,
        original_filename: v.originalFilename,
        mime_type: v.mimeType,
        file_size: v.fileSize,
        storage_provider: v.storageProvider,
        storage_path: v.storagePath,
        storage_url: v.storageUrl,
        file_hash: v.fileHash,
        storage_validator_kind: v.storageValidator?.kind,
        storage_validator_value: v.storageValidator?.value,
        image_width: v.imageWidth,
        image_height: v.imageHeight,
        image_format: v.imageFormat,
        processing_status: v.processingStatus,
        thumbnail_generated: v.thumbnailGenerated,
        variants: v.variants?.map((variant) => ({
          name: variant.name,
          storage_path: variant.storagePath,
          storage_url: variant.storageUrl,
          width: variant.width,
          height: variant.height,
          format: variant.format,
        })),
      }
    }

    case 'relation': {
      const v = value as RelatedDocumentValue
      return {
        locale,
        field_path,
        field_type: 'relation',
        target_document_id: v.targetDocumentId,
        target_collection_id: v.targetCollectionId,
        relationship_type: v.relationshipType,
        cascade_delete: v.cascadeDelete,
      }
    }

    case 'richText':
    case 'json':
    case 'object':
      return {
        locale,
        field_path,
        field_type: 'json',
        value,
      }

    default:
      throw ERR_DATABASE({
        message: `unsupported field type: ${field_type}`,
        details: { fieldType: field_type },
      }).log(getLogger())
  }
}

function assertCanonicalNumericValue(
  fieldType: 'integer' | 'float' | 'decimal',
  value: unknown,
  fieldPath: string[]
): asserts value is number | string {
  if (!isCanonicalNumericValue(fieldType, value)) {
    throwNonCanonicalNumericValue(fieldType, value, fieldPath)
  }
}

function throwNonCanonicalNumericValue(
  fieldType: 'integer' | 'float' | 'decimal' | 'counter',
  value: unknown,
  fieldPath: string[]
): never {
  throw ERR_DATABASE({
    message: `non-canonical ${fieldType} value reached storage at '${fieldPath.join('.')}'`,
    details: { path: fieldPath.join('.'), fieldType, value },
  })
}
