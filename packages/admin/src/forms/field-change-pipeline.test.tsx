/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import type { Field, FieldHookContext } from '@byline/core'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useFieldChangeHandler } from '../fields/use-field-change-handler'
import { FormProvider, useFormContext } from './form-context'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const deferred = () => {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** Let pending promise continuations run. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

type Ctx = ReturnType<typeof useFormContext>

interface Typed {
  field: Field
  path: string
}

interface Harness {
  ctx: Ctx
  /** Typed change handlers, keyed by path. */
  typed: Record<string, (value: unknown) => void>
}

const mount = ({
  initialData = { title: 'old' },
  fields,
  typed = [],
}: {
  initialData?: Record<string, any>
  fields?: Field[]
  typed?: Typed[]
} = {}): Harness => {
  const harness = { typed: {} } as Harness

  const TypedProbe = ({ field, path }: Typed) => {
    harness.typed[path] = useFieldChangeHandler(field, path)
    return null
  }
  const Probe = () => {
    harness.ctx = useFormContext()
    return null
  }

  act(() => {
    root.render(
      <FormProvider initialData={initialData} fields={fields}>
        <Probe />
        {typed.map((t) => (
          <TypedProbe key={t.path} field={t.field} path={t.path} />
        ))}
      </FormProvider>
    )
  })
  return harness
}

const guardFor = (ctx: Ctx, path: string) => ({
  generation: ctx.getPathGeneration(path),
  value: ctx.getFieldValue(path),
})

/** A field whose `beforeChange` waits on a gate before returning `result`. */
const gatedField = (
  gate: Promise<void>,
  result?: (ctx: FieldHookContext) => any,
  name = 'title'
): Field => ({
  name,
  type: 'text',
  hooks: {
    beforeChange: async (ctx) => {
      await gate
      return result?.(ctx)
    },
  },
})

describe('guarded change commits', () => {
  it('commits once after hooks and returns the committed value', async () => {
    const field: Field = { name: 'title', type: 'text', hooks: { beforeChange: async () => {} } }
    const h = mount()
    const listener = vi.fn()
    h.ctx.subscribeField('title', listener)

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
    })

    expect(outcome).toEqual({ status: 'committed', value: 'new' })
    expect(h.ctx.getFieldValue('title')).toBe('new')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(h.ctx.getPatches()).toEqual([{ kind: 'field.set', path: 'title', value: 'new' }])
  })

  it('writes no provisional value or patch while a hook is pending', async () => {
    const gate = deferred()
    const h = mount()

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(gatedField(gate.promise), 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
      await flush()
    })

    expect(h.ctx.getFieldValue('title')).toBe('old')
    expect(h.ctx.getPatches()).toEqual([])
    expect(h.ctx.hasChanges()).toBe(false)

    await act(async () => {
      gate.resolve()
      await pending
    })
    expect(await pending).toEqual({ status: 'committed', value: 'new' })
    expect(h.ctx.getPatches()).toHaveLength(1)
  })

  it('returns the transformed value from beforeChange', async () => {
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: { beforeChange: (ctx) => ({ value: String(ctx.value).toUpperCase() }) },
    }
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
    })

    expect(outcome).toEqual({ status: 'committed', value: 'NEW' })
    expect(h.ctx.getFieldValue('title')).toBe('NEW')
  })

  it('returns blocked and sets the field error', async () => {
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: { beforeChange: () => ({ error: 'Not allowed' }) },
    }
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
    })

    expect(outcome).toEqual({ status: 'blocked', message: 'Not allowed' })
    expect(h.ctx.getErrors()).toEqual([{ field: 'title', message: 'Not allowed' }])
    expect(h.ctx.getFieldValue('title')).toBe('old')
    expect(h.ctx.getPatches()).toEqual([])
  })

  it('a throwing hook returns blocked and sets the field error', async () => {
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: {
        beforeChange: () => {
          throw new Error('Hook exploded')
        },
      },
    }
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
    })

    expect(outcome).toEqual({ status: 'blocked', message: 'Hook exploded' })
    expect(h.ctx.getErrors()).toEqual([{ field: 'title', message: 'Hook exploded' }])
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('a beforeValidate advisory error commits the value and sets the field error', async () => {
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: { beforeValidate: () => ({ error: 'Looks odd' }) },
    }
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
    })

    expect(outcome).toEqual({ status: 'committed', value: 'new' })
    expect(h.ctx.getFieldValue('title')).toBe('new')
    expect(h.ctx.getErrors()).toEqual([{ field: 'title', message: 'Looks odd' }])
  })
})

