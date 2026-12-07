/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import type { AdminResourceConfig, DocumentPatch, Field } from '@byline/core'
import { defineAdminConfig } from '@byline/core'
import { adminTranslations } from '@byline/i18n/admin'
import { I18nProvider } from '@byline/i18n/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FormProvider, useFormContext } from '../../forms/form-context'
import { FormLayout } from '../../forms/form-layout'
import { useFormSubmission } from '../../forms/use-form-submission'
import { BylineFieldServicesProvider } from '../field-services-context'

// The behaviours here need the real form store and the real header, which a
// unit test of `renameBlock` cannot reach: what a commit writes against live
// values, how often it writes, and where a validation message is shown.

const globalWithAct = globalThis as any
globalWithAct.IS_REACT_ACT_ENVIRONMENT = true

const blocksField = (readOnly: boolean): Field[] => [
  {
    name: 'content',
    label: 'Content',
    type: 'blocks',
    blocks: [
      {
        blockType: 'note',
        label: 'Note',
        fields: [{ name: 'body', label: 'Body', type: 'text', optional: true }],
      },
    ],
    readOnly,
  } as unknown as Field,
]
const fields = blocksField(false)
const adminConfig = { layout: { main: ['content'] } } as AdminResourceConfig

defineAdminConfig({
  i18n: {
    admin: { defaultLocale: 'en', locales: ['en'] },
    content: { defaultLocale: 'en', locales: ['en'] },
  },
  collections: [{ path: 'pages', labels: { singular: 'Page', plural: 'Pages' }, fields }],
  slugifier: (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-'),
})

type Form = ReturnType<typeof useFormContext>
let form: Form
let save: () => Promise<void>
const onSubmit = vi.fn(async (_payload: { data: any }) => {})
const Probe = () => {
  form = useFormContext()
  save = useFormSubmission({ mode: 'edit', fields, onSubmit, isBlocked: () => false }).submit
  return null
}

let container: HTMLDivElement
let root: Root

const render = (formFields: Field[]) => {
  act(() => {
    root.render(
      <I18nProvider
        bundle={adminTranslations({ locales: ['en'] })}
        activeLocale="en"
        defaultLocale="en"
        localeDefinitions={[{ code: 'en', nativeName: 'English' }]}
      >
        <BylineFieldServicesProvider
          services={
            {
              getCollectionDocuments: async () => ({ docs: [], total: 0 }),
              uploadField: async () => ({}),
            } as any
          }
        >
          <FormProvider
            initialData={{
              fields: { content: [{ _id: 'a', _type: 'note', _label: 'Old', body: 'Hello' }] },
            }}
            collectionPath="pages"
          >
            <FormLayout
              fields={formFields}
              adminConfig={adminConfig}
              activeTabBySet={{}}
              onTabChange={() => {}}
            />
            <Probe />
          </FormProvider>
        </BylineFieldServicesProvider>
      </I18nProvider>
    )
  })
}

beforeEach(() => {
  onSubmit.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  render(fields)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const labelInput = () =>
  container.querySelector<HTMLInputElement>('input.byline-sortable-label-input')
const header = () => container.querySelector('.byline-sortable-header') as HTMLElement
const labelPatches = () =>
  form.getPatches().filter((patch: DocumentPatch) => patch.kind === 'block.setLabel')

const type = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const press = (input: HTMLInputElement, key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    )
  })
const clickSave = () => act(() => save())
const bodyInput = () =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input')).find(
    (input) => input.value === 'Hello'
  ) as HTMLInputElement
const alertText = () => container.querySelector('[role="alert"]')?.textContent
const blur = (input: HTMLInputElement) =>
  act(() => {
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })

/** Start a rename the way an editor does: the item's menu, then "Rename". */
const startRename = () => {
  const trigger = header().querySelector<HTMLButtonElement>('button[aria-label="Item actions"]')
  expect(trigger).not.toBeNull()
  act(() => {
    trigger?.click()
  })
  const rename = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    (item) => item.textContent?.trim() === 'Rename'
  )
  expect(rename).toBeDefined()
  act(() => {
    rename?.click()
  })
  const input = labelInput()
  expect(input).not.toBeNull()
  return input as HTMLInputElement
}

