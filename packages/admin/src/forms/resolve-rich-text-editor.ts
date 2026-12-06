/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type {
  BlockAdminConfig,
  Field,
  FieldAdminConfig,
  RichTextEditorComponent,
} from '@byline/core'
import { parseInstancePath } from '@byline/core'

export interface ResolvedRichTextEditor {
  editor: RichTextEditorComponent
  field: Field
  fieldAdmin?: FieldAdminConfig
}

/**
 * Finds the editor component that renders the rich-text field at an instance
 * path, without the field being mounted. It follows the same rules as the
 * field renderer: a per-field admin override (`FieldAdminConfig.editor`) wins,
 * otherwise the site-wide registration applies.
 *
 * Field admin maps are keyed by dotted, index-free schema paths that never
 * cross a blocks field; inside a block item the map comes from that block
 * type's admin config, chosen by the live item's `_type`.
 *
 * Returns `undefined` when the path does not lead to a rich-text field or no
 * editor is registered for it.
 */
export function resolveRichTextEditorAt(input: {
  definitions: readonly Field[] | undefined
  values: unknown
  path: string
  fieldAdmin: Record<string, FieldAdminConfig> | undefined
  blockAdmin: readonly BlockAdminConfig[] | undefined
  siteEditor: RichTextEditorComponent | undefined
}): ResolvedRichTextEditor | undefined {
  const parsed = parseInstancePath(input.path)
  if (!parsed.ok || input.definitions == null) return undefined

  let candidates: readonly Field[] | undefined = input.definitions
  let adminMap = input.fieldAdmin
  let key = ''
  let container: Field | undefined
  let leaf: Field | undefined
  let value: any = input.values

  for (const segment of parsed.segments) {
    if (segment.kind === 'field') {
      const field: Field | undefined = candidates?.find((c) => c.name === segment.name)
      if (field == null) return undefined
      key = key ? `${key}.${segment.name}` : segment.name
      value = value?.[segment.name]
      container = field
      leaf = field
      candidates = field.type === 'group' || field.type === 'array' ? field.fields : undefined
      continue
    }

    if (segment.kind === 'index' || segment.kind === 'id') {
      const item = Array.isArray(value)
        ? segment.kind === 'index'
          ? value[segment.index]
          : value.find(
              (candidate) =>
                candidate != null && typeof candidate === 'object' && candidate._id === segment.id
            )
        : undefined
      value = item
      leaf = undefined
      if (container?.type === 'blocks') {
        const blockType = item != null && typeof item === 'object' ? item._type : undefined
        candidates = container.blocks.find((block) => block.blockType === blockType)?.fields
        // A block's fields take their admin from the block type, keyed afresh.
        adminMap = input.blockAdmin?.find((entry) => entry.blockType === blockType)?.fields
        key = ''
      }
      continue
    }

    return undefined
  }

  if (leaf == null || leaf.type !== 'richText') return undefined
  const fieldAdmin = adminMap?.[key]
  const editor = fieldAdmin?.editor ?? input.siteEditor
  if (editor == null) return undefined
  return { editor, field: leaf, ...(fieldAdmin ? { fieldAdmin } : {}) }
}