describe('guarded change entry checks', () => {
  it('skips when the captured generation is stale', async () => {
    const field: Field = { name: 'title', type: 'text' }
    const h = mount({ typed: [{ field, path: 'title' }] })
    const guard = guardFor(h.ctx, 'title')
    act(() => h.typed.title?.('old'))
    const generation = h.ctx.getPathGeneration('title')

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', { guard })
    })

    expect(outcome).toEqual({ status: 'skipped', reason: 'stale' })
    expect(h.ctx.getPathGeneration('title')).toBe(generation)
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('skips when the live value differs from the guard at entry', async () => {
    const field: Field = { name: 'title', type: 'text' }
    const h = mount()
    const generation = h.ctx.getPathGeneration('title')

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: { generation, value: 'something else' },
      })
    })

    expect(outcome).toEqual({ status: 'skipped', reason: 'stale' })
    expect(h.ctx.getPathGeneration('title')).toBe(generation)
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('compares rich JSON values structurally, regardless of key order', async () => {
    const field: Field = { name: 'body', type: 'richText' } as Field
    const body = { root: { type: 'root', children: [{ type: 'text', text: 'a', format: 0 }] } }
    const h = mount({ initialData: { body } })

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(field, 'body', 'next', {
        guard: {
          generation: h.ctx.getPathGeneration('body'),
          value: { root: { children: [{ format: 0, text: 'a', type: 'text' }], type: 'root' } },
        },
      })
    })

    expect(outcome).toEqual({ status: 'committed', value: 'next' })
  })

  it('skips when the block item was removed', async () => {
    const fields: Field[] = [
      {
        name: 'content',
        type: 'blocks',
        blocks: [{ blockType: 'entry', fields: [{ name: 'text', type: 'text' }] }],
      },
    ]
    const leaf: Field = { name: 'text', type: 'text' }
    const path = 'content[id=b1].text'
    const initialData = { content: [{ _id: 'b1', _type: 'entry', text: 'one' }] }

    // Removed before the change starts.
    const h = mount({ initialData, fields })
    const guard = guardFor(h.ctx, path)
    act(() => h.ctx.setFieldValue('content', []))
    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(leaf, path, 'two', { guard })
    })
    expect(outcome).toEqual({ status: 'skipped', reason: 'missing' })

    // Removed while a hook is pending.
    const gate = deferred()
    const later = mount({ initialData, fields })
    let pending!: Promise<unknown>
    await act(async () => {
      pending = later.ctx.commitGuardedChange(
        gatedField(gate.promise, undefined, 'text'),
        path,
        'two',
        {
          guard: guardFor(later.ctx, path),
        }
      )
      await flush()
    })
    act(() => later.ctx.setFieldValue('content', []))
    await act(async () => {
      gate.resolve()
      await pending
    })
    expect(await pending).toEqual({ status: 'skipped', reason: 'missing' })
    expect(later.ctx.getFieldValue('content')).toEqual([])
  })

  it('skips a read-only field and a field under a read-only ancestor', async () => {
    const h = mount({ initialData: { title: 'old', meta: { summary: 'short' } } })
    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange(
        { name: 'title', type: 'text', readOnly: true },
        'title',
        'new',
        { guard: guardFor(h.ctx, 'title') }
      )
    })
    expect(outcome).toEqual({ status: 'skipped', reason: 'read-only' })
    expect(h.ctx.getFieldValue('title')).toBe('old')

    const fields: Field[] = [
      { name: 'meta', type: 'group', readOnly: true, fields: [{ name: 'summary', type: 'text' }] },
    ]
    const nested = mount({ initialData: { meta: { summary: 'short' } }, fields })
    await act(async () => {
      outcome = await nested.ctx.commitGuardedChange(
        { name: 'summary', type: 'text' },
        'meta.summary',
        'longer',
        { guard: guardFor(nested.ctx, 'meta.summary') }
      )
    })
    expect(outcome).toEqual({ status: 'skipped', reason: 'read-only' })
    expect(nested.ctx.getFieldValue('meta.summary')).toBe('short')
  })
})

