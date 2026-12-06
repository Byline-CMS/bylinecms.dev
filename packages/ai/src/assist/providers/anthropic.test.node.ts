/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { beforeEach, vi } from 'vitest'

import { getAiAssistProvider } from '../provider'
import { runProviderContract } from './contract-suite'

const state = vi.hoisted(() => ({
  chunks: [] as string[],
  usage: { input: 0, output: 0 },
  request: undefined as any,
  options: undefined as any,
}))

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      stream: (request: unknown, options: unknown) => {
        state.request = request
        state.options = options
        const chunks = state.chunks
        return {
          async *[Symbol.asyncIterator]() {
            for (const text of chunks) {
              yield { type: 'content_block_delta', delta: { type: 'text_delta', text } }
            }
          },
          finalMessage: async () => ({
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: chunks.join('') }],
            usage: { input_tokens: state.usage.input, output_tokens: state.usage.output },
          }),
        }
      },
    }
  },
}))

beforeEach(() => {
  state.request = undefined
  state.options = undefined
})

runProviderContract({
  name: 'anthropic',
  provider: () => getAiAssistProvider('anthropic'),
  script: (chunks, usage) => {
    state.chunks = chunks
    state.usage = usage
  },
  last: () => ({
    system: state.request.system,
    user: state.request.messages[0].content,
    signal: state.options?.signal,
  }),
})
