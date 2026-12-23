/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import { CopyButton, DatePicker, Drawer, DrawerProvider } from '@byline/ui/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const click = (element: Element | null | undefined) =>
  act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

const buttonNamed = (text: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)

describe('DatePicker cancel', () => {
  async function pickThenCancel(initialValue: Date) {
    const onDateChange = vi.fn<(date: Date | null) => void>()
    await act(async () => {
      root.render(
        <DatePicker
          id="when"
          name="when"
          mode="datetime"
          initialValue={initialValue}
          onDateChange={onDateChange}
        />
      )
    })
    await click(container.querySelector('#when'))
    await click(buttonNamed('02:30'))
    const picked = onDateChange.mock.calls.at(-1)?.[0]
    await click(buttonNamed('Cancel'))
    return { picked, onDateChange }
  }

  it('reports the value the picker opened with', async () => {
    const opened = new Date(2026, 5, 10, 9, 15)
    const { picked, onDateChange } = await pickThenCancel(opened)

    expect(picked?.getHours()).toBe(2)
    expect(onDateChange.mock.calls.at(-1)?.[0]?.getTime()).toBe(opened.getTime())
    expect((container.querySelector('#when') as HTMLInputElement).value).toContain('09:15')
  })

  it('copes with an initial value that arrives as a date string', async () => {
    // A form can hand the picker a serialized date at runtime.
    const opened = new Date(2026, 5, 10, 9, 15)
    const { onDateChange } = await pickThenCancel(opened.toISOString() as unknown as Date)

    const restored = onDateChange.mock.calls.at(-1)?.[0]
    expect(new Date(restored as Date).getTime()).toBe(opened.getTime())
  })

  it('reports nothing when cancelled without a pick', async () => {
    const onDateChange = vi.fn<(date: Date | null) => void>()
    await act(async () => {
      root.render(
        <DatePicker
          id="when"
          name="when"
          mode="datetime"
          initialValue={new Date(2026, 5, 10, 9, 15)}
          onDateChange={onDateChange}
        />
      )
    })
    await click(container.querySelector('#when'))
    await click(buttonNamed('Cancel'))
    expect(onDateChange).not.toHaveBeenCalled()
  })
})

describe('accessible names', () => {
  const dialogName = () => {
    const dialog = document.querySelector('[role="dialog"]')
    const label = dialog?.getAttribute('aria-label')
    if (label != null) return label
    const id = dialog?.getAttribute('aria-labelledby')
    return id == null ? undefined : document.getElementById(id)?.textContent
  }

  it('names a drawer by the heading in its header', async () => {
    await act(async () => {
      root.render(
        <DrawerProvider>
          <Drawer id="example" isOpen onDismiss={() => {}}>
            <Drawer.Container>
              <Drawer.Header>
                <h2>New role</h2>
              </Drawer.Header>
              <Drawer.Content>body</Drawer.Content>
            </Drawer.Container>
          </Drawer>
        </DrawerProvider>
      )
    })
    expect(dialogName()).toBe('New role')
  })

  it('names a drawer by an explicit label when it is given one', async () => {
    await act(async () => {
      root.render(
        <DrawerProvider>
          <Drawer id="example" isOpen onDismiss={() => {}} ariaLabel="Version history">
            <Drawer.Container>
              <Drawer.Content>body</Drawer.Content>
            </Drawer.Container>
          </Drawer>
        </DrawerProvider>
      )
    })
    expect(dialogName()).toBe('Version history')
  })

  it('names the copy button by its hover text', async () => {
    await act(async () => {
      root.render(<CopyButton text="value" hoverText="Copy link" />)
    })
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Copy link')
  })
})
