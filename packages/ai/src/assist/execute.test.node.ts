import type { RichTextToMarkdownFn } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { runAiAssist } from './execute'
import {
  collect,
  fakeProvider,
  ITEM_ID,
  imageOnly,
  lexical,
  makeDeps,
  ofType,
  request,
  values,
} from './test-fixtures'
import { aiAssistPresetInstruction } from './types'

const limits = (overrides: Partial<{ concurrency: number; maxNodes: number }> = {}) => ({
  concurrency: overrides.concurrency ?? 3,
  contextChars: 60000,
  targetChars: 12000,
  chunk: { maxNodes: overrides.maxNodes ?? 150, maxChars: 6000, hardMaxChars: 24000 },
})

const toMarkdown: RichTextToMarkdownFn = () => 'Serialised rich text.'

describe('runAiAssist', () => {
  it('emits context first', async () => {
    const { provider } = fakeProvider()
    const events = await collect(runAiAssist(request(), makeDeps(provider)))
    expect(events[0]).toEqual({ type: 'context', richTextIncluded: false, truncated: false })
    expect(events.at(-1)?.type).toBe('done')
    expect(ofType(events, 'context')).toHaveLength(1)
    expect(ofType(events, 'done')).toHaveLength(1)
  })

  it('batches plain fields and runs rich text per field', async () => {
    const { provider, calls } = fakeProvider()
    const copy = `content[id=${ITEM_ID}].copy`
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'summary', 'body', copy] }), makeDeps(provider))
    )
    const plainCalls = calls.filter((c) => c.op === 'writePlainFields')
    expect(plainCalls).toHaveLength(1)
    expect(plainCalls[0]?.input.fields.map((f: { alias: string }) => f.alias)).toEqual(['f1', 'f2'])
    expect(calls.filter((c) => c.op === 'editTextNodes')).toHaveLength(2)

    const starts = ofType(events, 'unit.start')
    expect(starts.map((s) => s.paths)).toEqual([['title', 'summary'], ['body'], [copy]])
    expect(starts.map((s) => s.unit)).toEqual([1, 2, 3])

    const results = ofType(events, 'result')
    expect(new Map(results.map((r) => [r.path, r.value])).get('title')).toBe('New f1')
    const body = results.find((r) => r.path === 'body')?.value
    expect(JSON.stringify(body)).toContain('BODY FIRST ')
    expect(results).toHaveLength(4)
    expect(ofType(events, 'done')[0]?.usage).toEqual({ inputTokens: 30, outputTokens: 15 })
  })

  it('fails the batch on a duplicate alias', async () => {
    const { provider } = fakeProvider({
      async writePlainFields() {
        return {
          values: [
            { alias: 'f1', text: 'One' },
            { alias: 'f1', text: 'Again' },
            { alias: 'f2', text: 'Two' },
          ],
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'summary'] }), makeDeps(provider))
    )
    expect(ofType(events, 'result')).toHaveLength(0)
    const failed = ofType(events, 'failed')
    expect(failed.map((f) => [f.path, f.code])).toEqual([
      ['title', 'coverage'],
      ['summary', 'coverage'],
    ])
    expect(events.at(-1)?.type).toBe('done')
  })

  it('fails only the missing alias', async () => {
    const { provider } = fakeProvider({
      async writePlainFields() {
        return {
          values: [{ alias: 'f1', text: 'One' }],
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'summary'] }), makeDeps(provider))
    )
    expect(ofType(events, 'result')).toEqual([{ type: 'result', path: 'title', value: 'One' }])
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([['summary', 'coverage']])
  })

  it('fails only the alias whose value is not a string', async () => {
    const { provider } = fakeProvider({
      async writePlainFields() {
        return {
          values: [
            { alias: 'f1', text: 42 },
            { alias: 'f2', text: 'Valid' },
          ],
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'summary'] }), makeDeps(provider))
    )
    expect(ofType(events, 'result')).toEqual([{ type: 'result', path: 'summary', value: 'Valid' }])
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([
      ['title', 'invalid-value'],
    ])
  })

  it('retries an over-length value once then fails it', async () => {
    const tooLong = 'This value is far longer than twenty characters'
    const { provider, calls } = fakeProvider({
      async writePlainFields(_call, input) {
        return {
          values: input.fields.map((f) => ({
            alias: f.alias,
            text: f.alias === 'f2' ? tooLong : 'Fine title',
          })),
          usage: { inputTokens: 3, outputTokens: 2 },
        }
      },
    })
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'summary'] }), makeDeps(provider))
    )
    const plainCalls = calls.filter((c) => c.op === 'writePlainFields')
    expect(plainCalls).toHaveLength(2)
    expect(plainCalls[1]?.input.fields.map((f: { alias: string }) => f.alias)).toEqual(['f2'])
    expect(plainCalls[1]?.input.instruction).toContain('Rewrite in a friendlier tone')
    expect(plainCalls[1]?.input.instruction).toContain('20')
    expect(plainCalls[1]?.input.instruction).toContain(String(tooLong.length))
    expect(ofType(events, 'result')).toEqual([
      { type: 'result', path: 'title', value: 'Fine title' },
    ])
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([['summary', 'too-long']])
    expect(ofType(events, 'done')[0]?.usage).toEqual({ inputTokens: 6, outputTokens: 4 })
  })

  it('delivers an over-length value fixed by its retry', async () => {
    let call = 0
    const { provider } = fakeProvider({
      async writePlainFields(_c, input) {
        call++
        return {
          values: input.fields.map((f) => ({
            alias: f.alias,
            text: call === 1 ? 'Far too long for twenty characters' : 'Short now',
          })),
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const events = await collect(runAiAssist(request({ targets: ['summary'] }), makeDeps(provider)))
    expect(ofType(events, 'result')).toEqual([
      { type: 'result', path: 'summary', value: 'Short now' },
    ])
  })

  it('skips modify on an empty plain field', async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(
        request({ targets: ['title', 'summary'], values: { ...values(), title: '' } }),
        makeDeps(provider)
      )
    )
    expect(ofType(events, 'skipped')).toEqual([
      { type: 'skipped', path: 'title', code: 'empty-source', message: expect.any(String) },
    ])
    const plain = calls.filter((c) => c.op === 'writePlainFields')
    expect(plain).toHaveLength(1)
    expect(plain[0]?.input.fields.map((f: { alias: string }) => f.alias)).toEqual(['f2'])

    // Every plain target skipped: the batch is not dispatched at all.
    const second = fakeProvider()
    const onlyEmpty = await collect(
      runAiAssist(
        request({ targets: ['title'], values: { ...values(), title: '' } }),
        makeDeps(second.provider)
      )
    )
    expect(second.calls).toHaveLength(0)
    expect(ofType(onlyEmpty, 'unit.start')).toHaveLength(0)
    expect(onlyEmpty.map((e) => e.type)).toEqual(['context', 'skipped', 'done'])
  })

  it('skips rich text with no text nodes without calling the provider', async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(
        request({ targets: ['body'], values: { ...values(), body: imageOnly() } }),
        makeDeps(provider)
      )
    )
    expect(calls).toHaveLength(0)
    expect(events.map((e) => e.type)).toEqual(['context', 'skipped', 'done'])
    expect(ofType(events, 'skipped')[0]).toMatchObject({ path: 'body', code: 'no-text' })
  })

  it('applies rich text only after all chunks succeed', async () => {
    const order: string[] = []
    const { provider, calls } = fakeProvider({
      async editTextNodes(_call, input) {
        order.push(`chunk:${input.nodes.map((n) => n.id).join(',')}`)
        return {
          edits: input.nodes.map((n) => ({ id: n.id, text: `[${n.text}]` })),
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const iterable = runAiAssist(
      request({ targets: ['body'] }),
      makeDeps(provider, { limits: limits({ maxNodes: 2 }) })
    )
    const events = []
    for await (const event of iterable) {
      if (event.type === 'result') order.push('result')
      events.push(event)
    }
    expect(calls.filter((c) => c.op === 'editTextNodes')).toHaveLength(2)
    expect(order).toEqual(['chunk:0,1', 'chunk:2', 'result'])
    const result = ofType(events, 'result')[0]?.value
    expect(result).toEqual(lexical(['[Body first ]', '[sentence.]'], ['[Body second paragraph.]']))
  })

  it('emits no result when a later chunk fails', async () => {
    let n = 0
    const { provider } = fakeProvider({
      async editTextNodes(_call, input) {
        n++
        const edits = input.nodes.map((node) => ({ id: node.id, text: 'x' }))
        return {
          edits: n === 2 ? [] : edits,
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const events = await collect(
      runAiAssist(
        request({ targets: ['body'] }),
        makeDeps(provider, { limits: limits({ maxNodes: 2 }) })
      )
    )
    expect(ofType(events, 'result')).toHaveLength(0)
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([['body', 'coverage']])
    expect(ofType(events, 'done')[0]?.usage).toEqual({ inputTokens: 2, outputTokens: 2 })
  })

  it('keeps delivered units when another unit throws mid-stream and still emits done', async () => {
    const { provider } = fakeProvider({
      async editTextNodes(call) {
        call.onDelta?.('{"edits":[{"id":0,')
        throw new Error('stream ended unexpectedly')
      },
    })
    const events = await collect(
      runAiAssist(
        request({ targets: ['title', 'body'] }),
        makeDeps(provider, { limits: limits({ concurrency: 1 }) })
      )
    )
    expect(ofType(events, 'result').map((r) => r.path)).toEqual(['title'])
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([
      ['body', 'provider-error'],
    ])
    expect(events.at(-1)).toEqual({
      type: 'done',
      usage: { inputTokens: 10, outputTokens: 5 },
    })
  })

  it('marks unfinished paths aborted', async () => {
    const controller = new AbortController()
    const { provider, calls } = fakeProvider({
      async writePlainFields() {
        controller.abort()
        throw new DOMException('The operation was aborted.', 'AbortError')
      },
    })
    const copy = `content[id=${ITEM_ID}].copy`
    const events = await collect(
      runAiAssist(
        request({ targets: ['title', 'body', copy] }),
        makeDeps(provider, { signal: controller.signal, limits: limits({ concurrency: 1 }) })
      )
    )
    expect(calls).toHaveLength(1)
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([
      ['title', 'aborted'],
      ['body', 'aborted'],
      [copy, 'aborted'],
    ])
    expect(ofType(events, 'unit.start')).toHaveLength(1)
    expect(events.at(-1)?.type).toBe('done')
  })

  it('closing the iterator early aborts the run, dispatches nothing further and logs once', async () => {
    let seen: AbortSignal | undefined
    let release: (() => void) | undefined
    const { provider, calls } = fakeProvider({
      writePlainFields(call) {
        seen = call.signal
        return new Promise((_resolve, reject) => {
          release = () => reject(new DOMException('The operation was aborted.', 'AbortError'))
          call.signal?.addEventListener('abort', () => release?.(), { once: true })
        })
      },
    })
    const copy = `content[id=${ITEM_ID}].copy`
    const deps = makeDeps(provider, { limits: limits({ concurrency: 1 }) })
    const iterator = runAiAssist(request({ targets: ['title', 'body', copy] }), deps)[
      Symbol.asyncIterator
    ]()
    // context, then the first unit's start; the first provider call is now waiting.
    expect((await iterator.next()).value).toMatchObject({ type: 'context' })
    expect((await iterator.next()).value).toMatchObject({ type: 'unit.start', unit: 1 })
    expect(calls).toHaveLength(1)
    expect(seen?.aborted).toBe(false)

    await iterator.return?.(undefined)
    expect(seen?.aborted).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 5))

    expect(calls).toHaveLength(1)
    expect(deps.logs).toHaveLength(1)
    expect((await iterator.next()).done).toBe(true)
  })

  it('never sends an item id to the provider', async () => {
    const { provider, calls } = fakeProvider()
    const heading = `content[id=${ITEM_ID}].heading`
    const copy = `content[id=${ITEM_ID}].copy`
    await collect(
      runAiAssist(
        request({ targets: ['title', heading, copy] }),
        makeDeps(provider, { richTextToMarkdown: toMarkdown })
      )
    )
    await collect(
      runAiAssist(
        request({ mode: 'create', targets: [heading, copy] }),
        makeDeps(provider, { richTextToMarkdown: toMarkdown })
      )
    )
    expect(calls.map((c) => c.op).sort()).toEqual([
      'createRichText',
      'editTextNodes',
      'writePlainFields',
      'writePlainFields',
    ])
    for (const call of calls) {
      expect(JSON.stringify(call.input)).not.toContain(ITEM_ID)
      expect(JSON.stringify(call.input)).not.toContain('_id')
    }
  })

  it('executes the submitted instruction without appending preset text', async () => {
    const { provider, calls } = fakeProvider()
    const instruction = 'Make it shorter please'
    await collect(
      runAiAssist(
        request({ preset: 'summary', instruction, targets: ['title', 'body'] }),
        makeDeps(provider)
      )
    )
    expect(calls).toHaveLength(2)
    for (const call of calls) expect(call.input.instruction).toBe(instruction)
    const presetText = aiAssistPresetInstruction('summary', {})
    for (const call of calls) expect(JSON.stringify(call.input)).not.toContain(presetText)
  })

  it('refuses duplicate target paths with one error event and no provider call', async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'body', 'title'] }), makeDeps(provider))
    )
    expect(events).toHaveLength(1)
    expect(events[0]?.type).toBe('error')
    expect(calls).toHaveLength(0)
  })

  it('refuses a model that is not allowed before any provider call', async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(
        request({ model: { provider: 'anthropic', model: 'retired-model' } }),
        makeDeps(provider)
      )
    )
    expect(events.map((e) => e.type)).toEqual(['error'])
    expect(calls).toHaveLength(0)
  })

  it('refuses when the chosen provider has no API key', async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(runAiAssist(request(), makeDeps(provider, { apiKeys: {} })))
    expect(events.map((e) => e.type)).toEqual(['error'])
    expect(calls).toHaveLength(0)
  })

  it('tags every delta with its unit number', async () => {
    const { provider } = fakeProvider()
    const copy = `content[id=${ITEM_ID}].copy`
    const events = await collect(
      runAiAssist(request({ targets: ['title', 'body', copy] }), makeDeps(provider))
    )
    const unitOf = new Map<string, number>()
    for (const start of ofType(events, 'unit.start')) {
      for (const path of start.paths) unitOf.set(path, start.unit)
    }
    const expected: Record<string, number | undefined> = {
      plain: unitOf.get('title'),
      'Body first ': unitOf.get('body'),
      'Block copy text.': unitOf.get(copy),
    }
    const deltas = ofType(events, 'delta')
    expect(deltas).toHaveLength(3)
    for (const delta of deltas) {
      expect(delta.unit).toBe(expected[delta.text])
      const startIndex = events.findIndex((e) => e.type === 'unit.start' && e.unit === delta.unit)
      expect(startIndex).toBeLessThan(events.indexOf(delta))
    }
  })

  it("rich-text create receives the target's current content when Markdown context has no rich text", async () => {
    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(request({ mode: 'create', targets: ['body'] }), makeDeps(provider))
    )
    expect(events[0]).toMatchObject({ type: 'context', richTextIncluded: false })
    const create = calls.find((c) => c.op === 'createRichText')
    expect(create?.input.context).not.toContain('Body first')
    expect(create?.input.current).toBe('Body first sentence.\n\nBody second paragraph.')
    expect(create?.input.label).toBe('Body')
    expect(ofType(events, 'result')[0]).toEqual({
      type: 'result',
      path: 'body',
      value: lexical(['Generated']),
    })
  })

  it('rich-text create content is capped with the truncation line and holds no ids', async () => {
    const { provider, calls } = fakeProvider()
    const copy = `content[id=${ITEM_ID}].copy`
    const input = values()
    const item = input.content[0]
    if (item) item.copy = lexical([`Long block copy ${'more words '.repeat(20)}`], ['Second.'])
    await collect(
      runAiAssist(
        request({ mode: 'create', targets: [copy], values: input }),
        makeDeps(provider, { limits: { ...limits(), targetChars: 50 } })
      )
    )
    const current: string = calls.find((c) => c.op === 'createRichText')?.input.current
    expect(current.startsWith('Long block copy')).toBe(true)
    expect(current.endsWith('[Field content truncated]')).toBe(true)
    expect(current.length).toBeLessThanOrEqual(50 + '\n\n[Field content truncated]'.length)
    expect(current).not.toContain(ITEM_ID)
    expect(current).not.toContain('"id"')
    expect(current).not.toContain('root')
    expect(current).not.toContain('{')
  })

  it('fails rich-text create with generation-failed when the provider throws', async () => {
    const { provider } = fakeProvider({
      async createRichText() {
        throw new Error('bad structure')
      },
    })
    const events = await collect(
      runAiAssist(request({ mode: 'create', targets: ['body'] }), makeDeps(provider))
    )
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([
      ['body', 'generation-failed'],
    ])
  })

  it('logs no content', async () => {
    const { provider } = fakeProvider({
      async writePlainFields(_call, input) {
        return {
          values: input.fields.map((f) => ({ alias: f.alias, text: 'MODEL-OUTPUT-PLAIN' })),
          usage: { inputTokens: 7, outputTokens: 3 },
        }
      },
      async editTextNodes(_call, input) {
        return {
          edits: input.nodes.map((n) => ({ id: n.id, text: 'MODEL-OUTPUT-RICH' })),
          usage: { inputTokens: 7, outputTokens: 3 },
        }
      },
    })
    const deps = makeDeps(provider)
    const instruction = 'SECRET-INSTRUCTION-TEXT rewrite'
    await collect(
      runAiAssist(request({ instruction, preset: 'translate', targets: ['title', 'body'] }), deps)
    )
    expect(deps.logs).toHaveLength(1)
    const logged = deps.logs[0]
    expect(logged?.fields).toEqual({
      collectionPath: 'pages',
      targets: ['title', 'body'],
      mode: 'modify',
      preset: 'translate',
      provider: 'anthropic',
      model: 'model-a',
      inputTokens: 14,
      outputTokens: 6,
      results: 2,
      skipped: 0,
      failed: 0,
    })
    const text = JSON.stringify(logged)
    for (const forbidden of [
      'SECRET-INSTRUCTION-TEXT',
      'Original title text',
      'Body first',
      'MODEL-OUTPUT',
    ]) {
      expect(text).not.toContain(forbidden)
    }
  })
})

