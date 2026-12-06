/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistEvent, AiAssistRequest } from '@byline/ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ executeAiAssist: vi.fn(), getAiAssistDiscovery: vi.fn() }))

vi.mock('../server-fns/ai/index.js', () => ({
  executeAiAssist: mocks.executeAiAssist,
  getAiAssistDiscovery: mocks.getAiAssistDiscovery,
}))

import { aiAssistTransport } from './byline-ai-assistant.js'

const request = { collectionPath: 'pages' } as AiAssistRequest

/** A response whose body arrives in the given byte chunks. */
const chunked = (chunks: Uint8Array[], init?: ResponseInit) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      },
    }),
    init
  )

const line = (record: unknown) => `${JSON.stringify(record)}\n`
const doneLine = line({ type: 'done', usage: { inputTokens: 0, outputTokens: 0 } })

const collect = async (signal = new AbortController().signal) => {
  const events: AiAssistEvent[] = []
  for await (const event of aiAssistTransport.run(request, signal)) events.push(event)
  return events
}

describe('aiAssistTransport', () => {
  beforeEach(() => vi.clearAllMocks())

  it('the transport parses a stream split across chunk boundaries', async () => {
    const sent: AiAssistEvent[] = [
      { type: 'unit.start', unit: 1, paths: ['title'] },
      { type: 'delta', unit: 1, text: 'Zażółć — “quoted” 日本語' },
      { type: 'result', path: 'title', value: 'A title' },
      { type: 'done', usage: { inputTokens: 1, outputTokens: 2 } },
    ]
    const bytes = new TextEncoder().encode(sent.map((e) => `${JSON.stringify(e)}\n`).join(''))
    // Seven-byte chunks cut lines and multi-byte characters at arbitrary points.
    const chunks: Uint8Array[] = []
    for (let i = 0; i < bytes.length; i += 7) chunks.push(bytes.slice(i, i + 7))
    mocks.executeAiAssist.mockResolvedValue(chunked(chunks))

    expect(await collect()).toEqual(sent)
  })

  it('reads a final line that has no trailing newline', async () => {
    const body = `${JSON.stringify({ type: 'delta', unit: 1, text: 'a' })}\n${JSON.stringify({ type: 'done', usage: { inputTokens: 0, outputTokens: 0 } })}`
    mocks.executeAiAssist.mockResolvedValue(new Response(body))
    expect((await collect()).map((e) => e.type)).toEqual(['delta', 'done'])
  })

  it('the transport surfaces a non-OK response as an error event', async () => {
    mocks.executeAiAssist.mockResolvedValue(new Response('nope', { status: 500 }))
    const events = await collect()
    expect(events).toHaveLength(1)
    expect(events[0]?.type).toBe('error')
  })

  it('surfaces a thrown request and a malformed line as one error event', async () => {
    mocks.executeAiAssist.mockRejectedValue(new Error('network'))
    expect((await collect()).map((e) => e.type)).toEqual(['error'])

    mocks.executeAiAssist.mockResolvedValue(
      new Response(
        `${JSON.stringify({ type: 'delta', unit: 1, text: 'a' })}\nnot json\n{"type":"done"}\n`
      )
    )
    expect((await collect()).map((e) => e.type)).toEqual(['delta', 'error'])
  })

  it('ends quietly when the caller cancelled the request', async () => {
    const abort = new AbortController()
    abort.abort()
    mocks.executeAiAssist.mockRejectedValue(new DOMException('Aborted', 'AbortError'))
    expect(await collect(abort.signal)).toEqual([])
  })

  it('passes the request and signal to the server function', async () => {
    mocks.executeAiAssist.mockResolvedValue(new Response(doneLine))
    const abort = new AbortController()
    await collect(abort.signal)
    expect(mocks.executeAiAssist).toHaveBeenCalledWith({ data: request, signal: abort.signal })
  })

  it('yields one interruption error when the body ends before a terminal event', async () => {
    const start = line({ type: 'unit.start', unit: 1, paths: ['title'] })
    const result = line({ type: 'result', path: 'title', value: 'A title' })

    // Results already delivered stand; the early end is reported once.
    mocks.executeAiAssist.mockResolvedValue(new Response(start + result))
    expect(await collect()).toEqual([
      { type: 'unit.start', unit: 1, paths: ['title'] },
      { type: 'result', path: 'title', value: 'A title' },
      { type: 'error', message: expect.any(String) },
    ])

    // An empty successful response is not a completed run.
    mocks.executeAiAssist.mockResolvedValue(new Response(''))
    expect((await collect()).map((e) => e.type)).toEqual(['error'])

    // A truncated last line is an interruption too, not a parse of half a record.
    mocks.executeAiAssist.mockResolvedValue(new Response(`${start}{"type":"result","pa`))
    expect((await collect()).map((e) => e.type)).toEqual(['unit.start', 'error'])
  })

  it('stays quiet when the body ends early because the caller cancelled', async () => {
    const abort = new AbortController()
    mocks.executeAiAssist.mockImplementation(async () => {
      abort.abort()
      return new Response(line({ type: 'unit.start', unit: 1, paths: ['title'] }))
    })
    expect((await collect(abort.signal)).map((e) => e.type)).toEqual(['unit.start'])
  })

  it('treats done and error as terminal and ignores what follows', async () => {
    mocks.executeAiAssist.mockResolvedValue(
      new Response(doneLine + line({ type: 'result', path: 'title', value: 'late' }))
    )
    expect((await collect()).map((e) => e.type)).toEqual(['done'])

    mocks.executeAiAssist.mockResolvedValue(
      new Response(line({ type: 'error', message: 'refused' }) + doneLine)
    )
    expect(await collect()).toEqual([{ type: 'error', message: 'refused' }])
  })

  it('rejects malformed event shapes with one read error', async () => {
    const malformed: unknown[] = [
      { type: 'result' },
      { type: 'result', path: 'title' },
      { type: 'result', value: 'x' },
      { type: 'done' },
      { type: 'done', usage: { inputTokens: 1 } },
      { type: 'done', usage: null },
      { type: 'error' },
      { type: 'unit.start', unit: 1 },
      { type: 'unit.start', unit: 'one', paths: [] },
      { type: 'delta', unit: 1 },
      { type: 'failed', path: 'title' },
      { type: 'skipped', path: 'title', code: 'too-long' },
      { type: 'context', truncated: false },
      { type: 'surprise', path: 'title', value: 'x' },
      { path: 'title', value: 'x' },
      'result',
      null,
      [],
    ]
    for (const record of malformed) {
      mocks.executeAiAssist.mockResolvedValue(new Response(line(record) + doneLine))
      const events = await collect()
      expect(events, JSON.stringify(record)).toEqual([
        { type: 'error', message: 'The AI response could not be read.' },
      ])
    }
  })

  it('discovery falls back to disabled when the call fails', async () => {
    mocks.getAiAssistDiscovery.mockRejectedValue(new Error('offline'))
    expect(await aiAssistTransport.discover({ collectionPath: 'pages', documentId: null })).toEqual(
      {
        enabled: false,
        models: [],
        defaultModel: null,
      }
    )
    const enabled = { enabled: true, models: [], defaultModel: null }
    mocks.getAiAssistDiscovery.mockResolvedValue(enabled)
    expect(await aiAssistTransport.discover({ collectionPath: 'pages', documentId: 'd' })).toBe(
      enabled
    )
  })
})
