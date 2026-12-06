/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { GoogleGenAI } from '@google/genai'

import { geminiGenerationSchema2 } from '@/models/google/schema'
import { buildCreateRichTextSystemPrompt, buildWritePlainFieldsSystemPrompt } from '@/prompts'
import {
  buildCreateRichTextUserMessage,
  buildEditTextNodesSystemPrompt,
  buildEditTextNodesUserMessage,
  buildWritePlainFieldsUserMessage,
  convertRichText,
  parseJsonObject,
  plainValuesJsonSchema,
  textEditsJsonSchema,
  toUsage,
  validatePlainValues,
  validateTextEdits,
} from '../provider-shared'
import type { AiAssistProvider, AiAssistUsage, ProviderCall } from '../provider'

/**
 * Gemini `generateContentStream` with `responseMimeType: application/json`
 * and a JSON schema. Chunk text streams to `onDelta`; usage is read from the
 * last chunk that carries `usageMetadata` (thinking tokens count as output).
 * The last finish reason seen must be `STOP`.
 */
async function run(
  call: ProviderCall,
  system: string,
  user: string,
  schema: unknown
): Promise<{ payload: unknown; usage: AiAssistUsage }> {
  const ai = new GoogleGenAI({ apiKey: call.apiKey })

  const stream = await ai.models.generateContentStream({
    model: call.model,
    contents: user,
    config: {
      systemInstruction: system,
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      abortSignal: call.signal,
    },
  })

  let buffered = ''
  let usageMetadata: any
  let finishReason: unknown
  let blockReason: unknown
  for await (const chunk of stream) {
    finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason
    blockReason = chunk.promptFeedback?.blockReason ?? blockReason
    const text = chunk.text
    if (typeof text === 'string' && text.length > 0) {
      buffered += text
      call.onDelta?.(text)
    }
    if (chunk.usageMetadata != null) usageMetadata = chunk.usageMetadata
  }

  // A blocked or token-limited stream can still have emitted text that parses,
  // so only a normal stop is accepted.
  if (blockReason != null) {
    throw new Error(`Google blocked the request (${String(blockReason)}).`)
  }
  if (finishReason !== 'STOP') {
    throw new Error(
      `Google response did not complete (finish reason: ${String(finishReason ?? 'none')}).`
    )
  }

  return {
    payload: parseJsonObject(buffered, 'Google'),
    usage: toUsage(
      usageMetadata?.promptTokenCount,
      (usageMetadata?.candidatesTokenCount ?? 0) + (usageMetadata?.thoughtsTokenCount ?? 0)
    ),
  }
}

export const googleAiAssistProvider: AiAssistProvider = {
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
      geminiGenerationSchema2
    )
    return { state: convertRichText(payload), usage }
  },
}
