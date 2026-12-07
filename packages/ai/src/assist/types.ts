/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { z } from 'zod'

import { PROVIDERS, type Provider } from '../@types'

export type AiAssistMode = 'create' | 'modify'
export type AiAssistPreset = 'summary' | 'translate'
export type AiAssistFieldType = 'text' | 'textArea' | 'richText'

export interface AiAssistModelChoice {
  provider: Provider
  model: string
}

export interface AiAssistModelOption extends AiAssistModelChoice {
  label: string
}

export interface AiAssistRequest {
  collectionPath: string
  documentId: string | null
  locale: string
  mode: AiAssistMode
  instruction: string
  preset?: AiAssistPreset
  /** Form instance paths, e.g. `content[id=abc].body`. */
  targets: string[]
  values: Record<string, unknown>
  model?: AiAssistModelChoice
}

export type AiAssistFailureCode =
  | 'invalid-value'
  | 'too-long'
  | 'empty-source'
  | 'no-text'
  | 'coverage'
  | 'too-large'
  | 'generation-failed'
  | 'provider-error'
  | 'aborted'

export type AiAssistEvent =
  | { type: 'context'; richTextIncluded: boolean; truncated: boolean }
  | { type: 'unit.start'; unit: number; paths: string[] }
  | { type: 'delta'; unit: number; text: string }
  | { type: 'result'; path: string; value: unknown }
  | { type: 'skipped'; path: string; code: AiAssistFailureCode; message: string }
  | { type: 'failed'; path: string; code: AiAssistFailureCode; message: string }
  | { type: 'done'; usage: { inputTokens: number; outputTokens: number } }
  | { type: 'error'; message: string }

export interface AiAssistDiscovery {
  /**
   * The viewer holds `ai.use` and the document ability for this form, and at
   * least one model is usable.
   */
  enabled: boolean
  models: AiAssistModelOption[]
  defaultModel: AiAssistModelChoice | null
}

export interface AiAssistTarget {
  path: string
  fieldType: AiAssistFieldType
  label: string
  localized: boolean
  empty: boolean
  maxLength?: number
  /**
   * Enclosing block and array items, outermost first. For a block that an
   * editor has labelled, `label` is that label and `detail` is the block
   * type's label; neither is shortened. Otherwise `detail` is absent.
   */
  trail: Array<{ path: string; label: string; detail?: string }>
}

/** The portable transport contract. The host implements it; the assistant consumes it. */
export interface AiAssistTransport {
  discover(input: { collectionPath: string; documentId: string | null }): Promise<AiAssistDiscovery>
  run(request: AiAssistRequest, signal: AbortSignal): AsyncIterable<AiAssistEvent>
}

export const aiAssistRequestSchema = z.object({
  collectionPath: z.string().min(1),
  documentId: z.string().nullable(),
  locale: z.string().min(1),
  mode: z.enum(['create', 'modify']),
  instruction: z.string().trim().min(3),
  preset: z.enum(['summary', 'translate']).optional(),
  targets: z
    .array(z.string().min(1))
    .min(1)
    .refine((targets) => new Set(targets).size === targets.length, {
      message: 'Target paths must be unique.',
    }),
  values: z.record(z.string(), z.unknown()),
  model: z
    .object({
      provider: z.enum(PROVIDERS),
      model: z.string().min(1),
    })
    .optional(),
})

/**
 * Default instruction text for a preset. The client uses it once to fill the
 * editable instruction box; the server never appends it. English, because it
 * is sent to the model.
 */
export function aiAssistPresetInstruction(
  preset: AiAssistPreset,
  input: { localeLabel?: string; maxLength?: number }
): string {
  if (preset === 'translate') {
    return `Translate into ${input.localeLabel ?? 'the target language'}. Keep proper names unchanged.`
  }
  const base = 'Write a summary of this document for list views and meta descriptions.'
  return input.maxLength != null
    ? `${base} Use at most ${input.maxLength} characters.`
    : `${base} Use between 150 and 300 characters.`
}
