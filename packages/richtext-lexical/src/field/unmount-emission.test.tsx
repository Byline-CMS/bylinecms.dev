import { act } from 'react'

import { FormProvider, useFormContext } from '@byline/admin/react'
import { defineAdminConfig, type Field } from '@byline/core'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { RichTextField } from '../richtext-field'
import { defaultClientEditorConfig } from './config/default-extensions'
import { installFrameControl } from './test-support/frame-control'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

defineAdminConfig({
  i18n: {
    admin: { defaultLocale: 'en', locales: ['en'] },
    content: { defaultLocale: 'en', locales: ['en'] },
  },
  collections: [
    {
      path: 'pages',
      labels: { singular: 'Page', plural: 'Pages' },
      fields: [{ name: 'title', label: 'Title', type: 'text' }],
    },
  ],
})

let frames: ReturnType<typeof installFrameControl>
let root: Root
let container: HTMLDivElement

beforeEach(() => {
  frames = installFrameControl()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  frames.restore()
})

// biome-ignore lint/suspicious/noExplicitAny: serialized fixture
const doc = (value: string): any => ({
  root: {
    children: [
      {
        children: [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: value,
            type: 'text',
            version: 1,
          },
        ],
        direction: null,
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

const field = { name: 'body', label: 'Body', type: 'richText', optional: true } as Field

type Ctx = ReturnType<typeof useFormContext>

/**
 * A form whose rich-text field can leave the screen while the form stays, as
 * it does when the editor switches to another tab of the layout.
 */
async function mount(
  path = 'body',
  initialData: Record<string, unknown> = { body: doc('Saved text') }
) {
  const harness = {} as { ctx: Ctx; editor: LexicalEditor }
  const Probe = () => {
    harness.ctx = useFormContext()
    return null
  }
  function Capture(): null {
    harness.editor = useLexicalComposerContext()[0]
    return null
  }
  const Body = () => {
    const { setFieldValue } = useFormContext()
    return (
      <RichTextField
        field={field as any}
        path={path}
        editorConfig={defaultClientEditorConfig}
        onChange={(value) => setFieldValue(path, value)}
        featureChildren={[<Capture key="capture" />]}
      />
    )
  }
  const render = (showBody: boolean) =>
    act(async () => {
      root.render(
        <FormProvider initialData={initialData}>
          <Probe />
          {showBody ? <Body /> : null}
        </FormProvider>
      )
      // Resolve the lazy boundary inside the same act, so the editor commits.
      await import('./editor-component')
    })
  await render(true)
  await act(async () => {
    await frames.settleBaseline()
  })
  return { harness, render }
}

const type = (editor: LexicalEditor, value: string) =>
  act(async () => {
    editor.update(
      () => {
        $getRoot().append($createParagraphNode().append($createTextNode(value)))
      },
      { discrete: true }
    )
  })

const stored = (ctx: Ctx) => JSON.stringify(ctx.getFieldValue('body'))

describe('a rich-text change still deferred when the editor unmounts', () => {
  it('reaches the form when the field leaves the screen before idle time', async () => {
    const { harness, render } = await mount()
    await type(harness.editor, 'typed before the tab switch')
    expect(stored(harness.ctx)).not.toContain('typed before the tab switch')
    expect(frames.pendingIdle()).toBeGreaterThan(0)

    // The tab switch: the field unmounts, the form and its values stay.
    await render(false)
    expect(stored(harness.ctx)).toContain('typed before the tab switch')
    // Nothing is left for a flush to find, and nothing is needed.
    await act(async () => {
      await harness.ctx.flushMountedFields()
    })

    // The idle callback queued before the switch must not write again.
    const afterSwitch = harness.ctx.getFieldValue('body')
    await act(async () => {
      frames.flushIdle()
    })
    expect(harness.ctx.getFieldValue('body')).toBe(afterSwitch)
  })

  it('is dropped when the address no longer holds the value the editor was showing', async () => {
    const { harness, render } = await mount()
    await type(harness.editor, 'typed into an item about to move')

    // The item at this address is replaced in the same update that unmounts
    // the editor, as a removal or a positional reorder does.
    const other = doc('Another item')
    await act(async () => {
      harness.ctx.setFieldValue('body', other)
      await render(false)
    })
    expect(harness.ctx.getFieldValue('body')).toBe(other)

    await act(async () => {
      frames.flushIdle()
    })
    expect(harness.ctx.getFieldValue('body')).toBe(other)
  })

  it('reaches the form for a positionally addressed field when nothing structural changed', async () => {
    const { harness, render } = await mount('items[0].body', { items: [{}, {}] })
    await type(harness.editor, 'typed in the first item')
    await render(false)
    expect(JSON.stringify(harness.ctx.getFieldValue('items[0].body'))).toContain(
      'typed in the first item'
    )
    expect(harness.ctx.getFieldValue('items[1].body')).toBeUndefined()
  })

  it('is dropped when an item without an id is removed and an empty one takes its address', async () => {
    // Two items with no `_id` and empty bodies: before and after the removal
    // the address `items[0].body` holds `undefined`, so the value cannot tell
    // the first item from the second.
    const second = { label: 'second' }
    const { harness, render } = await mount('items[0].body', {
      items: [{ label: 'first' }, second],
    })
    await type(harness.editor, 'typed in the removed item')

    await act(async () => {
      harness.ctx.setFieldStore('items', [second])
      await render(false)
    })
    expect(harness.ctx.getFieldValue('items')).toEqual([{ label: 'second' }])

    await act(async () => {
      frames.flushIdle()
    })
    expect(harness.ctx.getFieldValue('items')).toEqual([{ label: 'second' }])
  })
})
