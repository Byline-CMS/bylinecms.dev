/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import OpenAI from 'openai'

import { openaiGenerationSchema } from '@/models/openai/schema'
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

interface OpenAiFormat {
  name: string
  strict: true
  schema: Record<string, unknown>
}

const getOutputText = (response: any): string | undefined => {
  if (typeof response?.output_text === 'string') return response.output_text
  const texts: string[] = []
  for (const output of response?.output ?? []) {
    if (output?.type !== 'message' || !Array.isArray(output?.content)) continue
    for (const part of output.content) {
      if (part?.type === 'output_text' && typeof part.text === 'string') texts.push(part.text)
    }
  }
  return texts.length > 0 ? texts.join('') : undefined
}

/**
 * OpenAI Responses API with a strict `json_schema` text format. Output text
 * deltas stream to `onDelta`; usage is read from the final response.
 */
async function run(
  call: ProviderCall,
  system: string,
  user: string,
  format: OpenAiFormat
): Promise<{ payload: unknown; usage: AiAssistUsage }> {
  const client = new OpenAI({ apiKey: call.apiKey })

  const stream = client.responses.stream(
    {
      model: call.model,
      input: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      text: { format: { type: 'json_schema', ...format } as any },
    },
    call.signal ? { signal: call.signal } : undefined
  )

  for await (const event of stream) {
    if (event.type === 'response.output_text.delta' && event.delta.length > 0) {
      call.onDelta?.(event.delta)
    }
  }

  const response: any = await stream.finalResponse()

  // A failed or incomplete response can still carry output that parses, so the
  // terminal status decides, not the text.
  if (response?.status !== 'completed') {
    const reason = response?.incomplete_details?.reason ?? response?.error?.message
    throw new Error(
      `OpenAI response did not complete (status: ${response?.status ?? 'unknown'}${
        typeof reason === 'string' ? `, ${reason}` : ''
      }).`
    )
  }

  for (const output of response?.output ?? []) {
    const refusal = output?.content?.find((part: any) => part?.type === 'refusal')?.refusal
    if (typeof refusal === 'string' && refusal.length > 0) {
      throw new Error(`OpenAI declined the request: ${refusal}`)
    }
  }

  const text = getOutputText(response)
  if (text == null) throw new Error('OpenAI did not return a structured payload.')

  return {
    payload: parseJsonObject(text, 'OpenAI'),
    usage: toUsage(response?.usage?.input_tokens, response?.usage?.output_tokens),
  }
}

const editsFormat: OpenAiFormat = {
  name: 'assist_text_edits_v1',
  strict: true,
  schema: textEditsJsonSchema,
}
const valuesFormat: OpenAiFormat = {
  name: 'assist_plain_values_v1',
  strict: true,
  schema: plainValuesJsonSchema,
}

export const openaiAiAssistProvider: AiAssistProvider = {
  async editTextNodes(call, input) {
    const { payload, usage } = await run(
      call,
      buildEditTextNodesSystemPrompt(),
      buildEditTextNodesUserMessage(input),
      editsFormat
    )
    return { edits: validateTextEdits(payload), usage }
  },

  async writePlainFields(call, input) {
    const { payload, usage } = await run(
      call,
      buildWritePlainFieldsSystemPrompt(input.mode),
      buildWritePlainFieldsUserMessage(input),
      valuesFormat
    )
    return { values: validatePlainValues(payload), usage }
  },

  async createRichText(call, input) {
    const { payload, usage } = await run(
      call,
      buildCreateRichTextSystemPrompt(),
      buildCreateRichTextUserMessage(input),
      openaiGenerationSchema as unknown as OpenAiFormat
    )
    return { state: convertRichText(payload), usage }
  },
}
