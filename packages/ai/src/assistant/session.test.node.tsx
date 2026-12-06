// @vitest-environment jsdom
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import { FormProvider, useFormContext } from '@byline/admin/react'
import {
  type AdminConfig,
  type CollectionDefinition,
  defineAdminConfig,
  type Field,
  type RichTextEditorComponent,
} from '@byline/core'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AI_ASSISTANT_MODEL_STORAGE_KEY,
  type AiAssistantSession,
  createAiAssistantSession,
} from './session'
import type {
  AiAssistDiscovery,
  AiAssistEvent,
  AiAssistRequest,
  AiAssistTransport,
} from '../assist/types'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

type Ctx = ReturnType<typeof useFormContext>

const deferred = () => {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** Let pending promise continuations and stream reads run. */
const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

// A hook the tests can hold open, attached to the `guarded` field.
let hookGate: ReturnType<typeof deferred> | null = null
let hookResult: { value?: unknown; error?: string } | undefined

const fields: Field[] = [
  { name: 'title', label: 'Title', type: 'text', optional: true },
  { name: 'summary', label: 'Summary', type: 'textArea', optional: true, localized: true },
  { name: 'body', label: 'Body', type: 'richText', optional: true },
  {
    name: 'guarded',
    label: 'Guarded',
    type: 'text',
    optional: true,
    hooks: {
      beforeChange: async () => {
        if (hookGate) await hookGate.promise
        return hookResult
      },
    },
  },
  {
    name: 'content',
    label: 'Content',
    type: 'blocks',
    optional: true,
    blocks: [
      {
        blockType: 'quote',
        label: 'Quote',
        fields: [{ name: 'text', label: 'Text', type: 'text', optional: true }],
      },
    ],
  },
] as unknown as Field[]

const definition = {
  path: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  fields,
} as unknown as CollectionDefinition

const adminConfig = (editor?: RichTextEditorComponent) =>
  ({
    i18n: {
      admin: { defaultLocale: 'en', locales: ['en'] },
      content: { defaultLocale: 'en', locales: ['en'] },
    },
    collections: [definition],
    ...(editor ? { fields: { richText: { editor } } } : {}),
  }) as unknown as AdminConfig

const BLOCK = 'content[id=b1].text'

const initialData = () => ({
  title: 'Old title',
  summary: 'Old summary',
  body: null,
  guarded: 'Old guarded',
  content: [{ _id: 'b1', _type: 'quote', text: 'Old quote' }],
})

const ENABLED: AiAssistDiscovery = {
  enabled: true,
  models: [
    { provider: 'anthropic', model: 'model-a', label: 'Model A' },
    { provider: 'openai', model: 'model-b', label: 'Model B' },
  ],
  defaultModel: { provider: 'anthropic', model: 'model-a' },
}

/** A transport the test feeds one event at a time. */
function fakeTransport(discovery: AiAssistDiscovery = ENABLED) {
  const runs: Array<{
    request: AiAssistRequest
    signal: AbortSignal
    push: (event: AiAssistEvent) => void
    end: () => void
  }> = []
  const transport: AiAssistTransport = {
    discover: async () => discovery,
    run(request, signal) {
      const queue: Array<AiAssistEvent | null> = []
      let wake: (() => void) | null = null
      const feed = (item: AiAssistEvent | null) => {
        queue.push(item)
        wake?.()
      }
      runs.push({ request, signal, push: feed, end: () => feed(null) })
      return (async function* () {
        for (;;) {
          while (queue.length === 0) {
            await new Promise<void>((resolve) => {
              wake = resolve
            })
            wake = null
          }
          const item = queue.shift()
          if (item == null) return
          yield item
        }
      })()
    },
  }
  return { transport, runs }
}

let container: HTMLDivElement
let root: Root
let ctx: Ctx
let session: AiAssistantSession
let fake: ReturnType<typeof fakeTransport>

const Probe = () => {
  ctx = useFormContext()
  return null
}

const mount = async (discovery?: AiAssistDiscovery) => {
  act(() => {
    root.render(
      <FormProvider initialData={initialData()} fields={fields}>
        <Probe />
      </FormProvider>
    )
  })
  fake = fakeTransport(discovery)
  session = createAiAssistantSession({
    form: ctx,
    definition,
    collectionPath: 'pages',
    documentId: 'doc-1',
    locale: 'en',
    transport: fake.transport,
  })
  await settle()
}

beforeEach(() => {
  hookGate = null
  hookResult = undefined
  localStorage.clear()
  defineAdminConfig(adminConfig())
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  session?.dispose()
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

/** Starts a Create run and waits until its request has been sent. */
const start = async (targets: string[], mode: 'create' | 'modify' = 'create') => {
  void session.run({ mode, instruction: 'Write something', targets })
  await settle()
}

const lastRun = () => fake.runs.at(-1) as (typeof fake.runs)[number]
const push = async (...events: AiAssistEvent[]) => {
  for (const event of events) lastRun().push(event)
  await settle()
}
const finish = async () => {
  lastRun().push({ type: 'done', usage: { inputTokens: 1, outputTokens: 1 } })
  lastRun().end()
  await settle()
}
const row = (path: string) => session.getSnapshot().rows.find((r) => r.path === path)
const change = (path: string) => session.getSnapshot().changes.find((c) => c.path === path)

/** An edit as the editor makes it: it takes the path's next generation. */
const typed = (path: string, value: unknown) =>
  act(() => {
    ctx.claimPathGeneration(path)
    ctx.setFieldValue(path, value)
  })

/** Runs one field to a committed result. */
const commit = async (path: string, value: unknown) => {
  await start([path])
  await push({ type: 'result', path, value })
  await finish()
}

describe('capture', () => {
  it('flushes all mounted fields before capture so body typing reaches the request', async () => {
    await mount()
    // The body field holds typing it has not yet written to the form.
    const typedBody = { root: { type: 'root', children: [], marker: 'just typed' } }
    act(() => {
      ctx.registerFieldControl('body', { flush: () => ctx.setFieldValue('body', typedBody) })
    })

    await start(['summary'])
    expect(fake.runs).toHaveLength(1)
    expect(lastRun().request.targets).toEqual(['summary'])
    expect(lastRun().request.values.body).toEqual(typedBody)
    expect(lastRun().request).toMatchObject({
      collectionPath: 'pages',
      documentId: 'doc-1',
      locale: 'en',
      mode: 'create',
      model: { provider: 'anthropic', model: 'model-a' },
    })
    await finish()
  })

  it('sends no request when nothing is eligible', async () => {
    await mount()
    await start(['missing', 'content[id=gone].text'])
    expect(fake.runs).toHaveLength(0)
    expect(session.getSnapshot().running).toBe(false)
    expect(session.getSnapshot().rows.map((r) => [r.status, r.code])).toEqual([
      ['skipped', 'not-a-target'],
      ['skipped', 'not-a-target'],
    ])
  })

  it('skips a field in Markdown source view', async () => {
    await mount()
    act(() => {
      ctx.registerFieldControl('body', {
        writable: () => ({ ok: false, reason: 'markdown-source-view' }),
      })
    })
    await start(['body', 'title'])
    expect(lastRun().request.targets).toEqual(['title'])
    expect(row('body')).toMatchObject({
      status: 'skipped',
      code: 'not-writable',
      message: 'markdown-source-view',
    })
    expect(row('title')?.status).toBe('queued')
    await finish()
  })
})

describe('apply', () => {
  it('writes a committed result and records previous and committed', async () => {
    await mount()
    await start(['title'])
    await push({ type: 'unit.start', unit: 1, paths: ['title'] })
    expect(row('title')?.status).toBe('running')
    await push({ type: 'result', path: 'title', value: 'New title' })

    expect(ctx.getFieldValue('title')).toBe('New title')
    expect(row('title')?.status).toBe('done')
    expect(session.getSnapshot().changes).toEqual([
      { path: 'title', label: 'Title', previous: 'Old title', committed: 'New title' },
    ])
    await finish()
    expect(session.getSnapshot().running).toBe(false)
  })

  it('records the value a hook transformed, and reports a blocked write', async () => {
    await mount()
    hookResult = { value: 'TRANSFORMED' }
    await commit('guarded', 'proposed')
    expect(ctx.getFieldValue('guarded')).toBe('TRANSFORMED')
    expect(change('guarded')).toMatchObject({ previous: 'Old guarded', committed: 'TRANSFORMED' })

    hookResult = { error: 'Not allowed' }
    await commit('guarded', 'again')
    expect(ctx.getFieldValue('guarded')).toBe('TRANSFORMED')
    expect(row('guarded')).toMatchObject({
      status: 'failed',
      code: 'blocked',
      message: 'Not allowed',
    })
  })

  it('ignores a result for a path the run did not ask for', async () => {
    await mount()
    await start(['title'])
    await push({ type: 'result', path: 'summary', value: 'Injected' })
    expect(ctx.getFieldValue('summary')).toBe('Old summary')
    expect(session.getSnapshot().changes).toEqual([])
    await finish()
  })

  it('accepts one outcome per path even when a second arrives during a delayed hook', async () => {
    await mount()
    hookGate = deferred()
    await start(['guarded'])
    await push({ type: 'result', path: 'guarded', value: 'First' })
    // Duplicates arrive while the first is still in its hook.
    await push(
      { type: 'result', path: 'guarded', value: 'Second' },
      { type: 'failed', path: 'guarded', code: 'too-long', message: 'Too long.' }
    )
    hookGate.resolve()
    hookGate = null
    await settle()
    expect(ctx.getFieldValue('guarded')).toBe('First')
    expect(row('guarded')?.status).toBe('done')
    expect(change('guarded')).toMatchObject({ previous: 'Old guarded', committed: 'First' })
    await finish()
  })

  it('skips when the field changed during the run', async () => {
    await mount()
    await start(['title'])
    typed('title', 'Typed meanwhile')
    await push({ type: 'result', path: 'title', value: 'New title' })
    expect(ctx.getFieldValue('title')).toBe('Typed meanwhile')
    expect(row('title')).toMatchObject({ status: 'skipped', code: 'changed' })
    expect(session.getSnapshot().changes).toEqual([])
    await finish()
  })

  it('skips when a sibling hook write changed the target', async () => {
    await mount()
    await start(['title'])
    // A trusted hook on another field writes this path directly: no generation is taken.
    act(() => ctx.setFieldValue('title', 'Written by a sibling hook'))
    await push({ type: 'result', path: 'title', value: 'New title' })
    expect(ctx.getFieldValue('title')).toBe('Written by a sibling hook')
    expect(row('title')).toMatchObject({ status: 'skipped', code: 'changed' })
    await finish()
  })

  it('skips when the block item was deleted before delivery', async () => {
    await mount()
    await start([BLOCK])
    expect(lastRun().request.targets).toEqual([BLOCK])
    act(() => ctx.setFieldStore('content', []))
    await push({ type: 'result', path: BLOCK, value: 'New quote' })
    expect(ctx.getFieldValue('content')).toEqual([])
    expect(row(BLOCK)).toMatchObject({ status: 'skipped', code: 'removed' })
    expect(session.getSnapshot().changes).toEqual([])
    await finish()
  })

  it('adapts a rich-text create result and skips when the editor has no capability', async () => {
    const generated = { root: { type: 'root', children: [{ type: 'heading', children: [] }] } }
    const adapted = { root: { type: 'root', children: [{ type: 'paragraph', children: [] }] } }
    const seen: unknown[] = []
    const editor = (() => null) as unknown as RichTextEditorComponent
    editor.adaptGeneratedValue = async (value, target) => {
      seen.push([value, target.collectionPath, target.fieldPath, target.field.name])
      return { status: 'ok', value: adapted }
    }
    defineAdminConfig(adminConfig(editor))
    await mount()
    await commit('body', generated)
    expect(seen).toEqual([[generated, 'pages', 'body', 'body']])
    expect(ctx.getFieldValue('body')).toEqual(adapted)
    expect(change('body')).toMatchObject({ previous: null, committed: adapted })

    // The editor refuses the value: nothing is written.
    editor.adaptGeneratedValue = async () => ({ status: 'refused', reason: 'unsupported-content' })
    await commit('body', generated)
    expect(ctx.getFieldValue('body')).toEqual(adapted)
    expect(row('body')).toMatchObject({
      status: 'skipped',
      code: 'not-adaptable',
      message: 'unsupported-content',
    })

    // An editor component without the capability: nothing is written.
    defineAdminConfig(adminConfig((() => null) as unknown as RichTextEditorComponent))
    await commit('body', generated)
    expect(ctx.getFieldValue('body')).toEqual(adapted)
    expect(row('body')).toMatchObject({ status: 'skipped', code: 'no-editor-capability' })
  })

  it('shows what the server skipped or failed', async () => {
    await mount()
    await start(['title', 'summary'])
    await push(
      { type: 'context', richTextIncluded: false, truncated: true },
      { type: 'skipped', path: 'title', code: 'empty-source', message: 'Nothing to modify.' },
      { type: 'failed', path: 'summary', code: 'too-long', message: 'Too long.' }
    )
    expect(row('title')).toMatchObject({ status: 'skipped', code: 'empty-source' })
    expect(row('summary')).toMatchObject({
      status: 'failed',
      code: 'too-long',
      message: 'Too long.',
    })
    expect(session.getSnapshot().notices).toEqual(['context-truncated', 'rich-text-not-in-context'])
    await finish()
  })

  it('fails the remaining rows when the request ends with an error', async () => {
    await mount()
    await start(['title', 'summary'])
    await push({ type: 'result', path: 'title', value: 'New title' })
    await push({ type: 'error', message: 'The AI response ended before it was complete.' })
    lastRun().end()
    await settle()
    expect(row('title')?.status).toBe('done')
    expect(row('summary')).toMatchObject({ status: 'failed', code: 'request-failed' })
    expect(session.getSnapshot().error).toBe('The AI response ended before it was complete.')
    expect(session.getSnapshot().running).toBe(false)
  })
})

describe('change rows', () => {
  it('second run on a path keeps the original previous', async () => {
    await mount()
    await commit('title', 'First')
    await commit('title', 'Second')
    expect(ctx.getFieldValue('title')).toBe('Second')
    expect(session.getSnapshot().changes).toEqual([
      { path: 'title', label: 'Title', previous: 'Old title', committed: 'Second' },
    ])
  })
})

describe('stop', () => {
  it('stop keeps committed rows and drops later events', async () => {
    await mount()
    await start(['title', 'summary'])
    await push({ type: 'result', path: 'title', value: 'New title' })

    act(() => session.stop())
    expect(lastRun().signal.aborted).toBe(true)
    expect(session.getSnapshot().running).toBe(false)
    expect(row('title')?.status).toBe('done')
    expect(row('summary')).toMatchObject({ status: 'failed', code: 'stopped' })

    await push({ type: 'result', path: 'summary', value: 'Late summary' })
    expect(ctx.getFieldValue('summary')).toBe('Old summary')
    expect(session.getSnapshot().changes.map((c) => c.path)).toEqual(['title'])
    // The kept row is still revertible.
    expect(await session.revert('title')).toBe('reverted')
    expect(ctx.getFieldValue('title')).toBe('Old title')
  })

  it('stop during a delayed hook leaves the field unwritten and unrecorded', async () => {
    await mount()
    hookGate = deferred()
    hookResult = undefined
    await start(['guarded'])
    await push({ type: 'result', path: 'guarded', value: 'New guarded' })

    act(() => session.stop())
    hookGate.resolve()
    await settle()

    expect(ctx.getFieldValue('guarded')).toBe('Old guarded')
    expect(session.getSnapshot().changes).toEqual([])
    expect(row('guarded')).toMatchObject({ status: 'failed', code: 'stopped' })
  })

  it('editor input during the delayed hook supersedes the assistant write', async () => {
    await mount()
    hookGate = deferred()
    await start(['guarded'])
    await push({ type: 'result', path: 'guarded', value: 'New guarded' })

    typed('guarded', 'Typed during the hook')
    hookGate.resolve()
    await settle()

    expect(ctx.getFieldValue('guarded')).toBe('Typed during the hook')
    expect(row('guarded')).toMatchObject({ status: 'skipped', code: 'superseded' })
    expect(session.getSnapshot().changes).toEqual([])
    await finish()
  })

  it('delayed beforeChange overtaken by typing yields superseded', async () => {
    await mount()
    hookGate = deferred()
    // The mounted field still holds typing; it is flushed when the write settles input.
    let held: string | null = null
    act(() => {
      ctx.registerFieldControl('guarded', {
        flush: () => {
          if (held == null) return
          const value = held
          held = null
          ctx.claimPathGeneration('guarded')
          ctx.setFieldValue('guarded', value)
        },
      })
    })
    await start(['guarded'])
    await push({ type: 'result', path: 'guarded', value: 'New guarded' })
    held = 'Held in the field'
    hookGate.resolve()
    await settle()

    expect(ctx.getFieldValue('guarded')).toBe('Held in the field')
    expect(row('guarded')).toMatchObject({ status: 'skipped', code: 'superseded' })
    await finish()
  })
})

describe('save', () => {
  it('a save beginning mid-run stops the run and earlier rows survive a cancelled or refused save', async () => {
    await mount()
    await start(['title', 'summary'])
    await push({ type: 'result', path: 'title', value: 'New title' })

    act(() => ctx.setSavingInProgress(true))
    expect(lastRun().signal.aborted).toBe(true)
    expect(session.getSnapshot().running).toBe(false)
    expect(row('summary')).toMatchObject({ status: 'failed', code: 'stopped-saving' })
    await push({ type: 'result', path: 'summary', value: 'Late' })
    expect(ctx.getFieldValue('summary')).toBe('Old summary')

    // The save is refused or cancelled: nothing is cleared.
    act(() => ctx.setSavingInProgress(false))
    expect(session.getSnapshot().changes.map((c) => c.path)).toEqual(['title'])
    expect(await session.revert('title')).toBe('reverted')
    // And the assistant can run again.
    await commit('summary', 'After the failed save')
    expect(ctx.getFieldValue('summary')).toBe('After the failed save')
  })

  it('failed save preserves changes', async () => {
    await mount()
    await commit('title', 'New title')
    act(() => ctx.setSavingInProgress(true))
    act(() => ctx.setSavingInProgress(false))
    expect(session.getSnapshot().changes).toEqual([
      { path: 'title', label: 'Title', previous: 'Old title', committed: 'New title' },
    ])
  })

  it('refuses to start while a save is in progress', async () => {
    await mount()
    act(() => ctx.setSavingInProgress(true))
    await start(['title'])
    expect(fake.runs).toHaveLength(0)
    expect(row('title')).toMatchObject({ status: 'failed', code: 'stopped-saving' })
  })

  it('notifySaved clears changes and drops late events', async () => {
    await mount()
    await start(['title', 'summary'])
    await push({ type: 'result', path: 'title', value: 'New title' })
    expect(session.getSnapshot().changes).toHaveLength(1)

    act(() => session.notifySaved())
    expect(session.getSnapshot()).toMatchObject({ running: false, rows: [], changes: [] })
    expect(lastRun().signal.aborted).toBe(true)

    await push({ type: 'result', path: 'summary', value: 'Late' })
    expect(ctx.getFieldValue('summary')).toBe('Old summary')
    expect(session.getSnapshot().changes).toEqual([])
    expect(await session.revert('title')).toBe('skipped')
  })

  it('a write that lands as the form is saved is not recorded', async () => {
    await mount()
    hookGate = deferred()
    await start(['guarded'])
    await push({ type: 'result', path: 'guarded', value: 'New guarded' })
    act(() => session.notifySaved())
    hookGate.resolve()
    await settle()
    expect(ctx.getFieldValue('guarded')).toBe('Old guarded')
    expect(session.getSnapshot().changes).toEqual([])
  })

  it('dispose prevents a late result writing into a new form', async () => {
    await mount()
    await start(['title'])
    const old = lastRun()
    session.dispose()
    expect(old.signal.aborted).toBe(true)
    old.push({ type: 'result', path: 'title', value: 'Late title' })
    await settle()
    expect(ctx.getFieldValue('title')).toBe('Old title')
    // A disposed session does nothing further.
    await session.run({ mode: 'create', instruction: 'Again please', targets: ['title'] })
    expect(fake.runs).toHaveLength(1)
  })
})

describe('revert', () => {
  it('revert restores previous and removes the row', async () => {
    await mount()
    await commit('title', 'New title')
    expect(await session.revert('title')).toBe('reverted')
    await settle()
    expect(ctx.getFieldValue('title')).toBe('Old title')
    expect(session.getSnapshot().changes).toEqual([])
  })

  it('revert asks for confirmation after a later edit', async () => {
    await mount()
    await commit('title', 'New title')
    typed('title', 'Edited afterwards')

    expect(await session.revert('title')).toBe('needs-confirmation')
    expect(ctx.getFieldValue('title')).toBe('Edited afterwards')
    expect(session.getSnapshot().changes).toHaveLength(1)

    expect(await session.revert('title', { discardLaterEdits: true })).toBe('reverted')
    expect(ctx.getFieldValue('title')).toBe('Old title')
    expect(session.getSnapshot().changes).toEqual([])
  })

  it('confirmed revert is skipped if the field changes after confirmation', async () => {
    await mount()
    hookResult = undefined
    await commit('guarded', 'New guarded')
    typed('guarded', 'Edited afterwards')

    hookGate = deferred()
    const reverting = session.revert('guarded', { discardLaterEdits: true })
    await settle()
    // The editor types again after confirming, while the revert's hook runs.
    typed('guarded', 'Edited after confirming')
    hookGate.resolve()
    expect(await reverting).toBe('skipped')
    expect(ctx.getFieldValue('guarded')).toBe('Edited after confirming')
    expect(session.getSnapshot().changes).toHaveLength(1)
  })

  it('waits for a flushed edit still in its hook, then asks before discarding it', async () => {
    await mount()
    await commit('guarded', 'New guarded')
    // The mounted field holds typing. Flushing it starts the field's typed
    // change, whose hook has not finished: the store still shows the
    // assistant's value.
    hookGate = deferred()
    let held: string | null = 'Typed before clicking revert'
    act(() => {
      ctx.registerFieldControl('guarded', {
        flush: () => {
          if (held == null) return
          const value = held
          held = null
          ctx.claimPathGeneration('guarded')
          ctx.trackFieldChange(
            (hookGate as ReturnType<typeof deferred>).promise.then(() => {
              ctx.setFieldValue('guarded', value)
            })
          )
        },
      })
    })

    const reverting = session.revert('guarded')
    await settle()
    expect(ctx.getFieldValue('guarded')).toBe('New guarded')
    hookGate.resolve()
    hookGate = null
    expect(await reverting).toBe('needs-confirmation')
    expect(ctx.getFieldValue('guarded')).toBe('Typed before clicking revert')
    expect(session.getSnapshot().changes).toHaveLength(1)
  })

  it('a confirmed revert protects an edit made while it waits for another field', async () => {
    await mount()
    await commit('title', 'New title')
    typed('title', 'Edited afterwards')
    // A different field has a typed change whose hook is still running.
    const sibling = deferred()
    act(() => {
      ctx.trackFieldChange(sibling.promise)
    })

    const reverting = session.revert('title', { discardLaterEdits: true })
    await settle()
    // The editor types in the title again after confirming, before the revert writes.
    typed('title', 'Typed after confirming')
    sibling.resolve()
    expect(await reverting).toBe('skipped')
    expect(ctx.getFieldValue('title')).toBe('Typed after confirming')
    expect(session.getSnapshot().changes).toHaveLength(1)
  })

  it('a revert still in its hook writes nothing once the form is saved or left', async () => {
    for (const invalidate of ['notifySaved', 'dispose'] as const) {
      await mount()
      hookResult = undefined
      await commit('guarded', 'New guarded')
      hookGate = deferred()
      const reverting = session.revert('guarded')
      await settle()
      act(() => session[invalidate]())
      hookGate.resolve()
      hookGate = null
      expect(await reverting).toBe('skipped')
      await settle()
      expect(ctx.getFieldValue('guarded')).toBe('New guarded')
      act(() => root.unmount())
      root = createRoot(container)
    }
  })

  it('revert all does not continue once the form is saved', async () => {
    await mount()
    await commit('guarded', 'New guarded')
    await commit('title', 'New title')
    hookGate = deferred()
    const reverting = session.revertAll()
    await settle()
    act(() => session.notifySaved())
    hookGate.resolve()
    hookGate = null
    expect(await reverting).toEqual({
      reverted: [],
      needsConfirmation: [],
      skipped: ['guarded', 'title'],
    })
    expect(ctx.getFieldValue('guarded')).toBe('New guarded')
    expect(ctx.getFieldValue('title')).toBe('New title')
  })

  it('revert all reverts clean rows and reports edited rows without overwriting them', async () => {
    await mount()
    await commit('title', 'New title')
    await commit('summary', 'New summary')
    await commit(BLOCK, 'New quote')
    typed('summary', 'Edited afterwards')

    const result = await session.revertAll()
    expect(result).toEqual({
      reverted: ['title', BLOCK],
      needsConfirmation: ['summary'],
      skipped: [],
    })
    expect(ctx.getFieldValue('title')).toBe('Old title')
    expect(ctx.getFieldValue(BLOCK)).toBe('Old quote')
    expect(ctx.getFieldValue('summary')).toBe('Edited afterwards')
    expect(session.getSnapshot().changes.map((c) => c.path)).toEqual(['summary'])
  })
})

describe('preview', () => {
  it('preview shows one unit at a time and never mixes deltas from two units', async () => {
    await mount()
    await start(['title', 'summary'])
    vi.useFakeTimers()
    const advance = async () => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150)
      })
    }

    lastRun().push({ type: 'unit.start', unit: 1, paths: ['title'] })
    lastRun().push({ type: 'unit.start', unit: 2, paths: ['summary'] })
    lastRun().push({ type: 'delta', unit: 2, text: 'BBB' })
    lastRun().push({ type: 'delta', unit: 1, text: 'AAA' })
    lastRun().push({ type: 'delta', unit: 2, text: 'BBB' })
    await advance()
    // Unit 1 is the lowest running unit; unit 2's text is not shown yet.
    expect(session.getSnapshot()).toMatchObject({ preview: 'AAA', previewPath: 'title' })

    // Only the last 200 characters are kept.
    lastRun().push({ type: 'delta', unit: 1, text: 'x'.repeat(250) })
    await advance()
    expect(session.getSnapshot().preview).toBe('x'.repeat(200))

    // Unit 1 finishes: the window moves to unit 2 and shows only its text.
    lastRun().push({ type: 'result', path: 'title', value: 'New title' })
    await advance()
    expect(session.getSnapshot()).toMatchObject({ preview: 'BBBBBB', previewPath: 'summary' })

    lastRun().push({ type: 'result', path: 'summary', value: 'New summary' })
    lastRun().push({ type: 'done', usage: { inputTokens: 1, outputTokens: 1 } })
    lastRun().end()
    await advance()
    expect(session.getSnapshot()).toMatchObject({ running: false, preview: '' })
    expect(session.getSnapshot().previewPath).toBeUndefined()
  })
})

