/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { FileStoreVariant } from '../@types/index.js'

// Data structures for flattened field data -- these align closely with the
// shapes of the field data tables (textStore, numericStore, etc.), but have a
// more convenient shape for use in the flatten / reconstruct functions.
interface BaseFlattenedFieldData {
  locale: string
  field_path: string[]
}

interface FlattenedTextFieldValue extends BaseFlattenedFieldData {
  field_type: 'text'
  value: string
}

interface FlattenedNumericFieldValue extends BaseFlattenedFieldData {
  field_type: 'numeric'
  number_type: 'integer' | 'float' | 'decimal'
  value_float?: number
  value_integer?: number
  value_decimal?: string
}

interface FlattenedBooleanFieldValue extends BaseFlattenedFieldData {
  field_type: 'boolean'
  value: boolean
}

interface FlattenedDateTimeFieldValue extends BaseFlattenedFieldData {
  field_type: 'datetime'
  date_type: 'datetime' | 'date' | 'time'
  value_time?: string
  // Both adapters' ordinary read path (`normalize-row.ts`, mysql and pg
  // alike, as of task 13b) and the Zod schema builder's `z.coerce.date()`
  // for form/API input hand this a `Date`, so `Date` covers every value
  // that reaches `flattenFieldSetData` through the validated API surface.
  // The `string` arm stays for the documented direct-`db.commands.*`
  // escape hatch (seeds, migrations, internal tooling — see AGENTS.md,
  // "Storage And Lifecycle") that can call `createDocumentVersion` with
  // hand-built field-set data bypassing Zod entirely, e.g. a raw
  // `'YYYY-MM-DD'` or ISO string. `storage-insert.ts`'s `toDateOnlyString`
  // / `toDate` (pg) and `toDate` (mysql) tolerate both shapes on purpose.
  value_date?: Date | string
  value_timestamp_tz?: Date | string
}

interface FlattenedFileFieldValue extends BaseFlattenedFieldData {
  field_type: 'file'
  file_id: string
  filename: string
  original_filename: string
  mime_type: string
  file_size: number
  storage_provider: string
  storage_path: string
  storage_url?: string
  file_hash?: string
  storage_validator_kind?: string
  storage_validator_value?: string
  image_width?: number
  image_height?: number
  image_format?: string
  processing_status?: string
  thumbnail_generated?: boolean
  variants?: FileStoreVariant[]
}

interface FlattenedRelationFieldValue extends BaseFlattenedFieldData {
  field_type: 'relation'
  target_document_id: string
  target_collection_id: string
  relationship_type?: string
  cascade_delete?: boolean
}

interface FlattenedJsonFieldValue extends BaseFlattenedFieldData {
  field_type: 'json'
  value: unknown // JSON-serializable data
  // json_schema?: object
  // object_keys?: string[]
}

interface FlattenedMetaFieldValue extends BaseFlattenedFieldData {
  field_type: 'meta'
  type: 'array_item' | 'group'
  item_id: string
  /**
   * The row's opaque metadata payload. A block row holds `{ label }` when the
   * editor has labelled the block (see `block-label.ts`); otherwise `null`.
   */
  meta?: Record<string, unknown> | null
}

export type FlattenedFieldValue =
  | FlattenedTextFieldValue
  | FlattenedNumericFieldValue
  | FlattenedBooleanFieldValue
  | FlattenedDateTimeFieldValue
  | FlattenedFileFieldValue
  | FlattenedRelationFieldValue
  | FlattenedJsonFieldValue
  | FlattenedMetaFieldValue

// Standardized field value structure for unified processing
export interface UnifiedFieldValue {
  id: string
  document_version_id: string
  collection_id: string
  field_type: string
  field_path: string
  field_name: string
  locale: string
  parent_path: string | null

  // Value fields - only one will be populated per row
  text_value: string | null
  boolean_value: boolean | null
  json_value: any | null

  // Specialized fields for complex types
  date_type: string | null
  value_date: Date | null
  value_time: string | null
  value_timestamp_tz: Date | null

  // File or Image fields
  file_id: string | null
  filename: string | null
  original_filename: string | null
  mime_type: string | null
  // BIGINT values returned through the raw UNION query arrive as strings.
  file_size: number | string | null
  storage_provider: string | null
  storage_path: string | null
  storage_url: string | null
  file_hash: string | null
  storage_validator_kind: string | null
  storage_validator_value: string | null
  image_width: number | null
  image_height: number | null
  image_format: string | null
  processing_status: string | null
  thumbnail_generated: boolean | null
  variants: FileStoreVariant[] | null

  // Relation fields
  target_document_id: string | null
  target_collection_id: string | null
  relationship_type: string | null
  cascade_delete: boolean | null

  // JSON fields
  json_schema: string | null
  object_keys: string[] | null

  // Numeric field type info
  number_type: string | null
  value_integer: number | null
  value_decimal: string | null
  value_float: number | null

  // Meta fields
  meta_type: string | null
  meta_item_id: string | null
  /** The meta row's payload, when the read path carries meta rows as unified rows. */
  meta_payload?: Record<string, unknown> | null
}
