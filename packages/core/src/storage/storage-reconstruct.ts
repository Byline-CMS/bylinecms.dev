/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Dialect-free document reconstruction shared by the SQL storage adapters.
 *
 * Each adapter reads a version's store rows (the `UNION ALL` over the typed
 * store tables) and its `store_meta` rows with its own SQL, then hands them
 * here to become a document's `fields`. Nothing in this module touches a
 * database or a driver, so the PostgreSQL and MySQL adapters share one copy
 * of the rules: one language decision per version (`resolveReadLocale`),
 * localized-toggle conversion, and strict-or-lenient restore warnings.
 */

import { ERR_DATABASE } from '../lib/errors.js'
import { getLogger } from '../lib/logger.js'
import {
  deriveVersionLocaleLedger,
  resolveReadLocale,
  type VersionLocaleLedger,
} from './locale-resolution.js'
import { conversionLocales } from './localized-toggle.js'
import {
  extractFlattenedFieldValue,
  restoreFieldSetData,
  type UnavailableBlock,
} from './storage-restore.js'
import type { CollectionDefinition } from '../@types/collection-types.js'
import type { LocaleVisibility, MissingLocalePolicy } from '../@types/db-types.js'
import type { FlattenedStore } from '../@types/store-types.js'
import type { FlattenedFieldValue, UnifiedFieldValue } from './storage-row-types.js'

/** A `store_meta` row: a group or array/block item's identity at a path. */
export interface StoredMetaRow {
  type: string
  path: string
  item_id: string
  meta: Record<string, any> | null
}

/** The language-decision inputs a read has already gathered for a version. */
interface VersionLocaleContext {
  visibility?: LocaleVisibility
  ledger?: VersionLocaleLedger
  availableLocales?: readonly string[]
  /**
   * The read loaded only some store tables (selective field loading). A
   * map-shaped read then adds the ledger's locales to the conversion set,
   * since the loaded rows may not show every locale (spec 4.1, decision 7).
   */
  projected?: boolean
}

export interface ReconstructStoredFieldsInput {
  /** The version's store rows, from the adapter's typed-store union. */
  rows: UnifiedFieldValue[]
  definition: CollectionDefinition
  /** A concrete content locale, or `'all'` for the per-locale map shape. */
  locale: string
  /** The installation default, the floor when a document has no `source_locale`. */
  defaultContentLocale: string
  metaRows?: readonly StoredMetaRow[]
  /** Return restore warnings instead of throwing on them. */
  lenient?: boolean
  onMissingLocale?: MissingLocalePolicy
  sourceLocale?: string | null
  localeContext?: VersionLocaleContext
  identity?: { documentId: string; versionId: string }
}

export interface ReconstructStoredFieldsResult {
  fields: any
  warnings: string[]
  unavailableBlocks: UnavailableBlock[]
  resolvedLocale: string | null
  localeAgnostic: boolean
}

/**
 * The locale priority chain for fallback resolution: `[requested, floor]`,
 * deduplicated when both are the same. The floor is the document's own
 * `source_locale` when known, otherwise the installation default.
 */
function buildLocaleChain(
  requestedLocale: string | undefined,
  sourceLocale: string | null | undefined,
  defaultContentLocale: string
): string[] {
  const floor = sourceLocale ?? defaultContentLocale
  const requested = requestedLocale ?? floor
  return requested === floor ? [requested] : [requested, floor]
}

/**
 * Reconstruct a version's `fields` from its store rows using schema-aware
 * restoration. Meta rows are converted to flattened entries so that
 * `restoreFieldSetData` can inject `_id` and `_type` for blocks and array
 * items inline.
 *
 * When `lenient` is false (the default), any restore warnings are promoted to
 * a thrown `ERR_DATABASE`. When `lenient` is true, the caller receives the
 * partial reconstruction and the warnings, and decides how to surface them
 * (the admin edit path renders a "best-effort load" banner).
 */