describe('model choice', () => {
  it('uses the default until the editor chooses, then remembers the choice', async () => {
    await mount()
    expect(session.getSnapshot().model).toEqual({ provider: 'anthropic', model: 'model-a' })
    act(() => session.setModel({ provider: 'openai', model: 'model-b' }))
    expect(JSON.parse(localStorage.getItem(AI_ASSISTANT_MODEL_STORAGE_KEY) ?? 'null')).toEqual({
      provider: 'openai',
      model: 'model-b',
    })
    session.dispose()

    await mount()
    expect(session.getSnapshot().model).toEqual({ provider: 'openai', model: 'model-b' })
    await start(['title'])
    expect(lastRun().request.model).toEqual({ provider: 'openai', model: 'model-b' })
    await finish()
  })

  it('ignores a stored model that is no longer allowed', async () => {
    localStorage.setItem(
      AI_ASSISTANT_MODEL_STORAGE_KEY,
      JSON.stringify({ provider: 'google', model: 'retired-model' })
    )
    await mount()
    expect(session.getSnapshot().model).toEqual({ provider: 'anthropic', model: 'model-a' })

    localStorage.setItem(AI_ASSISTANT_MODEL_STORAGE_KEY, 'not json')
    session.dispose()
    await mount()
    expect(session.getSnapshot().model).toEqual({ provider: 'anthropic', model: 'model-a' })
  })

  it('reports a disabled discovery', async () => {
    await mount({ enabled: false, models: [], defaultModel: null })
    expect(session.getSnapshot().discovery).toEqual({
      enabled: false,
      models: [],
      defaultModel: null,
    })
    expect(session.getSnapshot().model).toBeNull()
  })
})
