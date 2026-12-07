/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { cleanBlockLabel } from '../storage/block-label.js'
import type { FieldSet } from '../@types/index.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * Trim every block's editorial `_label` in a schema-shaped data tree, and
 * remove the key when the label is blank. Mutates `data` in place.
 *
 * A `_label` that is not a string is left alone so that field validation
 * reports it. Only blocks are touched: a field named `_label` in a group or
 * an array item is authored content.
 */
export function normalizeBlockLabels(fields: FieldSet, data: unknown): void {
  if (!isRecord(data)) return
  for (const field of fields) {
    const value = data[field.name]
    if (field.type === 'group') {
      normalizeBlockLabels(field.fields, value)
    } else if (field.type === 'array' && Array.isArray(value)) {
      for (const item of value) normalizeBlockLabels(field.fields, item)
    } else if (field.type === 'blocks' && Array.isArray(value)) {
      for (const item of value) {
        if (!isRecord(item)) continue
        if (typeof item._label === 'string') {
          const label = cleanBlockLabel(item._label)
          if (label === undefined) delete item._label
          else item._label = label
        }
        const block = field.blocks.find((candidate) => candidate.blockType === item._type)
        if (block) normalizeBlockLabels(block.fields, item)
      }
    }
  }
}
