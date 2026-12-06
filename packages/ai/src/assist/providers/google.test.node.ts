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
  finishReason: 'STOP' as string | undefined,
  blockReason: undefined as string | undefined,
}))

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
      generateContentStream: async (request: unknown) => {
        state.request = request
        const chunks = state.chunks
        return (async function* () {
          for (const [index, text] of chunks.entries()) {
            const last = index === chunks.length - 1
            yield {
              text,
              candidates:
                last && state.finishReason ? [{ finishReason: state.finishReason }] : [{}],
              promptFeedback: state.blockReason ? { blockReason: state.blockReason } : undefined,
              usageMetadata:
                index === chunks.length - 1
                  ? {
                      promptTokenCount: state.usage.input,
                      candidatesTokenCount: state.usage.output,
                    }
                  : undefined,
            }
          }
        })()
      },
    }
  },
}))

beforeEach(() => {
  state.request = undefined
  state.finishReason = 'STOP'
  state.blockReason = undefined
})

runProviderContract({
  name: 'google',
  provider: () => getAiAssistProvider('google'),
  script: (chunks, usage) => {
    state.chunks = chunks
    state.usage = usage
  },
  last: () => ({
    system: state.request.config.systemInstruction,
    user: state.request.contents,
    signal: state.request.config.abortSignal,
  }),
})

describe('assist provider: google terminal outcome', () => {
  const json = JSON.stringify({ values: [{ alias: 'f1', text: 'Complete-looking text' }] })
  const write = () =>
    getAiAssistProvider('google').writePlainFields(
      { apiKey: 'k', model: 'm' },
      {
        mode: 'create',
        instruction: 'Write',
        context: '',
        fields: [{ alias: 'f1', label: 'Title', fieldType: 'text', current: '' }],
      }
    )

  it.each([['MAX_TOKENS'], ['SAFETY'], [undefined]])(
    'rejects valid JSON when the finish reason is %s',
    async (finishReason) => {
      state.chunks = [json]
      state.finishReason = finishReason
      await expect(write()).rejects.toThrow(/did not complete/)
    }
  )

  it('rejects valid JSON when the prompt was blocked', async () => {
    state.chunks = [json]
    state.blockReason = 'SAFETY'
    await expect(write()).rejects.toThrow(/blocked the request/)
  })

  it('accepts the same JSON after a normal stop', async () => {
    state.chunks = [json]
    await expect(write()).resolves.toMatchObject({
      values: [{ alias: 'f1', text: 'Complete-looking text' }],
    })
  })
})
