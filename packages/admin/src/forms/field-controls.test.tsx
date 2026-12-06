/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act, useEffect } from 'react'

import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { type FieldControl, FormProvider, useFormContext } from './form-context'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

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

const Registered = ({ path, control }: { path: string; control: FieldControl }) => {
  const { registerFieldControl } = useFormContext()
  useEffect(() => registerFieldControl(path, control), [registerFieldControl, path, control])
  return null
}

const mount = (controls: Record<string, FieldControl>) => {
  const harness = {} as { ctx: Ctx }
  const Probe = () => {
    harness.ctx = useFormContext()
    return null
  }
  act(() => {
    root.render(
      <FormProvider initialData={{ title: 'old', body: 'old' }}>
        <Probe />
        {Object.entries(controls).map(([path, control]) => (
          <Registered key={path} path={path} control={control} />
        ))}
      </FormProvider>
    )
  })
  return harness
}

describe('mounted field controls', () => {
  it('flushMountedFields calls every registered flush and waits for field changes', async () => {
    const order: string[] = []
    let ctx: Ctx | undefined
    const controls: Record<string, FieldControl> = {
      title: {
        flush: async () => {
          await Promise.resolve()
          ctx?.setFieldValue('title', 'flushed title')
          order.push('title')
        },
      },
      body: {
        flush: () => {
          ctx?.setFieldValue('body', 'flushed body')
          order.push('body')
        },
      },
      // A control without a flush is skipped.
      summary: {},
    }
    const harness = mount(controls)
    ctx = harness.ctx

    await act(async () => {
      await harness.ctx.flushMountedFields()
    })

    expect(order.sort()).toEqual(['body', 'title'])
    expect(harness.ctx.getFieldValue('title')).toBe('flushed title')
    expect(harness.ctx.getFieldValue('body')).toBe('flushed body')
  })

  it('flushField flushes one path only', async () => {
    const flushed: string[] = []
    const harness = mount({
      title: { flush: () => void flushed.push('title') },
      body: { flush: () => void flushed.push('body') },
    })
    await harness.ctx.flushField('body')
    await harness.ctx.flushField('missing')
    expect(flushed).toEqual(['body'])
  })

  it('getFieldWritable defaults to ok and reflects a registered control', () => {
    let writable = true
    const harness = mount({
      body: {
        writable: () => (writable ? { ok: true } : { ok: false, reason: 'source-view' }),
      },
    })
    expect(harness.ctx.getFieldWritable('title')).toEqual({ ok: true })
    expect(harness.ctx.getFieldWritable('body')).toEqual({ ok: true })
    writable = false
    expect(harness.ctx.getFieldWritable('body')).toEqual({ ok: false, reason: 'source-view' })
  })

  it('controls unregister on unmount', async () => {
    const flushed: string[] = []
    const control: FieldControl = {
      flush: () => void flushed.push('body'),
      writable: () => ({ ok: false, reason: 'source-view' }),
    }
    const harness = {} as { ctx: Ctx }
    const Probe = () => {
      harness.ctx = useFormContext()
      return null
    }
    const render = (mounted: boolean) =>
      act(() => {
        root.render(
          <FormProvider initialData={{}}>
            <Probe />
            {mounted ? <Registered path="body" control={control} /> : null}
          </FormProvider>
        )
      })
    render(true)
    expect(harness.ctx.getFieldWritable('body').ok).toBe(false)
    render(false)
    expect(harness.ctx.getFieldWritable('body')).toEqual({ ok: true })
    await harness.ctx.flushMountedFields()
    expect(flushed).toEqual([])
  })

  it('captureFieldTarget fails when the address holds another value', () => {
    const harness = mount({})
    const still = harness.ctx.captureFieldTarget('title')
    expect(still()).toBe(true)
    act(() => harness.ctx.setFieldValue('body', 'unrelated'))
    expect(still()).toBe(true)
    act(() => harness.ctx.setFieldValue('title', 'changed'))
    expect(still()).toBe(false)
  })

  it('captureFieldTarget fails for a positional address after a structural change', () => {
    const harness = {} as { ctx: Ctx }
    const Probe = () => {
      harness.ctx = useFormContext()
      return null
    }
    const second = { _id: 'b' }
    act(() => {
      root.render(
        <FormProvider initialData={{ items: [{}, {}], blocks: [{ _id: 'a' }, second] }}>
          <Probe />
        </FormProvider>
      )
    })
    const positional = harness.ctx.captureFieldTarget('items[0].note')
    const byId = harness.ctx.captureFieldTarget('blocks[id=b].note')
    // A sibling edit is not structural.
    act(() => harness.ctx.setFieldValue('items[1].note', 'sibling'))
    expect(positional()).toBe(true)

    // Removing the first item of each list: both addresses still hold
    // `undefined`, but the positional one may now name another item.
    act(() => {
      harness.ctx.setFieldStore('items', [harness.ctx.getFieldValue('items')[1]])
      harness.ctx.setFieldStore('blocks', [second])
    })
    expect(positional()).toBe(false)
    expect(byId()).toBe(true)
  })
})
