/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { CollectionDefinition } from '@byline/core'

import type { RunAiAssistDeps } from './execute'
import type { AiAssistProvider } from './provider'
import type { AiAssistEvent, AiAssistRequest } from './types'

/**
 * Shared fixtures for the executor tests: a neutral collection, a scripted
 * fake provider that records every input it receives, and an event
 * collector. No SDK, network or API key is involved.
 */

export const ITEM_ID = 'item-zq81x7'

export const lexical = (...paragraphs: string[][]) => ({
  root: {
    type: 'root',
    children: paragraphs.map((texts) => ({
      type: 'paragraph',
      children: texts.map((text) => ({ type: 'text', text, format: 0 })),
    })),
  },
})

export const imageOnly = () => ({
  root: {
    type: 'root',
    children: [{ type: 'inline-image', src: '/a.png', altText: 'A picture' }],
  },
})

export const definition = {
  path: 'pages',
  useAsTitle: 'title',
  labels: { singular: 'Page', plural: 'Pages' },
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'summary', label: 'Summary', type: 'textArea', validation: { maxLength: 20 } },
    { name: 'body', label: 'Body', type: 'richText' },
    {
      name: 'content',
      label: 'Content',
      type: 'blocks',
      blocks: [
        {
          blockType: 'textBlock',
          label: 'Text block',
          fields: [
            { name: 'heading', label: 'Heading', type: 'text' },
            { name: 'copy', label: 'Copy', type: 'richText' },
          ],
        },
      ],
    },
  ],
} as unknown as CollectionDefinition

export const values = () => ({
  title: 'Original title text',
  summary: 'Short summary',
  body: lexical(['Body first ', 'sentence.'], ['Body second paragraph.']),
  content: [
    {
      _id: ITEM_ID,
      _type: 'textBlock',
      heading: 'Block heading text',
      copy: lexical(['Block copy text.']),
    },
  ],
})

export const request = (overrides: Partial<AiAssistRequest> = {}): AiAssistRequest => ({
  collectionPath: 'pages',
  documentId: 'doc-1',
  locale: 'en',
  mode: 'modify',
  instruction: 'Rewrite in a friendlier tone',
  targets: ['title', 'summary', 'body'],
  values: values(),
  ...overrides,
})

export interface RecordedCall {
  op: 'editTextNodes' | 'writePlainFields' | 'createRichText'
  input: any
  apiKey: string
  model: string
}

const usage = { inputTokens: 10, outputTokens: 5 }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

export function fakeProvider(overrides: Partial<AiAssistProvider> = {}) {
  const calls: RecordedCall[] = []
  const base: AiAssistProvider = {
    async editTextNodes(call, input) {
      await tick()
      call.onDelta?.(input.nodes[0]?.text ?? '')
      return {
        edits: input.nodes.map((node) => ({ id: node.id, text: node.text.toUpperCase() })),
        usage,
      }
    },
    async writePlainFields(call, input) {
      await tick()
      call.onDelta?.('plain')
      return {
        values: input.fields.map((field) => ({ alias: field.alias, text: `New ${field.alias}` })),
        usage,
      }
    },
    async createRichText(call, input) {
      await tick()
      call.onDelta?.(input.label)
      return { state: lexical(['Generated']), usage }
    },
  }
  const impl = { ...base, ...overrides }
  const provider: AiAssistProvider = {
    editTextNodes(call, input) {
      calls.push({ op: 'editTextNodes', input, apiKey: call.apiKey, model: call.model })
      return impl.editTextNodes(call, input)
    },
    writePlainFields(call, input) {
      calls.push({ op: 'writePlainFields', input, apiKey: call.apiKey, model: call.model })
      return impl.writePlainFields(call, input)
    },
    createRichText(call, input) {
      calls.push({ op: 'createRichText', input, apiKey: call.apiKey, model: call.model })
      return impl.createRichText(call, input)
    },
  }
  return { provider, calls }
}

type LogEntry = { fields: Record<string, unknown>; message: string }

export function makeDeps(
  provider: AiAssistProvider,
  overrides: Partial<RunAiAssistDeps> = {}
): RunAiAssistDeps & { logs: LogEntry[]; errors: LogEntry[] } {
  const logs: LogEntry[] = []
  const errors: LogEntry[] = []
  return {
    definition,
    policy: {
      models: [{ provider: 'anthropic', model: 'model-a', label: 'Anthropic model-a' }],
      defaultModel: { provider: 'anthropic', model: 'model-a' },
    },
    apiKeys: { anthropic: 'test-key' },
    logger: {
      info: (fields, message) => logs.push({ fields, message }),
      error: (fields, message) => errors.push({ fields, message }),
    },
    getProvider: () => provider,
    logs,
    errors,
    ...overrides,
  }
}

export async function collect(iterable: AsyncIterable<AiAssistEvent>): Promise<AiAssistEvent[]> {
  const events: AiAssistEvent[] = []
  for await (const event of iterable) events.push(event)
  return events
}

export const ofType = <T extends AiAssistEvent['type']>(events: AiAssistEvent[], type: T) =>
  events.filter((event): event is Extract<AiAssistEvent, { type: T }> => event.type === type)
