/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { type CollectionDefinition, parseInstancePath } from '@byline/core'

import { listAiAssistTargets } from './targets'
import type { AiAssistTarget } from './types'

/**
 * Server-side checks for the assistant: request targets against the
 * registered definition, and model output against each target field. Nothing
 * here repairs a value; a failed check is reported, never fixed.
 */

export interface ResolvedTarget extends AiAssistTarget {
  /** The submitted value at the target path. */
  value: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Reads the value at a form instance path; `undefined` when it does not resolve. */
export function readInstanceValue(values: Record<string, unknown>, path: string): unknown {
  const parsed = parseInstancePath(path)
  if (!parsed.ok) return undefined
  let cursor: unknown = values
  for (const segment of parsed.segments) {
    if (segment.kind === 'field') {
      cursor = isRecord(cursor) ? cursor[segment.name] : undefined
    } else if (segment.kind === 'id') {
      cursor = Array.isArray(cursor)
        ? cursor.find((item) => isRecord(item) && item._id === segment.id)
        : undefined
    } else if (segment.kind === 'index') {
      cursor = Array.isArray(cursor) ? cursor[segment.index] : undefined
    } else {
      return undefined
    }
    if (cursor === undefined) return undefined
  }
  return cursor
}

/**
 * Every requested path must be one of `listAiAssistTargets(definition,
 * values)`. One invalid path rejects the whole request. Targets come back in
 * request order with their submitted values.
 */
export function resolveRequestTargets(
  definition: CollectionDefinition,
  values: Record<string, unknown>,
  paths: readonly string[]
): { ok: true; targets: ResolvedTarget[] } | { ok: false; message: string } {
  const allowed = new Map(listAiAssistTargets(definition, values).map((t) => [t.path, t]))
  const targets: ResolvedTarget[] = []
  for (const path of paths) {
    const target = allowed.get(path)
    if (!target) {
      return {
        ok: false,
        message: `"${path}" is not an editable text field of this document.`,
      }
    }
    targets.push({ ...target, value: readInstanceValue(values, path) })
  }
  return { ok: true, targets }
}

export type PlainValueCheck =
  | { ok: true; text: string }
  | { ok: false; code: 'invalid-value'; message: string }
  | { ok: false; code: 'too-long'; message: string; length: number; maxLength: number }

/** Checks one model value against its field: a non-empty string within `maxLength`. */
export function checkPlainValue(text: unknown, maxLength: number | undefined): PlainValueCheck {
  if (typeof text !== 'string' || text.trim() === '') {
    return {
      ok: false,
      code: 'invalid-value',
      message: 'The model returned an empty or non-text value.',
    }
  }
  if (maxLength != null && text.length > maxLength) {
    return {
      ok: false,
      code: 'too-long',
      message: `The generated value is longer than this field's limit of ${maxLength} characters.`,
      length: text.length,
      maxLength,
    }
  }
  return { ok: true, text }
}

/**
 * Accounts for a plain-field batch response. A duplicate or unrequested alias
 * makes the whole response untrustworthy. Otherwise the values are mapped by
 * alias; a requested alias absent from the map is missing.
 */
export function checkPlainBatch(
  requested: readonly string[],
  values: ReadonlyArray<{ alias: string; text: unknown }>
): { ok: true; byAlias: Map<string, unknown> } | { ok: false; message: string } {
  const expected = new Set(requested)
  const byAlias = new Map<string, unknown>()
  for (const entry of values) {
    if (byAlias.has(entry.alias)) {
      return { ok: false, message: 'The model response named a field more than once.' }
    }
    if (!expected.has(entry.alias)) {
      return { ok: false, message: 'The model response named a field that was not requested.' }
    }
    byAlias.set(entry.alias, entry.text)
  }
  return { ok: true, byAlias }
}
