/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act, Fragment, type ReactNode } from 'react'

import {
  type AdminConfig,
  defineAdminConfig,
  type FormAssistantPanelProps,
  type FormAssistantRegistration,
} from '@byline/core'
import { adminTranslations } from '@byline/i18n/admin'
import { I18nProvider } from '@byline/i18n/react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BylineFieldServicesProvider } from '../fields/field-services-context'
import { FormAssistantOpener, useFormAssistantUiState } from './form-assistant'
import { FormRenderer } from './form-renderer'
import { createEditorViewStateStore } from './view-state/editor-view-state'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const fields = [
  { name: 'title', label: 'Title', type: 'text' as const, optional: true },
  { name: 'summary', label: 'Summary', type: 'textArea' as const, optional: true },
  { name: 'locked', label: 'Locked', type: 'text' as const, optional: true, readOnly: true },
  { name: 'featured', label: 'Featured', type: 'checkbox' as const, optional: true },
]

const baseConfig: AdminConfig = {
  i18n: {
    admin: { defaultLocale: 'en', locales: ['en'] },
    content: { defaultLocale: 'en', locales: ['en'] },
  },
  collections: [
    { path: 'pages', labels: { singular: 'Page', plural: 'Pages' }, fields },
    { path: 'notes', labels: { singular: 'Note', plural: 'Notes' }, fields },
  ],
  slugifier: (value: string) => value.toLowerCase().trim().replace(/\s+/g, '-'),
} as AdminConfig

const Provider = (props: FormAssistantPanelProps & { children: ReactNode }) => (
  <div data-assistant-provider={props.collectionPath}>{props.children}</div>
)

const Panel = (props: FormAssistantPanelProps) => {
  const ui = useFormAssistantUiState()
  return (
    <aside
      data-assistant-panel={props.collectionPath}
      data-open={String(ui.open)}
      data-draft={ui.draft}
      data-document={props.documentId ?? ''}
      data-locale={props.locale}
      data-definition={props.definition.path}
    />
  )
}

const Opener = () => {
  const ui = useFormAssistantUiState()
  return (
    <button
      type="button"
      data-assistant-opener
      onClick={() => {
        ui.setOpen(!ui.open)
        ui.setDraft('shorten this')
      }}
    >
      Open
    </button>
  )
}

const FieldAction = ({ path }: { path: string }) => <span data-assistant-field={path} />

const registration: FormAssistantRegistration = { Provider, Panel, Opener, FieldAction }

let container: HTMLDivElement
let root: Root
let portalHost: HTMLDivElement

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  portalHost = document.createElement('div')
  document.body.appendChild(portalHost)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  portalHost.remove()
})

const Shell = ({ children }: { children: ReactNode }) => (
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
      {children}
    </BylineFieldServicesProvider>
  </I18nProvider>
)

const form = (collectionPath: string, extra: Record<string, unknown> = {}) => (
  <FormRenderer
    mode="edit"
    fields={fields}
    collectionPath={collectionPath}
    initialData={{ id: `${collectionPath}-1`, fields: {} }}
    onCancel={() => {}}
    onSubmit={() => {}}
    headerSlot={<FormAssistantOpener />}
    {...extra}
  />
)

const all = (selector: string, within: ParentNode = document) => [
  ...within.querySelectorAll<HTMLElement>(selector),
]

describe('form assistant seam', () => {
  it('renders nothing without a registration', () => {
    defineAdminConfig(baseConfig)
    act(() => root.render(<Shell>{form('pages')}</Shell>))

    expect(container.querySelector('form')).not.toBeNull()
    expect(all('[data-assistant-provider]')).toHaveLength(0)
    expect(all('[data-assistant-panel]')).toHaveLength(0)
    expect(all('[data-assistant-opener]')).toHaveLength(0)
    expect(all('[data-assistant-field]')).toHaveLength(0)
    expect(all('.byline-field-assistant-wrap')).toHaveLength(0)
  })

  it('renders one provider and one panel per form and a field action on eligible fields only', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })
    act(() => root.render(<Shell>{form('pages')}</Shell>))

    expect(all('[data-assistant-provider]')).toHaveLength(1)
    const panels = all('[data-assistant-panel]')
    expect(panels).toHaveLength(1)
    expect(panels[0]?.dataset.document).toBe('pages-1')
    expect(panels[0]?.dataset.locale).toBe('en')
    expect(panels[0]?.dataset.definition).toBe('pages')
    // The panel sits beside the form, not inside it.
    expect(container.querySelector('form')?.contains(panels[0] as Node)).toBe(false)
    expect(all('[data-assistant-opener]')).toHaveLength(1)

    // Text and text area get an action; a read-only field and a checkbox do not.
    expect(all('[data-assistant-field]').map((el) => el.dataset.assistantField)).toEqual([
      'title',
      'summary',
    ])
  })

  it('keeps two forms on one page apart', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })
    act(() =>
      root.render(
        <Shell>
          {form('pages')}
          {form('notes')}
        </Shell>
      )
    )

    expect(all('[data-assistant-provider]')).toHaveLength(2)
    const [pagesOpener] = all('[data-assistant-opener]')
    act(() => pagesOpener?.click())

    expect(
      document.querySelector<HTMLElement>('[data-assistant-panel="pages"]')?.dataset.open
    ).toBe('true')
    expect(
      document.querySelector<HTMLElement>('[data-assistant-panel="notes"]')?.dataset.open
    ).toBe('false')
  })

  it('a nested form that opts out renders no assistant and does not reach the outer one', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })
    const nested = createPortal(form('notes', { disableAssistant: true }), portalHost)
    act(() => root.render(<Shell>{form('pages', { headerSlot: nested })}</Shell>))

    // One provider and panel, for the outer form only.
    expect(all('[data-assistant-provider]').map((el) => el.dataset.assistantProvider)).toEqual([
      'pages',
    ])
    expect(all('[data-assistant-panel]')).toHaveLength(1)
    // The nested form is a React descendant of the outer provider, yet its
    // fields get no action and its opener renders nothing.
    expect(portalHost.querySelector('form')).not.toBeNull()
    expect(all('[data-assistant-field]', portalHost)).toHaveLength(0)
    expect(all('[data-assistant-opener]', portalHost)).toHaveLength(0)
    expect(all('[data-assistant-field]', container).length).toBeGreaterThan(0)
  })

  it('assistant open state and draft survive a save remount and are dropped on a new visit', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })
    const visit = createEditorViewStateStore()
    act(() =>
      root.render(
        <Shell>
          <Fragment key="v1">{form('pages', { viewState: visit })}</Fragment>
        </Shell>
      )
    )
    act(() => all('[data-assistant-opener]')[0]?.click())

    // A save remounts the form content under the same visit store.
    act(() =>
      root.render(
        <Shell>
          <Fragment key="v2">{form('pages', { viewState: visit })}</Fragment>
        </Shell>
      )
    )
    let panel = all('[data-assistant-panel]')[0]
    expect(panel?.dataset.open).toBe('true')
    expect(panel?.dataset.draft).toBe('shorten this')

    // A new visit starts with a new store.
    act(() =>
      root.render(
        <Shell>
          <Fragment key="v3">{form('pages', { viewState: createEditorViewStateStore() })}</Fragment>
        </Shell>
      )
    )
    panel = all('[data-assistant-panel]')[0]
    expect(panel?.dataset.open).toBe('false')
    expect(panel?.dataset.draft).toBe('')
  })
})
