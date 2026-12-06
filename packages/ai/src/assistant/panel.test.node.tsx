// @vitest-environment jsdom
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act, type ReactNode } from 'react'

import {
  BylineFieldServicesProvider,
  FormAssistantOpener,
  FormRenderer,
  useFormContext,
} from '@byline/admin/react'
import { type AdminConfig, defineAdminConfig } from '@byline/core'
import { mergeTranslations } from '@byline/i18n'
import { adminTranslations } from '@byline/i18n/admin'
import { I18nProvider } from '@byline/i18n/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  type AiAssistDiscovery,
  type AiAssistEvent,
  type AiAssistRequest,
  type AiAssistTransport,
  aiAssistPresetInstruction,
} from '../assist/types'
import { aiTranslations } from '../i18n/index'
import { createAiAssistant } from './assistant'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

type Ctx = ReturnType<typeof useFormContext>

const fields = [
  { name: 'title', label: 'Title', type: 'text' as const, optional: true },
  {
    name: 'summary',
    label: 'Summary',
    type: 'textArea' as const,
    optional: true,
    localized: true,
  },
  { name: 'notes', label: 'Notes', type: 'text' as const, optional: true },
]

const ENABLED: AiAssistDiscovery = {
  enabled: true,
  models: [{ provider: 'anthropic', model: 'model-a', label: 'Model A' }],
  defaultModel: { provider: 'anthropic', model: 'model-a' },
}

interface FakeRun {
  request: AiAssistRequest
  signal: AbortSignal
  push: (event: AiAssistEvent) => void
  end: () => void
}