describe('renaming a block in the blocks field', () => {
  it("shows the editor's label followed by the block type", () => {
    expect(header().querySelector('.byline-sortable-label-text')?.textContent).toBe('Old')
    expect(header().querySelector('.byline-sortable-label-secondary')?.textContent).toBe('Note')
  })

  it('keeps an unsaved edit to a field in the block', () => {
    const body = Array.from(container.querySelectorAll<HTMLInputElement>('input')).find(
      (input) => input.value === 'Hello'
    ) as HTMLInputElement
    type(body, 'Edited')

    const input = startRename()
    type(input, 'Intro')
    press(input, 'Enter')

    expect(form.getFieldValue('content')).toEqual([
      { _id: 'a', _type: 'note', _label: 'Intro', body: 'Edited' },
    ])
    expect(labelPatches()).toEqual([
      { kind: 'block.setLabel', path: 'content', blockId: 'a', label: 'Intro' },
    ])
    expect(form.getPatches().some((patch) => patch.kind === 'field.set')).toBe(true)
    expect(header().querySelector('.byline-sortable-label-text')?.textContent).toBe('Intro')
  })

  it('commits once when Enter is followed by a blur', () => {
    const input = startRename()
    type(input, 'Intro')
    press(input, 'Enter')
    blur(input)

    expect(labelPatches()).toHaveLength(1)
    expect(labelInput()).toBeNull()
  })

  it('commits on blur', () => {
    const input = startRename()
    type(input, 'Blurred')
    blur(input)

    expect(labelPatches()).toEqual([
      { kind: 'block.setLabel', path: 'content', blockId: 'a', label: 'Blurred' },
    ])
  })

  it('cancels on Escape', () => {
    const input = startRename()
    type(input, 'Discarded')
    press(input, 'Escape')

    expect(labelPatches()).toHaveLength(0)
    expect(labelInput()).toBeNull()
    expect(header().querySelector('.byline-sortable-label-text')?.textContent).toBe('Old')
  })

  it('keeps an over-long label in the open input and explains why', () => {
    const input = startRename()
    type(input, 'x'.repeat(81))
    press(input, 'Enter')

    expect(labelPatches()).toHaveLength(0)
    expect(labelInput()?.value).toBe('x'.repeat(81))
    expect(container.querySelector('.byline-sortable-label-error')?.textContent).toBe(
      'A block label must be at most 80 characters.'
    )
  })

  it('accepts 80 characters with a space either side', () => {
    const input = startRename()
    type(input, ` ${'x'.repeat(80)} `)
    press(input, 'Enter')

    expect(labelPatches()).toMatchObject([{ label: 'x'.repeat(80) }])
  })

  it('shows a validation message from a save under the block header', () => {
    act(() => {
      form.setFieldError('content[id=a]', 'blockLabel.tooLong')
    })

    expect(container.querySelector('.byline-sortable-label-error')?.textContent).toBe(
      'A block label must be at most 80 characters.'
    )
  })

  it('shows the label on a read-only field and offers no Rename action', () => {
    render(blocksField(true))

    expect(header().querySelector('.byline-sortable-label-text')?.textContent).toBe('Old')
    const trigger = header().querySelector<HTMLButtonElement>('button[aria-label="Item actions"]')
    act(() => {
      trigger?.click()
    })
    const items = Array.from(document.body.querySelectorAll('[role="menuitem"]')).map((item) =>
      item.textContent?.trim()
    )
    expect(items).toContain('Remove')
    expect(items).not.toContain('Rename')
  })
})

describe('saving while a rename is refused', () => {
  const refuseRename = () => {
    type(bodyInput(), 'Edited')
    const input = startRename()
    type(input, 'x'.repeat(81))
    // Clicking Save moves focus out of the input first.
    blur(input)
    return input
  }

  it('does not submit, and keeps the text the editor typed', async () => {
    refuseRename()
    await clickSave()

    expect(onSubmit).not.toHaveBeenCalled()
    expect(labelInput()?.value).toBe('x'.repeat(81))
    expect(alertText()).toBe('A block label must be at most 80 characters.')
    expect(form.getErrors()).toEqual([{ field: 'content[id=a]', message: 'blockLabel.tooLong' }])
  })

  it('saves once the label is corrected', async () => {
    const input = refuseRename()
    await clickSave()
    type(input, 'Intro')
    press(input, 'Enter')

    expect(form.getErrors()).toEqual([])
    await clickSave()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0].data.content).toEqual([
      { _id: 'a', _type: 'note', _label: 'Intro', body: 'Edited' },
    ])
  })

  it('saves the stored label once the rename is cancelled', async () => {
    const input = refuseRename()
    await clickSave()
    press(input, 'Escape')

    expect(form.getErrors()).toEqual([])
    await clickSave()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0].data.content).toEqual([
      { _id: 'a', _type: 'note', _label: 'Old', body: 'Edited' },
    ])
  })

  it('stops blocking a save when the block is removed mid-rename', async () => {
    refuseRename()
    act(() => {
      root.render(null)
    })
    render(fields)
    type(bodyInput(), 'Edited')
    await clickSave()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('a label error reported by a save', () => {
  it('is cleared by a successful rename', () => {
    act(() => form.setFieldError('content[id=a]', 'blockLabel.tooLong'))
    const input = startRename()
    type(input, 'Intro')
    press(input, 'Enter')
    expect(form.getErrors()).toEqual([])
  })

  it('leaves an unrelated error on the block in place', () => {
    act(() => form.setFieldError('content[id=a]', 'Unknown block type'))
    const input = startRename()
    type(input, 'Intro')
    press(input, 'Enter')
    expect(form.getErrors()).toEqual([{ field: 'content[id=a]', message: 'Unknown block type' }])
  })
})

describe('renaming with an input method editor', () => {
  it('leaves Enter and Escape to the composition, then commits normally', () => {
    const input = startRename()
    type(input, '\u5e8f\u8a00')

    press(input, 'Enter', { isComposing: true })
    expect(labelInput()).not.toBeNull()
    expect(labelPatches()).toEqual([])

    press(input, 'Escape', { isComposing: true })
    expect(labelInput()?.value).toBe('\u5e8f\u8a00')

    // Some browsers report the key that ends a composition as keyCode 229.
    press(input, 'Enter', { keyCode: 229 })
    expect(labelInput()).not.toBeNull()

    press(input, 'Enter')
    expect(labelInput()).toBeNull()
    expect(labelPatches()).toEqual([
      { kind: 'block.setLabel', path: 'content', blockId: 'a', label: '\u5e8f\u8a00' },
    ])
  })
})