describe('runAiAssist — failure causes', () => {
  const SECRET_DETAIL = 'upstream said: invalid x-api-key sk-test-123 for "Original title text"'

  class FakeSdkError extends Error {
    status = 401
    code = 'authentication_error'
    requestID = 'req_123'
    headers = { 'x-secret-header': 'HEADER-VALUE' }
    constructor(message: string) {
      super(message)
      this.name = 'FakeSdkError'
    }
  }

  it('logs the cause of a provider failure and returns only the generic message', async () => {
    const { provider } = fakeProvider({
      async writePlainFields() {
        throw new FakeSdkError(SECRET_DETAIL)
      },
    })
    const deps = makeDeps(provider)
    const events = await collect(runAiAssist(request({ targets: ['title', 'summary'] }), deps))

    expect(ofType(events, 'failed')).toEqual([
      {
        type: 'failed',
        path: 'title',
        code: 'provider-error',
        message: 'The AI provider request failed.',
      },
      {
        type: 'failed',
        path: 'summary',
        code: 'provider-error',
        message: 'The AI provider request failed.',
      },
    ])
    const sent = JSON.stringify(events)
    for (const forbidden of ['upstream said', 'sk-test-123', 'FakeSdkError', 'req_123', '401']) {
      expect(sent).not.toContain(forbidden)
    }

    expect(deps.errors).toEqual([
      {
        message: 'ai assist unit failed',
        fields: {
          collectionPath: 'pages',
          provider: 'anthropic',
          model: 'model-a',
          unit: 1,
          paths: ['title', 'summary'],
          code: 'provider-error',
          errorName: 'FakeSdkError',
          status: 401,
          errorCode: 'authentication_error',
          requestId: 'req_123',
        },
      },
    ])
    // Nothing of the provider's message reaches the log through either method.
    const logged = JSON.stringify([deps.errors, deps.logs])
    for (const forbidden of ['upstream said', 'sk-test-123', 'Original title text']) {
      expect(logged).not.toContain(forbidden)
    }
    // The run's own record is unchanged and still written once.
    expect(deps.logs).toHaveLength(1)
    expect(deps.logs[0]?.fields).toMatchObject({ results: 0, failed: 2 })
  })

  it('logs no prompt, API key, document content or SDK error fields with the cause', async () => {
    const { provider } = fakeProvider({
      async editTextNodes() {
        throw new FakeSdkError('overloaded')
      },
    })
    const deps = makeDeps(provider)
    const instruction = 'SECRET-INSTRUCTION-TEXT rewrite'
    await collect(runAiAssist(request({ instruction, targets: ['body'] }), deps))

    expect(deps.errors).toHaveLength(1)
    const text = JSON.stringify(deps.errors)
    for (const forbidden of [
      'SECRET-INSTRUCTION-TEXT',
      'test-key',
      'Body first',
      'HEADER-VALUE',
      'stack',
    ]) {
      expect(text).not.toContain(forbidden)
    }
  })

  it('drops metadata that is not identifier-like', async () => {
    class LeakyError extends Error {
      status = 99999
      code = `rejected key sk-test-123 for ${SECRET_DETAIL}`
      requestID = 'req 123 "Original title text"'
      constructor() {
        super(SECRET_DETAIL)
        this.name = 'Leaky: sk-test-123'
      }
    }
    const { provider } = fakeProvider({
      async editTextNodes() {
        throw new LeakyError()
      },
    })
    const deps = makeDeps(provider)
    await collect(runAiAssist(request({ targets: ['body'] }), deps))
    expect(deps.errors[0]?.fields).toEqual({
      collectionPath: 'pages',
      provider: 'anthropic',
      model: 'model-a',
      unit: 1,
      paths: ['body'],
      code: 'provider-error',
      errorName: 'Error',
    })
  })

  it('logs the cause when a rich-text create fails', async () => {
    const { provider } = fakeProvider({
      async createRichText() {
        throw new Error('bad structure')
      },
    })
    const deps = makeDeps(provider)
    const events = await collect(runAiAssist(request({ mode: 'create', targets: ['body'] }), deps))
    expect(ofType(events, 'failed')).toEqual([
      {
        type: 'failed',
        path: 'body',
        code: 'generation-failed',
        message: 'The content could not be generated.',
      },
    ])
    expect(deps.errors[0]?.fields).toMatchObject({
      code: 'generation-failed',
      paths: ['body'],
      errorName: 'Error',
    })
  })

  it('logs the cause when the over-length retry fails', async () => {
    let attempt = 0
    const { provider } = fakeProvider({
      async writePlainFields(_call, input) {
        attempt++
        if (attempt > 1) throw new Error('retry refused')
        return {
          values: input.fields.map((f) => ({ alias: f.alias, text: 'x'.repeat(5000) })),
          usage: { inputTokens: 1, outputTokens: 1 },
        }
      },
    })
    const deps = makeDeps(provider)
    const events = await collect(runAiAssist(request({ targets: ['summary'] }), deps))
    expect(ofType(events, 'failed').map((f) => [f.path, f.code])).toEqual([
      ['summary', 'provider-error'],
    ])
    expect(deps.errors.map((e) => e.fields.code)).toEqual(['provider-error'])
    expect(JSON.stringify([deps.errors, deps.logs, events])).not.toContain('retry refused')
  })

  it('does not log a cancelled run or a model response that fails its checks', async () => {
    const controller = new AbortController()
    const aborting = fakeProvider({
      async editTextNodes() {
        controller.abort()
        throw new DOMException('The operation was aborted.', 'AbortError')
      },
    })
    const aborted = makeDeps(aborting.provider, { signal: controller.signal })
    await collect(runAiAssist(request({ targets: ['body'] }), aborted))
    expect(aborted.errors).toEqual([])

    const uncovered = fakeProvider({
      async editTextNodes() {
        return { edits: [], usage: { inputTokens: 1, outputTokens: 1 } }
      },
    })
    const deps = makeDeps(uncovered.provider)
    const events = await collect(runAiAssist(request({ targets: ['body'] }), deps))
    expect(ofType(events, 'failed').map((f) => f.code)).toEqual(['coverage'])
    expect(deps.errors).toEqual([])
  })

  it('records the failure through info, without its message, when the logger has no error method', async () => {
    const { provider } = fakeProvider({
      async editTextNodes() {
        throw new Error('stream ended unexpectedly')
      },
    })
    const logs: Array<{ fields: Record<string, unknown>; message: string }> = []
    const deps = makeDeps(provider, {
      logger: { info: (fields, message) => logs.push({ fields, message }) },
    })
    await collect(runAiAssist(request({ targets: ['body'] }), deps))
    expect(logs.map((entry) => entry.message)).toEqual(['ai assist unit failed', 'ai assist run'])
    expect(logs[0]?.fields.errorName).toBe('Error')
    expect(JSON.stringify(logs)).not.toContain('stream ended unexpectedly')
  })
})

describe('runAiAssist — editorial block labels', () => {
  it('sends nothing of a block label to the provider', async () => {
    const { provider, calls } = fakeProvider()
    const labelled = values()
    Object.assign(labelled.content[0] as object, { _label: 'Zzyzx-label-probe' })
    const heading = `content[id=${ITEM_ID}].heading`
    const copy = `content[id=${ITEM_ID}].copy`

    await collect(
      runAiAssist(
        request({ targets: ['title', heading, copy], values: labelled }),
        makeDeps(provider, { richTextToMarkdown: () => 'Rich text' })
      )
    )

    expect(calls.length).toBeGreaterThan(0)
    const sent = JSON.stringify(calls.map((call) => call.input))
    expect(sent).toContain('Block heading text')
    expect(sent).not.toContain('Zzyzx-label-probe')
  })
})
