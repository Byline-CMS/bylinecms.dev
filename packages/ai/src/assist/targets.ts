/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  type CollectionDefinition,
  type Field,
  formatInstancePath,
  type PathSegment,
} from '@byline/core'

import { extractTextNodes } from './text-nodes'
import type { AiAssistFieldType, AiAssistTarget } from './types'

type Values = Record<string, any>
type Trail = AiAssistTarget['trail']

const TRAIL_LABEL_MAX = 60

const isRecord = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const truncate = (text: string): string =>
  text.length > TRAIL_LABEL_MAX ? `${text.slice(0, TRAIL_LABEL_MAX - 1)}…` : text

/**
 * Mirrors the admin's condition handling: a predicate that throws leaves the
 * field visible.
 */
function isVisible(field: Field, data: Values, sibling: Values): boolean {
  if (!field.condition) return true
  try {
    return Boolean(field.condition(data, sibling))
  } catch {
    return true
  }
}

function isEmptyValue(fieldType: AiAssistFieldType, value: unknown): boolean {
  if (value == null) return true
  if (fieldType === 'richText') {
    try {
      return extractTextNodes(value).length === 0
    } catch {
      return true
    }
  }
  return typeof value === 'string' ? value === '' : false
}

/** First non-empty text-like value of an item, for its trail label. */
function firstText(fields: readonly Field[], item: Values): string {
  for (const field of fields) {
    if (field.type !== 'text' && field.type !== 'textArea') continue
    const value = item[field.name]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

function itemLabel(base: string, fields: readonly Field[], item: Values): string {
  const text = firstText(fields, item)
  return truncate(text ? `${base}: ${text}` : base)
}

/**
 * Lists the fields the assistant may target, in form order, with their form
 * instance paths. Descends into groups and existing array and block items;
 * excludes read-only fields (and anything beneath a read-only ancestor) and
 * fields whose condition evaluates false.
 */
export function listAiAssistTargets(
  definition: CollectionDefinition,
  values: Record<string, unknown>
): AiAssistTarget[] {
  const targets: AiAssistTarget[] = []

  const walk = (
    fields: readonly Field[],
    scope: Values,
    prefix: readonly PathSegment[],
    trail: Trail
  ): void => {
    for (const field of fields) {
      if (field.readOnly) continue
      if (!isVisible(field, values, scope)) continue

      const segments: PathSegment[] = [...prefix, { kind: 'field', name: field.name }]
      const value = scope[field.name]

      switch (field.type) {
        case 'text':
        case 'textArea':
        case 'richText': {
          targets.push({
            path: formatInstancePath(segments),
            fieldType: field.type,
            label: field.label ?? field.name,
            localized: field.localized === true,
            empty: isEmptyValue(field.type, value),
            ...(field.validation?.maxLength != null
              ? { maxLength: field.validation.maxLength }
              : {}),
            trail,
          })
          break
        }
        case 'group':
          walk(field.fields, isRecord(value) ? value : {}, segments, trail)
          break
        case 'array':
        case 'blocks': {
          if (!Array.isArray(value)) break
          for (const item of value) {
            if (!isRecord(item) || typeof item._id !== 'string') continue
            const itemSegments: PathSegment[] = [...segments, { kind: 'id', id: item._id }]
            const itemPath = formatInstancePath(itemSegments)
            let itemFields: readonly Field[]
            let base: string
            let editorLabel: string | undefined
            if (field.type === 'blocks') {
              const block = field.blocks.find((b) => b.blockType === item._type)
              if (!block) continue
              itemFields = block.fields
              base = block.label ?? block.blockType
              if (typeof item._label === 'string' && item._label.trim() !== '') {
                editorLabel = item._label.trim()
              }
            } else {
              itemFields = field.fields
              base = field.label ?? field.name
            }
            walk(itemFields, item, itemSegments, [
              ...trail,
              // An editor's label is shown whole beside the block type, so it
              // is not passed through `truncate` as a derived label is.
              editorLabel === undefined
                ? { path: itemPath, label: itemLabel(base, itemFields, item) }
                : { path: itemPath, label: editorLabel, detail: base },
            ])
          }
          break
        }
        default:
          break
      }
    }
  }

  walk(definition.fields, values as Values, [], [])
  return targets
}