describe('guarded change races', () => {
  it('a typed edit during the delayed hook supersedes the guarded change', async () => {
    const gate = deferred()
    // The gate holds only the guarded value; the typed edit's hook runs straight through.
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: {
        beforeChange: async (ctx) => {
          if (ctx.value === 'guarded') await gate.promise
        },
      },
    }
    const h = mount({ typed: [{ field, path: 'title' }] })

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(field, 'title', 'guarded', {
        guard: guardFor(h.ctx, 'title'),
      })
      await flush()
    })
    await act(async () => {
      h.typed.title?.('typed')
      await flush()
    })
    expect(h.ctx.getFieldValue('title')).toBe('typed')

    await act(async () => {
      gate.resolve()
      await pending
    })
    expect(await pending).toEqual({ status: 'superseded' })
    expect(h.ctx.getFieldValue('title')).toBe('typed')
  })

  it('a raw sibling-hook write to the target during the delayed hook yields skipped stale', async () => {
    const gate = deferred()
    const sibling: Field = {
      name: 'other',
      type: 'text',
      hooks: {
        beforeChange: (ctx) => {
          ctx.setFieldValue('title', 'written by a sibling hook')
        },
      },
    }
    const h = mount({
      initialData: { title: 'old', other: '' },
      typed: [{ field: sibling, path: 'other' }],
    })

    let pending!: Promise<unknown>
    const generationBefore = h.ctx.getPathGeneration('title')
    await act(async () => {
      pending = h.ctx.commitGuardedChange(gatedField(gate.promise), 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
      await flush()
    })
    await act(async () => {
      h.typed.other?.('x')
      await flush()
    })
    // The raw write took no generation for the target.
    expect(h.ctx.getPathGeneration('title')).toBe(generationBefore + 1)

    await act(async () => {
      gate.resolve()
      await pending
    })
    expect(await pending).toEqual({ status: 'skipped', reason: 'stale' })
    expect(h.ctx.getFieldValue('title')).toBe('written by a sibling hook')
  })

  it('pending editor input during the delayed hook is flushed by settleInput and supersedes', async () => {
    const gate = deferred()
    const field: Field = { name: 'title', type: 'text' }
    const h = mount({ typed: [{ field, path: 'title' }] })

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(gatedField(gate.promise), 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        // The control's pending edit is emitted as a typed edit.
        settleInput: () => h.typed.title?.('flushed'),
      })
      await flush()
    })
    await act(async () => {
      gate.resolve()
      await pending
    })

    expect(await pending).toEqual({ status: 'superseded' })
    expect(h.ctx.getFieldValue('title')).toBe('flushed')
  })

  it('settleInput with nothing pending does not change the generation', async () => {
    const h = mount()
    const before = h.ctx.getPathGeneration('title')
    let generationDuringFlush = -1
    const settleInput = vi.fn((_path: string) => {
      generationDuringFlush = h.ctx.getPathGeneration('title')
    })

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange({ name: 'title', type: 'text' }, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        settleInput,
      })
    })

    expect(settleInput).toHaveBeenCalledWith('title')
    expect(outcome).toEqual({ status: 'committed', value: 'new' })
    expect(generationDuringFlush).toBe(before + 1)
    expect(h.ctx.getPathGeneration('title')).toBe(before + 1)
  })

  it('an abort during the delayed hook writes nothing and returns cancelled', async () => {
    const gate = deferred()
    const controller = new AbortController()
    const h = mount()

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(gatedField(gate.promise), 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        signal: controller.signal,
      })
      await flush()
    })
    controller.abort()
    await act(async () => {
      gate.resolve()
      await pending
    })

    expect(await pending).toEqual({ status: 'skipped', reason: 'cancelled' })
    expect(h.ctx.getFieldValue('title')).toBe('old')
    expect(h.ctx.getPatches()).toEqual([])
  })

  it('a hook callback that resolves after abort cannot write a sibling', async () => {
    const gate = deferred()
    const controller = new AbortController()
    const field = gatedField(gate.promise, (ctx) => {
      ctx.setFieldValue('sibling', 'late write')
    })
    const h = mount({ initialData: { title: 'old', sibling: 'untouched' } })

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        signal: controller.signal,
      })
      await flush()
    })
    controller.abort()
    await act(async () => {
      gate.resolve()
      await pending
    })

    expect(await pending).toEqual({ status: 'skipped', reason: 'cancelled' })
    expect(h.ctx.getFieldValue('sibling')).toBe('untouched')
  })

  it('not writable at final commit is skipped', async () => {
    const writable = vi
      .fn()
      .mockReturnValueOnce({ ok: true })
      .mockReturnValue({ ok: false, reason: 'Source view is open' })
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange({ name: 'title', type: 'text' }, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        writable,
      })
    })

    expect(writable).toHaveBeenCalledTimes(2)
    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'not-writable',
      message: 'Source view is open',
    })
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('a save that starts during the final input flush causes the write to be skipped', async () => {
    const h = mount()

    let outcome: unknown
    await act(async () => {
      outcome = await h.ctx.commitGuardedChange({ name: 'title', type: 'text' }, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
        settleInput: async () => {
          h.ctx.setSavingInProgress(true)
        },
      })
    })

    expect(outcome).toEqual({ status: 'skipped', reason: 'saving' })
    expect(h.ctx.getFieldValue('title')).toBe('old')
    expect(h.ctx.getPatches()).toEqual([])
  })

  it('a sibling hook write on behalf of a guarded change is refused while saving', async () => {
    const gate = deferred()
    const field = gatedField(gate.promise, (ctx) => {
      ctx.setFieldValue('sibling', 'written during save')
    })
    const h = mount({ initialData: { title: 'old', sibling: 'untouched' } })

    let pending!: Promise<unknown>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(field, 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
      await flush()
    })
    act(() => h.ctx.setSavingInProgress(true))
    await act(async () => {
      gate.resolve()
      await pending
    })

    expect(await pending).toEqual({ status: 'skipped', reason: 'saving' })
    expect(h.ctx.getFieldValue('sibling')).toBe('untouched')
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('waitForFieldChanges settles after a guarded change', async () => {
    const gate = deferred()
    const h = mount()
    let valueAtSettle: unknown = 'not settled'

    let pending!: Promise<unknown>
    let waiting!: Promise<void>
    await act(async () => {
      pending = h.ctx.commitGuardedChange(gatedField(gate.promise), 'title', 'new', {
        guard: guardFor(h.ctx, 'title'),
      })
      waiting = h.ctx.waitForFieldChanges().then(() => {
        valueAtSettle = h.ctx.getFieldValue('title')
      })
      await flush()
    })
    expect(valueAtSettle).toBe('not settled')

    await act(async () => {
      gate.resolve()
      await pending
      await waiting
    })
    expect(valueAtSettle).toBe('new')
  })
})