export function reconstructStoredFields({
  rows: unifiedFieldValues,
  definition,
  locale,
  defaultContentLocale,
  metaRows,
  lenient = false,
  onMissingLocale,
  sourceLocale,
  localeContext,
  identity,
}: ReconstructStoredFieldsInput): ReconstructStoredFieldsResult {
  const flattenedData: FlattenedFieldValue[] = unifiedFieldValues.map((row) =>
    extractFlattenedFieldValue(row)
  )

  if (metaRows) {
    for (const meta of metaRows) {
      flattenedData.push({
        locale: 'all',
        field_path: meta.path.split('.'),
        field_type: 'meta',
        type: meta.type as 'group' | 'array_item',
        item_id: meta.item_id,
        meta: meta.meta,
      })
    }
  }

  // One language decision per version, made from the whole version before
  // any field projection (`resolveReadLocale` in `@byline/core`). The
  // completeness ledger covers every store table, so a projected read decides
  // exactly as a full read would; a version with no ledger rows (written
  // before the ledger and not yet backfilled) derives one from the loaded
  // rows. Omitted visibility is `'editorial'`: direct adapter reads are
  // trusted primitives. Under `'public'`, an exact read of an ineligible
  // locale withholds every value of a currently localized field, judged by
  // the field's declaration rather than the row's stored locale (see
  // `withholdLocalized` below). `'all'` keeps the per-locale map shape.
  // The selected version's ledger, derived from the loaded rows only when
  // the version has no ledger rows. Also the source of `localeAgnostic`,
  // which every reconstructed result reports, multi-locale reads included.
  const floor = sourceLocale ?? defaultContentLocale
  const ledger = localeContext?.ledger ?? deriveVersionLocaleLedger(flattenedData, floor)
  let resolveLocale: string | undefined
  let resolvedLocale: string | null = null
  let withholdLocalized = false
  if (locale !== 'all') {
    const decision = resolveReadLocale({
      locale,
      chain: buildLocaleChain(locale, sourceLocale, defaultContentLocale),
      onMissingLocale,
      eligibility: {
        visibility: localeContext?.visibility ?? 'editorial',
        sourceLocale: floor,
        ledger,
        advertiseLocales: definition.advertiseLocales === true,
        availableLocales: localeContext?.availableLocales ?? [],
      },
    })
    resolveLocale = decision.restoreLocale
    resolvedLocale = decision.resolvedLocale
    withholdLocalized = decision.withholdLocalized
  }
  // Rows written under a previous `localized` flag are converted by
  // restore (spec 4.1, 4.2): a now-shared field reads its source-locale
  // row, and a map-shaped read reports a now-localized field's shared row
  // under every locale in the conversion set. A full read loads every store
  // table, so its loaded rows give the exact set; a projected read also
  // takes the ledger's locales (decision 7). Withholding is judged by each
  // field's current declaration inside restore (4.2a), not by row locale.
  const loadedLocales = flattenedData.map((row) => row.locale)
  const { data, warnings, unavailableBlocks } = restoreFieldSetData(
    definition.fields,
    flattenedData,
    resolveLocale,
    identity ? { collectionPath: definition.path, ...identity } : undefined,
    {
      sourceLocale: floor,
      conversionLocales: conversionLocales(
        localeContext?.projected ? [...loadedLocales, ...ledger.availableLocales] : loadedLocales,
        floor
      ),
      withholdLocalized,
    }
  )

  if (!lenient && warnings.length > 0) {
    throw ERR_DATABASE({
      message: `document reconstruction failed with ${warnings.length} warnings`,
      details: { reason: 'document_reconstruction_failed', warnings },
    }).log(getLogger())
  }

  return {
    fields: data,
    warnings,
    unavailableBlocks,
    resolvedLocale,
    localeAgnostic: ledger.localeAgnostic,
  }
}

/**
 * Convert typed-store union rows back into the `FlattenedStore` shape that
 * non-reconstructed reads return.
 */
export function unionRowsToFlattenedStores(unionRowValues: UnifiedFieldValue[]): FlattenedStore[] {
  return unionRowValues.map((row) => {
    const baseValue = {
      field_path: row.field_path,
      field_name: row.field_name,
      locale: row.locale,
      parent_path: row.parent_path ?? undefined,
    }

    switch (row.field_type) {
      case 'text':
        return {
          ...baseValue,
          field_type: 'text' as const,
          value: row.text_value,
        }

      case 'richText':
        return {
          ...baseValue,
          field_type: 'richText' as const,
          value: row.json_value,
        }

      case 'numeric':
        return {
          ...baseValue,
          field_type: row.number_type as 'float' | 'integer' | 'decimal',
          number_type: row.number_type,
          value_integer: row.value_integer,
          value_decimal: row.value_decimal,
          value_float: row.value_float,
        }

      case 'boolean':
        return {
          ...baseValue,
          field_type: 'boolean' as const,
          value: row.boolean_value,
        }

      case 'time':
      case 'date':
      case 'datetime':
        return {
          ...baseValue,
          field_type: row.date_type as 'time' | 'date' | 'datetime',
          date_type: row.date_type,
          value_time: row.value_time,
          value_date: row.value_date,
          value_timestamp_tz: row.value_timestamp_tz,
        }

      case 'image':
      case 'file':
        return {
          ...baseValue,
          field_type: row.field_type as 'image' | 'file',
          file_id: row.file_id,
          filename: row.filename,
          original_filename: row.original_filename,
          mime_type: row.mime_type,
          file_size: row.file_size,
          storage_provider: row.storage_provider,
          storage_path: row.storage_path,
          storage_url: row.storage_url,
          file_hash: row.file_hash,
          storage_validator_kind: row.storage_validator_kind,
          storage_validator_value: row.storage_validator_value,
          image_width: row.image_width,
          image_height: row.image_height,
          image_format: row.image_format,
          processing_status: row.processing_status,
          thumbnail_generated: row.thumbnail_generated,
        }

      case 'relation':
        return {
          ...baseValue,
          field_type: 'relation' as const,
          target_document_id: row.target_document_id,
          target_collection_id: row.target_collection_id,
          relationship_type: row.relationship_type,
          cascade_delete: row.cascade_delete,
        }

      default:
        throw ERR_DATABASE({
          message: `unknown field type: ${row.field_type}`,
          details: { fieldType: row.field_type },
        }).log(getLogger())
    }
  }) as FlattenedStore[]
}
