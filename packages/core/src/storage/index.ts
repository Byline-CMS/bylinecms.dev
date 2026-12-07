/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

export {
  BLOCK_LABEL_MAX_LENGTH,
  type BlockLabelErrorCode,
  blockLabelIssue,
  cleanBlockLabel,
} from './block-label.js'
export { fingerprintCollection } from './collection-fingerprint.js'
export { CONTENT_HASH_PATTERN, isSameStorageValidator } from './content-hash.js'
export {
  assertDocumentVersionParent,
  type DocumentVersionParentAssertion,
  type DocumentVersionParentConflictReason,
} from './document-version-parent.js'
export {
  ALL_STORE_TYPES,
  type FieldStoreKind,
  type FieldStoreMapping,
  fieldTypeToStore,
  fieldTypeToStoreType,
  type StoreType,
} from './field-store-map.js'
export {
  deriveVersionLocaleLedger,
  resolveLocaleVisibility,
  resolveReadLocale,
  type VersionLocaleLedger,
} from './locale-resolution.js'
export {
  conversionLocales,
  findLocalizationMismatches,
  type LocalizationMismatch,
  type VersionFieldLocale,
} from './localized-toggle.js'
export { flattenFieldSetData } from './storage-flatten.js'
export {
  reconstructStoredFields,
  type StoredMetaRow,
  unionRowsToFlattenedStores,
} from './storage-reconstruct.js'
export {
  extractFlattenedFieldValue,
  type RestoreOptions,
  type RestoreResult,
  restoreFieldSetData,
  type UnavailableBlock,
} from './storage-restore.js'
export { resolveStoreTypes } from './storage-utils.js'
export { type ColumnDef, storeColumnManifest, storeTableNames } from './store-manifest.js'
export type { FlattenedFieldValue, UnifiedFieldValue } from './storage-row-types.js'
