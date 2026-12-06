/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type {
  AdaptGeneratedValueResult,
  AdaptGeneratedValueTarget,
  Field,
  RichTextField,
} from '@byline/core'
import type { SerializedEditorState } from 'lexical'

import { defaultEditorConfig } from './field/config/default'
import { defaultExtensionsList } from './field/config/default-extensions'
import { resolveEditorConfig } from './field/config/resolve-editor-config'
import { normalizeValue } from './field/normalize/normalize-value'
import { capabilitiesFor } from './scan/capability-manifest'
import type { EditorConfig } from './field/config/types'

/** Reason codes a caller may translate. */
export const ADAPT_REFUSED_UNSUPPORTED = 'unsupported-content'
export const ADAPT_REFUSED_UNMEASURABLE = 'editor-not-measurable'
export const ADAPT_REFUSED_INVALID = 'invalid-value'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A node is an object with a string `type`; `children`, when present, is an array of nodes. */
const isNode = (value: unknown): boolean => {
  if (!isObject(value) || typeof value.type !== 'string') return false
  if (value.children === undefined) return true
  return Array.isArray(value.children) && value.children.every(isNode)
}

/**
 * The shape the serialiser produces, as far as the adaptation walk relies on
 * it: a `root` node with a `children` array, and well-formed nodes below. Not
 * a schema check of each node type.
 */
const isEditorState = (value: unknown): value is SerializedEditorState =>
  isObject(value) &&
  isObject(value.root) &&
  value.root.type === 'root' &&
  Array.isArray(value.root.children) &&
  isNode(value.root)

/**
 * Builds the adapter for one registered editor. `baked` is that editor's
 * configuration from `lexicalEditor(configure)`, or undefined for the package
 * defaults.
 *
 * The accepted node types depend on the field's effective configuration, so
 * they are measured per field: the schema field's `editorConfig` is merged
 * over the baked configuration with the same `resolveEditorConfig` the live
 * editor uses, and the node set is read from an editor built and disposed by
 * `capabilitiesFor`. That needs a DOM, which the admin has. Results are
 * cached per field definition.
 */
export function createGeneratedValueAdapter(baked: EditorConfig | undefined) {
  const supportedByField = new WeakMap<Field, ReadonlySet<string> | null>()

  const supportedTypes = (target: AdaptGeneratedValueTarget): ReadonlySet<string> | null => {
    const cached = supportedByField.get(target.field)
    if (cached !== undefined) return cached
    let measured: ReadonlySet<string> | null = null
    try {
      const resolved = resolveEditorConfig(
        (target.field as RichTextField).editorConfig as EditorConfig | undefined,
        baked ?? defaultEditorConfig
      )
      const config =
        resolved.extensions != null
          ? resolved
          : { ...resolved, extensions: defaultExtensionsList() }
      const capabilities = capabilitiesFor(target.collectionPath, target.fieldPath, config)
      measured = capabilities.supportedTypes ? new Set(capabilities.supportedTypes) : null
    } catch {
      measured = null
    }
    supportedByField.set(target.field, measured)
    return measured
  }

  return async (
    value: unknown,
    target: AdaptGeneratedValueTarget
  ): Promise<AdaptGeneratedValueResult> => {
    if (!isEditorState(value)) return { status: 'refused', reason: ADAPT_REFUSED_INVALID }
    const supported = supportedTypes(target)
    if (supported == null) return { status: 'refused', reason: ADAPT_REFUSED_UNMEASURABLE }
    const result = normalizeValue(value, supported)
    if (result.status === 'unchanged') return { status: 'ok', value }
    if (result.status === 'adapted') return { status: 'ok', value: result.value }
    return { status: 'refused', reason: ADAPT_REFUSED_UNSUPPORTED }
  }
}
