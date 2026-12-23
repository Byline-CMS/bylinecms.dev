/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  type Field,
  type FileField,
  type ImageField,
  isArrayField,
  isBlocksField,
  isGroupField,
} from '../@types/field-types.js'
import type { CollectionDefinition } from '../@types/collection-types.js'

/**
 * Predicate: does this field carry an `upload` config? True for any
 * `image` / `file` field with an `upload` block declared.
 */
export function isUploadField(field: Field): field is (ImageField | FileField) & {
  upload: NonNullable<(ImageField | FileField)['upload']>
} {
  return (field.type === 'image' || field.type === 'file') && field.upload != null
}

/**
 * Walk the field set and return every upload-capable image/file field
 * on the collection, recursing into `group` / `array` / `blocks`
 * structure fields. Used by the delete path, the upload-route resolver,
 * and any UI that needs to reason about "is this collection
 * upload-capable, and which fields take uploads?"
 *
 * Field names are the upload transport's selector, so two different
 * upload fields in one collection may not share a name; configuration
 * validation rejects that (see {@link findAmbiguousUploadFields}). The same
 * field definition reached through more than one path, for example one
 * block used by two blocks fields, is listed once per path here.
 */
export function getUploadFields(
  definition: Pick<CollectionDefinition, 'fields'>
): (ImageField | FileField)[] {
  const found: (ImageField | FileField)[] = []
  collectUploadFields(definition.fields, found)
  return found
}

function collectUploadFields(fields: readonly Field[], found: (ImageField | FileField)[]): void {
  for (const field of fields) {
    if (isUploadField(field)) {
      found.push(field)
    } else if (isGroupField(field) || isArrayField(field)) {
      collectUploadFields(field.fields, found)
    } else if (isBlocksField(field)) {
      for (const block of field.blocks) {
        collectUploadFields(block.fields, found)
      }
    }
  }
}

/** An upload-capable field and the declaration path that reaches it. */
interface UploadFieldDeclaration {
  field: ImageField | FileField
  /** Declaration path, for example `content.photoBlock.image`. */
  path: string
}

/**
 * Every upload-capable field on the collection with its declaration path,
 * in declaration order.
 */
function getUploadFieldDeclarations(
  definition: Pick<CollectionDefinition, 'fields'>
): UploadFieldDeclaration[] {
  const found: UploadFieldDeclaration[] = []
  collectUploadFieldDeclarations(definition.fields, '', found)
  return found
}

function collectUploadFieldDeclarations(
  fields: readonly Field[],
  prefix: string,
  found: UploadFieldDeclaration[]
): void {
  for (const field of fields) {
    const path = `${prefix}${field.name}`
    if (isUploadField(field)) {
      found.push({ field, path })
    } else if (isGroupField(field) || isArrayField(field)) {
      collectUploadFieldDeclarations(field.fields, `${path}.`, found)
    } else if (isBlocksField(field)) {
      for (const block of field.blocks) {
        collectUploadFieldDeclarations(block.fields, `${path}.${block.blockType}.`, found)
      }
    }
  }
}

/**
 * The distinct upload-capable fields on the collection. A field definition
 * reached through several declaration paths counts once.
 */
export function getDistinctUploadFields(
  definition: Pick<CollectionDefinition, 'fields'>
): (ImageField | FileField)[] {
  return [...new Set(getUploadFieldDeclarations(definition).map((entry) => entry.field))]
}

/**
 * Upload field names that select more than one field definition, with the
 * declaration path of each. An upload names its target by field name alone,
 * so such a name would select the first definition and apply its storage,
 * limits and hooks to the others. Empty when every name is unambiguous.
 */
export function findAmbiguousUploadFields(
  definition: Pick<CollectionDefinition, 'fields'>
): { name: string; paths: string[] }[] {
  const byName = new Map<string, Map<ImageField | FileField, string>>()
  for (const { field, path } of getUploadFieldDeclarations(definition)) {
    const definitions = byName.get(field.name) ?? new Map<ImageField | FileField, string>()
    if (!definitions.has(field)) definitions.set(field, path)
    byName.set(field.name, definitions)
  }
  return [...byName]
    .filter(([, definitions]) => definitions.size > 1)
    .map(([name, definitions]) => ({ name, paths: [...definitions.values()] }))
}

/**
 * The upload-capable field an upload names. This is the one rule for
 * selecting an upload's target: the host uses it to choose the storage
 * provider and core uses it to validate and store the file, so both always
 * act on the same definition. Returns `undefined` when no upload-capable
 * field has the name.
 */
export function resolveUploadFieldByName(
  definition: Pick<CollectionDefinition, 'fields'>,
  name: string
): ImageField | FileField | undefined {
  return getDistinctUploadFields(definition).find((field) => field.name === name)
}

/**
 * Convenience: does this collection have at least one upload-capable
 * image/file field at any nesting depth? Replaces the old
 * `definition.upload != null` discriminator that "this collection is
 * an upload collection / media library."
 */
export function hasUploadField(definition: Pick<CollectionDefinition, 'fields'>): boolean {
  return getUploadFields(definition).length > 0
}
