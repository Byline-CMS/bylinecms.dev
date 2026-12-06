import { act } from 'react'

import { defineAdminConfig } from '@byline/core'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  type LexicalEditor,
  type SerializedEditorState,
} from 'lexical'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MARKDOWN_SOURCE_VIEW_REASON, type RichTextFieldControl } from '../types'
import { defaultClientEditorConfig } from './config/default-extensions'
import { useMarkdownMode } from './context/markdown-mode-context'
import { EditorComponent } from './editor-component'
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

async function mount(onChange: (next: SerializedEditorState) => void) {
  const control: { current: RichTextFieldControl } = { current: {} }
  let editor: LexicalEditor | undefined
  let markdownModeRef: { current: boolean } | undefined
  function Capture(): null {
    const [instance] = useLexicalComposerContext()
    editor = instance
    markdownModeRef = useMarkdownMode().markdownModeRef
    return null
  }
  await act(async () => {
    root.render(
      <EditorComponent
        id="field"
        name="field"
        editorConfig={defaultClientEditorConfig}
        value={doc('Saved text')}
        onChange={onChange}
        fieldControl={control}
        featureChildren={[<Capture key="capture" />]}
      />
    )
  })
  await act(async () => {
    await frames.settleBaseline()
  })
  return {
    control,
    editor: () => editor as LexicalEditor,
    markdownModeRef: () => markdownModeRef as { current: boolean },
  }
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

describe('rich-text field control', () => {
  it('flush emits a deferred change immediately', async () => {
    const onChange = vi.fn()
    const harness = await mount(onChange)
    await type(harness.editor(), 'just typed')

    // The change is waiting for idle time; the form has not seen it.
    expect(onChange).not.toHaveBeenCalled()
    expect(frames.pendingIdle()).toBeGreaterThan(0)

    await act(async () => {
      await harness.control.current.flush?.()
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(onChange.mock.calls[0]?.[0])).toContain('just typed')

    // The idle callback that was already queued must not emit a second time.
    await act(async () => {
      frames.flushIdle()
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('flush does nothing when no change is pending', async () => {
    const onChange = vi.fn()
    const harness = await mount(onChange)
    await act(async () => {
      await harness.control.current.flush?.()
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('reports not writable in Markdown source view', async () => {
    const harness = await mount(vi.fn())
    expect(harness.control.current.writable?.()).toEqual({ ok: true })
    harness.markdownModeRef().current = true
    expect(harness.control.current.writable?.()).toEqual({
      ok: false,
      reason: MARKDOWN_SOURCE_VIEW_REASON,
    })
    harness.markdownModeRef().current = false
    expect(harness.control.current.writable?.()).toEqual({ ok: true })
  })

  it('clears its controls on unmount', async () => {
    const harness = await mount(vi.fn())
    expect(harness.control.current.flush).toBeTypeOf('function')
    await act(async () => {
      root.render(null)
    })
    expect(harness.control.current.flush).toBeUndefined()
    expect(harness.control.current.writable).toBeUndefined()
  })
})
