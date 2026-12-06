/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistEvent } from '@byline/ai'
import { AI_ABILITIES } from '@byline/ai'
import { AdminAuth, createRequestContext, createSuperAdminContext } from '@byline/auth'
import { type CollectionDefinition, documentAbilityKey } from '@byline/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAdminRequestContext: vi.fn(),
  runAiAssist: vi.fn(),
  request: { signal: new AbortController().signal as AbortSignal },
  definitions: new Map<string, unknown>(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const chain = {
      middleware: () => chain,
      validator(validator: (input: unknown) => unknown) {
        validate = validator
        return chain
      },
      handler(handler: (options: { data: any }) => Promise<unknown>) {
        return async (options: { data: unknown }) => handler({ data: validate(options.data) })
      },
    }
    return chain
  },
}))
vi.mock('@tanstack/react-start/server', () => ({ getRequest: () => mocks.request }))
vi.mock('@byline/client/server', () => ({
  getAdminRequestContext: mocks.getAdminRequestContext,
}))
vi.mock('../../integrations/session-middleware.js', () => ({ adminSessionMiddleware: {} }))
vi.mock('@byline/core', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCollectionDefinition: (path: string) => mocks.definitions.get(path),
  getServerConfig: () => ({ fields: {} }),
  getLogger: () => ({ info: () => {} }),
}))
vi.mock('@byline/ai/server', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runAiAssist: mocks.runAiAssist,
  getAiServerConfig: () => ({
    ai: { openai: { apiKey: 'k' }, google: { apiKey: '' }, anthropic: { apiKey: '' } },
  }),
}))

import { executeAiAssist } from './assist.js'
import { aiAssistEventsToNdjson } from './assist-stream.js'
import { getAiAssistDiscovery } from './discovery.js'

type ServerFunction = (options: { data: any }) => Promise<any>
const invoke = (fn: unknown, data: unknown) => (fn as ServerFunction)({ data })

const pages = {
  path: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  fields: [{ name: 'title', label: 'Title', type: 'text' }],
} as unknown as CollectionDefinition
const settings = {
  path: 'settings',
  singleton: true,
  labels: { singular: 'Settings', plural: 'Settings' },
  fields: [{ name: 'title', label: 'Title', type: 'text' }],
} as unknown as CollectionDefinition

const can = {
  createPages: documentAbilityKey({ kind: 'collection', path: 'pages' }, 'create'),
  updatePages: documentAbilityKey({ kind: 'collection', path: 'pages' }, 'update'),
  updateSettings: documentAbilityKey({ kind: 'singleton', path: 'settings' }, 'update'),
}

const actingAs = (...abilities: string[]) =>
  mocks.getAdminRequestContext.mockResolvedValue(
    createRequestContext({ actor: new AdminAuth({ id: 'u1', abilities }), readMode: 'any' })
  )

const request = (collectionPath: string, documentId: string | null) => ({
  collectionPath,
  documentId,
  locale: 'en',
  mode: 'create',
  instruction: 'Write a title',
  targets: ['title'],
  values: {},
})

const readEvents = async (response: Response): Promise<AiAssistEvent[]> =>
  (await response.text())
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line))

/**
 * One fixture drives both functions: for every row, discovery's `enabled` and
 * whether execute runs must agree.
 */
const cases: Array<{
  name: string
  abilities: string[]
  collection: string
  documentId: string | null
  allowed: boolean
}> = [
  {
    name: 'discovery is disabled without ai.use',
    abilities: [can.createPages, can.updatePages],
    collection: 'pages',
    documentId: 'doc-1',
    allowed: false,
  },
  {
    name: 'discovery is disabled for a create-only role on an existing document',
    abilities: [AI_ABILITIES.use, can.createPages],
    collection: 'pages',
    documentId: 'doc-1',
    allowed: false,
  },
  {
    name: 'discovery is enabled for a create-only role on a new document',
    abilities: [AI_ABILITIES.use, can.createPages],
    collection: 'pages',
    documentId: null,
    allowed: true,
  },
  {
    name: 'discovery is disabled for an update-only role on a new document',
    abilities: [AI_ABILITIES.use, can.updatePages],
    collection: 'pages',
    documentId: null,
    allowed: false,
  },
  {
    name: 'discovery is enabled for an update role on an existing document',
    abilities: [AI_ABILITIES.use, can.updatePages],
    collection: 'pages',
    documentId: 'doc-1',
    allowed: true,
  },
  {
    name: 'singleton requires singleton update',
    abilities: [AI_ABILITIES.use, can.updatePages, can.createPages],
    collection: 'settings',
    documentId: null,
    allowed: false,
  },
  {
    name: 'singleton is enabled with singleton update',
    abilities: [AI_ABILITIES.use, can.updateSettings],
    collection: 'settings',
    documentId: null,
    allowed: true,
  },
]

