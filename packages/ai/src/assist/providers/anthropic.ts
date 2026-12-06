/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import Anthropic from '@anthropic-ai/sdk'

import { anthropicGenerationSchema } from '@/models/anthropic/schema'
import { jsonSchemaFormat, readStructuredOutput } from '@/models/anthropic/structured-output'
import { buildCreateRichTextSystemPrompt, buildWritePlainFieldsSystemPrompt } from '@/prompts'
import {
  buildCreateRichTextUserMessage,
  buildEditTextNodesSystemPrompt,
  buildEditTextNodesUserMessage,
  buildWritePlainFieldsUserMessage,
  convertRichText,
  plainValuesJsonSchema,
  textEditsJsonSchema,
  toUsage,
  validatePlainValues,
  validateTextEdits,
} from '../provider-shared'
import type { AiAssistProvider, AiAssistUsage, ProviderCall } from '../provider'

const normaliseBaseURL = (value: string | undefined) => {
  if (value == null || value.trim().length === 0) return 'https://api.anthropic.com'
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'https://api.anthropic.com'
  } catch {
    return 'https://api.anthropic.com'
  }
  const base = value.trim().replace(/\/+$/, '')
  return base.endsWith('/v1') ? base.slice(0, -3) : base
}

/**
 * Anthropic structured outputs (`output_config.format`) constrain the text to
 * the schema; a forced tool_choice is rejected by current models. The JSON
 * arrives as text deltas, which stream to `onDelta`; token usage is read from
 * the final message.
 */
async function run(
  call: ProviderCall,
  system: string,
  user: string,
  schema: Record<string, unknown>
): Promise<{ payload: unknown; usage: AiAssistUsage }> {
  const client = new Anthropic({
    apiKey: call.apiKey,
    baseURL: normaliseBaseURL(process.env.ANTHROPIC_BASE_URL),
  })

  const stream = client.messages.stream(
    {
      model: call.model,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { format: jsonSchemaFormat(schema) },
    },
    call.signal ? { signal: call.signal } : undefined
  )

  for await (const event of stream) {
    if (event.type === 'content_block_delta') {
      const text = (event as { delta?: { text?: unknown } }).delta?.text
      if (typeof text === 'string' && text.length > 0) call.onDelta?.(text)
    }
  }

  const message = await stream.finalMessage()
  return {
    payload: readStructuredOutput<object>(message),
    usage: toUsage(message.usage?.input_tokens, message.usage?.output_tokens),
  }
}

export const anthropicAiAssistProvider: AiAssistProvider = {
  async editTextNodes(call, input) {
    const { payload, usage } = await run(
      call,
      buildEditTextNodesSystemPrompt(),
      buildEditTextNodesUserMessage(input),
      textEditsJsonSchema
    )
    return { edits: validateTextEdits(payload), usage }
  },

  async writePlainFields(call, input) {
    const { payload, usage } = await run(
      call,
      buildWritePlainFieldsSystemPrompt(input.mode),
      buildWritePlainFieldsUserMessage(input),
      plainValuesJsonSchema
    )
    return { values: validatePlainValues(payload), usage }
  },

  async createRichText(call, input) {
    const { payload, usage } = await run(
      call,
      buildCreateRichTextSystemPrompt(),
      buildCreateRichTextUserMessage(input),
      anthropicGenerationSchema
    )
    return { state: convertRichText(payload), usage }
  },
}