/** A transport the test feeds one event at a time. */
function fakeTransport(discovery: () => AiAssistDiscovery) {
  const runs: FakeRun[] = []
  const transport: AiAssistTransport = {
    discover: async () => discovery(),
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

// One registration for the whole file, as a host makes one at module scope.
let discovery: AiAssistDiscovery = ENABLED
const fake = fakeTransport(() => discovery)
const assistant = createAiAssistant({ transport: fake.transport })

const config = {
  i18n: {
    admin: { defaultLocale: 'en', locales: ['en'] },
    content: { defaultLocale: 'en', locales: ['en', 'fr'] },
  },
  collections: [
    { path: 'pages', labels: { singular: 'Page', plural: 'Pages' }, fields },
    { path: 'notes', labels: { singular: 'Note', plural: 'Notes' }, fields },
  ],
  slugifier: (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-'),
  assistant,
} as unknown as AdminConfig

const bundle = mergeTranslations(
  adminTranslations({ locales: ['en'] }),
  aiTranslations({ locales: ['en'] })
)

const contexts: Record<string, Ctx> = {}
const Probe = ({ name }: { name: string }) => {
  contexts[name] = useFormContext()
  return null
}

const Shell = ({ children }: { children: ReactNode }) => (
  <I18nProvider
    bundle={bundle}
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
      {children}
    </BylineFieldServicesProvider>
  </I18nProvider>
)

const FILLED = { title: 'Old title', summary: 'Old summary', notes: 'Old notes' }

const form = (collectionPath: string, values: Record<string, unknown> = FILLED, locale = 'en') => (
  <FormRenderer
    mode="edit"
    fields={fields}
    collectionPath={collectionPath}
    initialData={{ id: `${collectionPath}-1`, fields: values }}
    initialLocale={locale}
    onCancel={() => {}}
    onSubmit={() => {}}
    headerSlot={
      <>
        <FormAssistantOpener />
        <Probe name={collectionPath} />
      </>
    }
  />
)

let container: HTMLDivElement
let root: Root

/** Let pending promise continuations and stream reads run. */
const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

const mount = async (node: ReactNode) => {
  act(() => root.render(<Shell>{node}</Shell>))
  await settle()
}

beforeEach(() => {
  discovery = ENABLED
  fake.runs.length = 0
  localStorage.clear()
  defineAdminConfig(config)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const all = <T extends HTMLElement = HTMLElement>(
  selector: string,
  within: ParentNode = document
) => [...within.querySelectorAll<T>(selector)]
const one = <T extends HTMLElement = HTMLElement>(
  selector: string,
  within: ParentNode = document
) => {
  const found = within.querySelector<T>(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}
const click = async (element: HTMLElement) => {
  act(() => element.click())
  await settle()
}

const panel = (collectionPath = 'pages') =>
  document.querySelector<HTMLElement>(`[data-ai-assistant-panel="${collectionPath}"]`)
const openPanel = (collectionPath = 'pages') => {
  const found = panel(collectionPath)
  if (!found) throw new Error(`the ${collectionPath} panel is not open`)
  return found
}
const opener = () => one('.byline-ai-assistant__opener')
const fieldAction = (path: string, within: ParentNode = document) =>
  one(`[data-ai-assistant-field="${path}"]`, within)
const instruction = (within: ParentNode = openPanel()) =>
  one<HTMLTextAreaElement>('textarea', within)
const button = (selector: string, within: ParentNode = openPanel()) =>
  one<HTMLButtonElement>(selector, within)
const ticked = (within: ParentNode = openPanel()) =>
  all<HTMLLabelElement>('[data-ai-assistant-target]', within)
    .filter((label) => (document.getElementById(label.htmlFor) as HTMLInputElement).checked)
    .map((label) => label.dataset.aiAssistantTarget)

/** Types into a controlled text area the way a browser does. */
const typeInto = async (element: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  act(() => {
    setter?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

/** An edit as the editor makes it: it takes the path's next generation. */
const edit = async (collectionPath: string, path: string, value: unknown) => {
  const ctx = contexts[collectionPath] as Ctx
  act(() => {
    ctx.claimPathGeneration(path)
    ctx.setFieldValue(path, value)
  })
  await settle()
}

const lastRun = () => fake.runs.at(-1) as FakeRun
const push = async (...events: AiAssistEvent[]) => {
  for (const event of events) lastRun().push(event)
  await settle()
}
const finish = async () => {
  lastRun().push({ type: 'done', usage: { inputTokens: 1, outputTokens: 1 } })
  lastRun().end()
  await settle()
}

/** Opens the panel, selects the whole document, runs and writes each given field. */
const runAndWrite = async (results: Record<string, string>) => {
  await click(opener())
  await click(button('[data-ai-assistant-scope="document"]'))
  await typeInto(instruction(), 'Write something better')
  await click(button('[data-ai-assistant-run]'))
  await push(
    ...Object.entries(results).map(
      ([path, value]): AiAssistEvent => ({ type: 'result', path, value })
    )
  )
  await finish()
}

const changeRow = (path: string) => one(`[data-ai-assistant-change="${path}"]`, openPanel())

describe('assistant panel', () => {
  it('does not render when discovery is disabled', async () => {
    discovery = { enabled: false, models: [], defaultModel: null }
    await mount(form('pages'))

    expect(container.querySelector('form')).not.toBeNull()
    expect(all('.byline-ai-assistant__opener')).toHaveLength(0)
    expect(all('[data-ai-assistant-field]')).toHaveLength(0)
    expect(all('[data-ai-assistant-panel]')).toHaveLength(0)
  })

  it('is closed until opened, and the opener opens and closes it', async () => {
    await mount(form('pages'))

    expect(panel()).toBeNull()
    expect(opener().getAttribute('aria-expanded')).toBe('false')

    await click(opener())
    const open = openPanel()
    expect(opener().getAttribute('aria-expanded')).toBe('true')
    expect(opener().getAttribute('aria-controls')).toBe(open.id)
    // A labelled region, outside the form element.
    expect(open.tagName).toBe('ASIDE')
    const title = document.getElementById(open.getAttribute('aria-labelledby') ?? '')
    expect(title?.textContent).toBe('AI Assistant')
    expect(container.querySelector('form')?.contains(open)).toBe(false)
    expect(document.activeElement).toBe(instruction())

    await click(button('[data-ai-assistant-close]'))
    expect(panel()).toBeNull()
  })

  it("two forms keep separate sessions and a field button opens only its own form's panel", async () => {
    await mount(
      <>
        <div data-form="pages">{form('pages')}</div>
        <div data-form="notes">{form('notes')}</div>
      </>
    )

    await click(fieldAction('title', one('[data-form="notes"]')))
    expect(panel('notes')).not.toBeNull()
    expect(panel('pages')).toBeNull()

    // A run in one form is that form's alone.
    await typeInto(instruction(openPanel('notes')), 'Write something')
    await click(button('[data-ai-assistant-run]', openPanel('notes')))
    expect(fake.runs).toHaveLength(1)
    expect(lastRun().request.collectionPath).toBe('notes')
    expect(lastRun().request.documentId).toBe('notes-1')
    await push({ type: 'result', path: 'title', value: 'New title' })
    await finish()

    expect(contexts.notes?.getFieldValue('title')).toBe('New title')
    expect(contexts.pages?.getFieldValue('title')).toBe('Old title')

    await click(one('.byline-ai-assistant__opener', one('[data-form="pages"]')))
    expect(all('[data-ai-assistant-change]', openPanel('pages'))).toHaveLength(0)
    expect(all('[data-ai-assistant-row]', openPanel('pages'))).toHaveLength(0)
    expect(all('[data-ai-assistant-change]', openPanel('notes'))).toHaveLength(1)
  })

  it('choosing a preset fills the instruction once and an edited instruction is what is sent', async () => {
    await mount(form('pages'))
    await click(fieldAction('summary'))

    await click(button('[data-ai-assistant-preset="summary"]'))
    expect(instruction().value).toBe(aiAssistPresetInstruction('summary', {}))

    // The editor's own words replace it and are not filled in again.
    await typeInto(instruction(), 'Two short sentences, plain words.')
    await click(button('[data-ai-assistant-scope="field"]'))
    expect(instruction().value).toBe('Two short sentences, plain words.')

    await click(button('[data-ai-assistant-run]'))
    expect(lastRun().request.instruction).toBe('Two short sentences, plain words.')
    expect(lastRun().request.preset).toBe('summary')
    expect(lastRun().request.targets).toEqual(['summary'])
    expect(lastRun().request.mode).toBe('create')
    await finish()
  })

  it('revert all leaves an edited row with its confirm showing', async () => {
    await mount(form('pages'))
    await runAndWrite({ title: 'New title', summary: 'New summary' })
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(2)

    await edit('pages', 'title', 'New title, then mine')
    await click(button('[data-ai-assistant-revert-all]'))

    // The untouched field went back; the edited one asks first.
    expect(contexts.pages?.getFieldValue('summary')).toBe('Old summary')
    expect(contexts.pages?.getFieldValue('title')).toBe('New title, then mine')
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(1)
    expect(all('[data-ai-assistant-confirm]', changeRow('title'))).toHaveLength(1)
  })

  it('field action opens the panel scoped to that field', async () => {
    await mount(form('pages'))
    expect(panel()).toBeNull()

    await click(fieldAction('summary'))
    expect(ticked()).toEqual(['summary'])
    expect(button('[data-ai-assistant-scope="field"]').getAttribute('aria-pressed')).toBe('true')
    expect(openPanel().textContent).toContain('1 field selected')

    // Another field's button moves the selection to that field.
    await click(fieldAction('title'))
    expect(ticked()).toEqual(['title'])
  })

  it('write summary is disabled with several fields selected', async () => {
    await mount(form('pages'))
    await click(fieldAction('summary'))
    expect(button('[data-ai-assistant-preset="summary"]').disabled).toBe(false)

    await click(button('[data-ai-assistant-scope="document"]'))
    expect(ticked()).toEqual(['title', 'summary', 'notes'])
    const summary = button('[data-ai-assistant-preset="summary"]')
    expect(summary.disabled).toBe(true)
    const hint = document.getElementById(summary.getAttribute('aria-describedby') ?? '')
    expect(hint?.textContent).toContain('one plain-text field')
  })

  it('translate shows the Copy to Locale message when nothing has content', async () => {
    await mount(form('pages', { title: 'Old title', summary: '', notes: '' }, 'fr'))
    await click(opener())
    await click(button('[data-ai-assistant-preset="translate"]'))

    expect(ticked()).toEqual([])
    expect(one('[data-ai-assistant-translate-empty]', openPanel()).textContent).toContain(
      'Copy to Locale'
    )
    expect(button('[data-ai-assistant-run]').disabled).toBe(true)
  })

  it("translate selects localized fields with content, Modify and the locale's instruction", async () => {
    await mount(form('pages', FILLED, 'fr'))
    await click(opener())
    await click(button('[data-ai-assistant-preset="translate"]'))

    expect(ticked()).toEqual(['summary'])
    expect(all('[data-ai-assistant-translate-empty]', openPanel())).toHaveLength(0)
    expect(one<HTMLInputElement>('input[type="radio"][value="modify"]', openPanel()).checked).toBe(
      true
    )
    expect(instruction().value).toBe(
      aiAssistPresetInstruction('translate', { localeLabel: 'French' })
    )

    await click(button('[data-ai-assistant-run]'))
    expect(lastRun().request).toMatchObject({
      mode: 'modify',
      preset: 'translate',
      locale: 'fr',
      targets: ['summary'],
    })
    await finish()
  })

  it('run sends the selected targets and mode', async () => {
    await mount(form('pages'))
    await click(opener())
    // Nothing is selected to begin with, and there is nothing to run.
    expect(ticked()).toEqual([])
    expect(button('[data-ai-assistant-run]').disabled).toBe(true)

    await click(button('[data-ai-assistant-scope="document"]'))
    await click(one('label[data-ai-assistant-target="summary"]', openPanel()))
    await click(one('input[type="radio"][value="modify"]', openPanel()))
    await typeInto(instruction(), 'Make it shorter')

    // Ctrl+Enter in the instruction box runs it.
    act(() => {
      instruction().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })
      )
    })
    await settle()

    expect(fake.runs).toHaveLength(1)
    expect(lastRun().request).toMatchObject({
      collectionPath: 'pages',
      documentId: 'pages-1',
      locale: 'en',
      mode: 'modify',
      instruction: 'Make it shorter',
      targets: ['title', 'notes'],
      model: { provider: 'anthropic', model: 'model-a' },
    })
    expect(lastRun().request.preset).toBeUndefined()

    await push({ type: 'result', path: 'title', value: 'Short' })
    await finish()
    const rows = all('[data-ai-assistant-row]', openPanel())
    expect(rows.map((row) => [row.dataset.aiAssistantRow, row.dataset.status])).toEqual([
      ['title', 'done'],
      ['notes', 'failed'],
    ])
    expect(openPanel().textContent).toContain('2 of 2 fields finished')
    expect(openPanel().textContent).toContain('finished without a result')
  })

  it('stop is enabled only while running', async () => {
    await mount(form('pages'))
    await click(fieldAction('title'))
    await typeInto(instruction(), 'Write something')
    expect(button('[data-ai-assistant-stop]').disabled).toBe(true)

    await click(button('[data-ai-assistant-run]'))
    expect(button('[data-ai-assistant-stop]').disabled).toBe(false)
    expect(button('[data-ai-assistant-run]').disabled).toBe(true)

    await click(button('[data-ai-assistant-stop]'))
    expect(lastRun().signal.aborted).toBe(true)
    expect(button('[data-ai-assistant-stop]').disabled).toBe(true)
    expect(button('[data-ai-assistant-run]').disabled).toBe(false)
    expect(one('[data-ai-assistant-row="title"]', openPanel()).dataset.status).toBe('failed')
  })

  it('shows a confirm when revert needs confirmation', async () => {
    await mount(form('pages'))
    await runAndWrite({ title: 'New title' })
    await edit('pages', 'title', 'New title, then mine')

    await click(button('button', changeRow('title')))
    expect(contexts.pages?.getFieldValue('title')).toBe('New title, then mine')
    const confirm = one('[data-ai-assistant-confirm]', changeRow('title'))
    const [discard, keep] = all<HTMLButtonElement>('button', confirm)
    expect(discard?.textContent).toBe('Discard edits and revert')

    // Keeping the edits puts the Revert button back and changes nothing.
    await click(keep as HTMLButtonElement)
    expect(all('[data-ai-assistant-confirm]', openPanel())).toHaveLength(0)
    expect(contexts.pages?.getFieldValue('title')).toBe('New title, then mine')

    await click(button('button', changeRow('title')))
    await click(button('button', one('[data-ai-assistant-confirm]', changeRow('title'))))
    expect(contexts.pages?.getFieldValue('title')).toBe('Old title')
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(0)
  })

  it('keeps the instruction when the panel is closed and opened again', async () => {
    await mount(form('pages'))
    await click(opener())
    await typeInto(instruction(), 'Keep this')

    await click(button('[data-ai-assistant-close]'))
    await click(opener())
    expect(instruction().value).toBe('Keep this')
  })

  it('clears the change list after a successful save and keeps it after a refused one', async () => {
    await mount(form('pages'))
    await runAndWrite({ title: 'New title' })
    const ctx = contexts.pages as Ctx
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(1)

    // A save the host refuses: the saving flag goes up and down, nothing more.
    act(() => ctx.setSavingInProgress(true))
    act(() => ctx.setSavingInProgress(false))
    await settle()
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(1)
    expect(all('[data-ai-assistant-row]', openPanel())).toHaveLength(3)

    // A save that succeeds is reported by the form's submission flow.
    act(() => ctx.setSavingInProgress(true))
    act(() => {
      ctx.resetHasChanges()
      ctx.notifySaveSucceeded()
      ctx.setSavingInProgress(false)
    })
    await settle()
    expect(all('[data-ai-assistant-change]', openPanel())).toHaveLength(0)
    expect(all('[data-ai-assistant-row]', openPanel())).toHaveLength(0)
    expect(ctx.getFieldValue('title')).toBe('New title')
  })

  it("a refused save on a form with nothing unsaved keeps the last run's rows", async () => {
    await mount(form('pages'))
    // A run that wrote nothing: the form stays clean and the rows say why.
    await runAndWrite({})
    const ctx = contexts.pages as Ctx
    expect(ctx.hasChanges()).toBe(false)
    expect(all('[data-ai-assistant-row]', openPanel())).toHaveLength(3)

    act(() => ctx.setSavingInProgress(true))
    act(() => ctx.setSavingInProgress(false))
    await settle()
    expect(all('[data-ai-assistant-row]', openPanel())).toHaveLength(3)
  })

  describe('typing a field still holds', () => {
    /** A mounted field holding typing it has not written to the form yet. */
    const holdTyping = (path: string, value: string, gate?: Promise<void>) => {
      const ctx = contexts.pages as Ctx
      let held = true
      ctx.registerFieldControl(path, {
        flush: async () => {
          if (!held) return
          if (gate) await gate
          held = false
          ctx.claimPathGeneration(path)
          ctx.setFieldValue(path, value)
        },
      })
    }

    it('translate counts a localized field typed into a moment ago', async () => {
      await mount(form('pages', { title: 'Old title', summary: '', notes: '' }, 'fr'))
      await click(opener())
      holdTyping('summary', 'Bonjour')

      await click(button('[data-ai-assistant-preset="translate"]'))
      expect(ticked()).toEqual(['summary'])
      expect(all('[data-ai-assistant-translate-empty]', openPanel())).toHaveLength(0)
    })

    it('empty fields leaves out a field typed into a moment ago', async () => {
      await mount(form('pages', { title: 'Old title', summary: '', notes: '' }))
      await click(opener())
      holdTyping('notes', 'Typed just now')

      await click(button('[data-ai-assistant-scope="empty"]'))
      expect(ticked()).toEqual(['summary'])
      expect(contexts.pages?.getFieldValue('notes')).toBe('Typed just now')
    })

    const heldGate = () => {
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      return { gate, release: () => release() }
    }

    it('nothing runs from the old selection while a narrower one is settling', async () => {
      await mount(form('pages', { title: 'Old title', summary: '', notes: '' }))
      await click(opener())
      await click(button('[data-ai-assistant-scope="document"]'))
      await typeInto(instruction(), 'Write something')
      expect(button('[data-ai-assistant-run]').disabled).toBe(false)
      const held = heldGate()
      holdTyping('notes', 'Typed just now', held.gate)

      // Empty fields is waiting; the whole document is still ticked on screen.
      await click(button('[data-ai-assistant-scope="empty"]'))
      expect(ticked()).toEqual(['title', 'summary', 'notes'])
      expect(button('[data-ai-assistant-run]').disabled).toBe(true)
      act(() => {
        instruction().dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })
        )
      })
      await settle()
      expect(fake.runs).toHaveLength(0)

      held.release()
      await settle()
      expect(ticked()).toEqual(['summary'])
      await click(button('[data-ai-assistant-run]'))
      expect(lastRun().request.targets).toEqual(['summary'])
      await finish()
    })

    it('translate keeps an instruction typed while its selection was settling', async () => {
      await mount(form('pages', FILLED, 'fr'))
      await click(opener())
      const held = heldGate()
      holdTyping('notes', 'Typed just now', held.gate)

      await click(button('[data-ai-assistant-preset="translate"]'))
      expect(instruction().value).toBe(
        aiAssistPresetInstruction('translate', { localeLabel: 'French' })
      )
      await typeInto(instruction(), 'Into French, formal register.')

      held.release()
      await settle()
      expect(ticked()).toEqual(['summary'])
      expect(instruction().value).toBe('Into French, formal register.')
    })

    it('a selection still settling when the panel closes is dropped', async () => {
      await mount(form('pages', { title: 'Old title', summary: '', notes: '' }))
      await click(fieldAction('title'))
      const held = heldGate()
      holdTyping('notes', 'Typed just now', held.gate)

      await click(button('[data-ai-assistant-scope="empty"]'))
      await click(button('[data-ai-assistant-close]'))
      held.release()
      await settle()

      await click(opener())
      expect(ticked()).toEqual(['title'])
      expect(button('[data-ai-assistant-scope="empty"]').getAttribute('aria-pressed')).toBe('false')
      await typeInto(instruction(), 'Write something')
      expect(button('[data-ai-assistant-run]').disabled).toBe(false)
    })

    it('a selection that was waiting does not replace a newer choice', async () => {
      await mount(form('pages', { title: 'Old title', summary: '', notes: '' }))
      await click(opener())
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      holdTyping('notes', 'Typed just now', gate)

      // Empty fields waits for the held typing. The editor ticks a box meanwhile.
      await click(button('[data-ai-assistant-scope="empty"]'))
      expect(ticked()).toEqual([])
      await click(one('label[data-ai-assistant-target="title"]', openPanel()))
      expect(ticked()).toEqual(['title'])

      release()
      await settle()
      expect(ticked()).toEqual(['title'])
      expect(button('[data-ai-assistant-scope="empty"]').getAttribute('aria-pressed')).toBe('false')
    })
  })
})