describe('typed edits keep their synchronous paths', () => {
  it('an idle widget unmounting does not supersede a guarded change on its path', async () => {
    const gate = deferred()
    const field = gatedField(gate.promise)
    const h = mount({ typed: [{ field, path: 'title' }] })
    const guard = guardFor(h.ctx, 'title')
    const outcome = h.ctx.commitGuardedChange(field, 'title', 'new', { guard })

    // The widget leaves (a tab switch) with no typed hook run of its own in flight.
    act(() => {
      root.render(
        <FormProvider initialData={{ title: 'old' }}>
          <span />
        </FormProvider>
      )
    })
    gate.resolve()
    await flush()
    // The provider keeps its identity across the re-render, so the store is the same.
    expect(await outcome).toEqual({ status: 'committed', value: 'new' })
  })

  it('a widget unmounting with a typed hook run in flight makes that run stale without claiming the path', async () => {
    const gate = deferred()
    const field = gatedField(gate.promise)
    const h = mount({ typed: [{ field, path: 'title' }] })
    act(() => h.typed.title('typed'))
    const before = h.ctx.getPathGeneration('title')
    act(() => {
      root.render(
        <FormProvider initialData={{ title: 'old' }}>
          <span />
        </FormProvider>
      )
    })
    expect(h.ctx.getPathGeneration('title')).toBe(before)
    gate.resolve()
    await flush()
    expect(h.ctx.getFieldValue('title')).toBe('old')
  })

  it('a delayed typed hook does not write after its widget moves to another path', async () => {
    const gate = deferred()
    const field = gatedField(gate.promise, undefined, 'label')
    const initialData = { items: [{ label: 'first' }, { label: 'second' }] }
    let ctx!: Ctx
    let change!: (value: unknown) => void
    const Widget = ({ path }: { path: string }) => {
      ctx = useFormContext()
      change = useFieldChangeHandler(field, path)
      return null
    }
    const render = (path: string) =>
      act(() => {
        root.render(
          <FormProvider initialData={initialData}>
            <Widget path={path} />
          </FormProvider>
        )
      })

    render('items[0].label')
    act(() => change('typed into the first item'))
    // The item moves: the same widget instance now addresses position 1.
    render('items[1].label')
    const generationAtNewPath = ctx.getPathGeneration('items[1].label')
    gate.resolve()
    await flush()

    expect(ctx.getFieldValue('items[0].label')).toBe('first')
    expect(ctx.getFieldValue('items[1].label')).toBe('second')
    // The move invalidated the widget's own work without claiming the new path.
    expect(ctx.getPathGeneration('items[1].label')).toBe(generationAtNewPath)
  })

  it('the no-hook typed path stays synchronous', () => {
    const field: Field = { name: 'title', type: 'text' }
    const h = mount({ typed: [{ field, path: 'title' }] })
    const before = h.ctx.getPathGeneration('title')

    act(() => {
      h.typed.title?.('typed')
      // Same tick: no promise stands between the edit and the store.
      expect(h.ctx.getFieldValue('title')).toBe('typed')
      expect(h.ctx.getPathGeneration('title')).toBe(before + 1)
    })
  })

  it('the advisory-only typed path commits before its hook resolves', async () => {
    const gate = deferred()
    const field: Field = {
      name: 'title',
      type: 'text',
      hooks: {
        beforeValidate: async () => {
          await gate.promise
        },
      },
    }
    const h = mount({ typed: [{ field, path: 'title' }] })

    act(() => {
      h.typed.title?.('typed')
      expect(h.ctx.getFieldValue('title')).toBe('typed')
    })

    await act(async () => {
      gate.resolve()
      await h.ctx.waitForFieldChanges()
    })
    expect(h.ctx.getFieldValue('title')).toBe('typed')
  })
})