describe('AI assistant server functions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.definitions.clear()
    mocks.definitions.set('pages', pages)
    mocks.definitions.set('settings', settings)
    mocks.request.signal = new AbortController().signal
    vi.stubEnv('OPENAI_API_KEY', 'test-key')
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('GOOGLE_API_KEY', '')
    vi.stubEnv('AI_DEFAULT_PROVIDER', '')
    mocks.runAiAssist.mockImplementation(async function* () {
      yield { type: 'done', usage: { inputTokens: 0, outputTokens: 0 } }
    })
  })

  for (const row of cases) {
    it(row.name, async () => {
      actingAs(...row.abilities)
      const discovery = await invoke(getAiAssistDiscovery, {
        collectionPath: row.collection,
        documentId: row.documentId,
      })
      expect(discovery.enabled).toBe(row.allowed)
      if (!row.allowed)
        expect(discovery).toEqual({ enabled: false, models: [], defaultModel: null })
      else expect(discovery.models.length).toBeGreaterThan(0)

      // Execute agrees with discovery for the same viewer and form.
      const response: Response = await invoke(
        executeAiAssist,
        request(row.collection, row.documentId)
      )
      const events = await readEvents(response)
      if (row.allowed) {
        expect(mocks.runAiAssist).toHaveBeenCalledTimes(1)
        expect(events.at(-1)?.type).toBe('done')
      } else {
        expect(mocks.runAiAssist).not.toHaveBeenCalled()
        expect(events).toHaveLength(1)
        expect(events[0]?.type).toBe('error')
      }
    })
  }

  it('execute refuses with one error event when discovery would be disabled', async () => {
    // No session at all.
    mocks.getAdminRequestContext.mockRejectedValue(new Error('no admin session'))
    const discovery = await invoke(getAiAssistDiscovery, {
      collectionPath: 'pages',
      documentId: 'doc-1',
    })
    expect(discovery.enabled).toBe(false)
    const events = await readEvents(await invoke(executeAiAssist, request('pages', 'doc-1')))
    expect(events).toEqual([{ type: 'error', message: expect.any(String) }])
    expect(mocks.runAiAssist).not.toHaveBeenCalled()
  })

  it('a non-admin actor and an unknown collection are refused by both', async () => {
    mocks.getAdminRequestContext.mockResolvedValue(
      createRequestContext({ actor: null, readMode: 'published' })
    )
    expect(
      (await invoke(getAiAssistDiscovery, { collectionPath: 'pages', documentId: null })).enabled
    ).toBe(false)
    expect(await readEvents(await invoke(executeAiAssist, request('pages', null)))).toHaveLength(1)

    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    expect(
      (await invoke(getAiAssistDiscovery, { collectionPath: 'nope', documentId: null })).enabled
    ).toBe(false)
    expect(await readEvents(await invoke(executeAiAssist, request('nope', null)))).toHaveLength(1)
    expect(mocks.runAiAssist).not.toHaveBeenCalled()
  })

  it('a super-admin passes without holding the abilities', async () => {
    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    const discovery = await invoke(getAiAssistDiscovery, {
      collectionPath: 'pages',
      documentId: 'doc-1',
    })
    expect(discovery.enabled).toBe(true)
  })

  it('discovery is disabled when no model is usable', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    expect(
      await invoke(getAiAssistDiscovery, { collectionPath: 'pages', documentId: 'doc-1' })
    ).toEqual({ enabled: false, models: [], defaultModel: null })
  })

  it('execute refuses an invalid request with one error event', async () => {
    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    const events = await readEvents(await invoke(executeAiAssist, { collectionPath: 'pages' }))
    expect(events).toHaveLength(1)
    expect(events[0]?.type).toBe('error')
    expect(mocks.runAiAssist).not.toHaveBeenCalled()
  })

  it('execute streams NDJSON events in order', async () => {
    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    const sent: AiAssistEvent[] = [
      { type: 'context', richTextIncluded: false, truncated: false },
      { type: 'unit.start', unit: 1, paths: ['title'] },
      { type: 'delta', unit: 1, text: 'A ' },
      { type: 'result', path: 'title', value: 'A title' },
      { type: 'done', usage: { inputTokens: 3, outputTokens: 2 } },
    ]
    mocks.runAiAssist.mockImplementation(async function* () {
      yield* sent
    })
    const response: Response = await invoke(executeAiAssist, request('pages', 'doc-1'))
    expect(response.headers.get('Content-Type')).toBe('application/x-ndjson; charset=utf-8')
    expect(await readEvents(response)).toEqual(sent)

    // The run received the resolved definition, a policy and an abort signal.
    const deps = mocks.runAiAssist.mock.calls[0]?.[1]
    expect(deps.definition).toBe(pages)
    expect(deps.policy.models.length).toBeGreaterThan(0)
    expect(deps.signal).toBeInstanceOf(AbortSignal)
  })

  it('execute aborts the run when the request is cancelled', async () => {
    mocks.getAdminRequestContext.mockResolvedValue(createSuperAdminContext())
    const transport = new AbortController()
    mocks.request.signal = transport.signal
    await invoke(executeAiAssist, request('pages', 'doc-1'))
    const signal: AbortSignal = mocks.runAiAssist.mock.calls[0]?.[1].signal
    expect(signal.aborted).toBe(false)
    transport.abort()
    expect(signal.aborted).toBe(true)
  })
})

describe('aiAssistEventsToNdjson', () => {
  it('aborts the run and closes the iterator when the reader cancels', async () => {
    const abort = new AbortController()
    let closed = false
    const events: AsyncIterable<AiAssistEvent> = {
      [Symbol.asyncIterator]: () => ({
        next: async () => ({ done: false, value: { type: 'delta', unit: 1, text: 'x' } }),
        return: async () => {
          closed = true
          return { done: true, value: undefined }
        },
      }),
    }
    const reader = aiAssistEventsToNdjson(events, abort).getReader()
    await reader.read()
    await reader.cancel()
    expect(abort.signal.aborted).toBe(true)
    expect(closed).toBe(true)
  })

  it('ends with one error event when the run throws', async () => {
    const events = (async function* (): AsyncGenerator<AiAssistEvent> {
      yield { type: 'delta', unit: 1, text: 'x' }
      throw new Error('secret detail')
    })()
    const text = await new Response(aiAssistEventsToNdjson(events, new AbortController())).text()
    const lines = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    expect(lines).toEqual([
      { type: 'delta', unit: 1, text: 'x' },
      { type: 'error', message: 'The AI request failed.' },
    ])
  })
})
