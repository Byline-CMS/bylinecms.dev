/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getAiAssistProvider } from '../provider'
import { runProviderContract } from './contract-suite'

const state = vi.hoisted(() => ({
  chunks: [] as string[],
  usage: { input: 0, output: 0 },
  request: undefined as any,
  options: undefined as any,
  final: { status: 'completed' } as Record<string, unknown>,
}))

vi.mock('openai', () => ({
  default: class {
    responses = {
      stream: (request: unknown, options: unknown) => {
        state.request = request
        state.options = options
        const chunks = state.chunks
        return {
          async *[Symbol.asyncIterator]() {
            for (const delta of chunks) yield { type: 'response.output_text.delta', delta }
          },
          finalResponse: async () => ({
            ...state.final,
            output_text: chunks.join(''),
            output: [],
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
  state.final = { status: 'completed' }
})

runProviderContract({
  name: 'openai',
  provider: () => getAiAssistProvider('openai'),
  script: (chunks, usage) => {
    state.chunks = chunks
    state.usage = usage
  },
  last: () => ({
    system: state.request.input[0].content,
    user: state.request.input[1].content,
    signal: state.options?.signal,
  }),
})

describe('assist provider: openai terminal status', () => {
  const json = JSON.stringify({ values: [{ alias: 'f1', text: 'Complete-looking text' }] })
  const write = () =>
    getAiAssistProvider('openai').writePlainFields(
      { apiKey: 'k', model: 'm' },
      {
        mode: 'create',
        instruction: 'Write',
        context: '',
        fields: [{ alias: 'f1', label: 'Title', fieldType: 'text', current: '' }],
      }
    )

  it.each([
    [{ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }],
    [{ status: 'failed', error: { message: 'server error' } }],
    [{}],
  ])('rejects valid JSON from an unsuccessful final response %j', async (final) => {
    state.chunks = [json]
    state.final = final
    await expect(write()).rejects.toThrow(/did not complete/)
  })

  it('accepts the same JSON from a completed response', async () => {
    state.chunks = [json]
    await expect(write()).resolves.toMatchObject({
      values: [{ alias: 'f1', text: 'Complete-looking text' }],
    })
  })
})
