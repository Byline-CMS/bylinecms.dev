/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act, type ReactNode } from 'react'

import { BylineFieldServicesProvider, FormRenderer } from '@byline/admin/react'
import { type AdminConfig, defineAdminConfig, type FormAssistantRegistration } from '@byline/core'
import { adminTranslations } from '@byline/i18n/admin'
import { I18nProvider } from '@byline/i18n/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SingletonViewMenu } from '../singletons/view-menu.js'
import { ViewMenu } from './view-menu.js'

vi.mock('@tanstack/react-router', () => ({ useRouter: () => ({}) }))
vi.mock('../chrome/loose-router.js', () => ({ useNavigate: () => () => {} }))
vi.mock('./preview-link.js', () => ({ PreviewLink: () => null }))
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const fields = [{ name: 'title', label: 'Title', type: 'text' as const, optional: true }]

const baseConfig = {
  i18n: {
    admin: { defaultLocale: 'en', locales: ['en'] },
    content: { defaultLocale: 'en', locales: ['en'] },
  },
  collections: [{ path: 'pages', labels: { singular: 'Page', plural: 'Pages' }, fields }],
  slugifier: (value: string) => value,
} as unknown as AdminConfig

/**
 * A stand-in assistant. Like a real one, its opener decides for itself
 * whether to render: the host places the slot, the assistant knows whether
 * the viewer may use it.
 */
let enabled = true
const registration: FormAssistantRegistration = {
  Provider: ({ children }: { children?: ReactNode }) => <>{children}</>,
  Panel: () => null,
  Opener: () =>
    enabled ? (
      <button type="button" data-assistant-opener>
        AI
      </button>
    ) : null,
  FieldAction: () => null,
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  enabled = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const locales = [{ code: 'en', label: 'English' }]

const collectionMenu = (activeView: 'edit' | 'history' | 'api') => (
  <ViewMenu
    collection="pages"
    documentId="doc-1"
    activeView={activeView}
    locale="en"
    contentLocales={locales}
    defaultContentLocale="en"
  />
)

const singletonMenu = (activeView: 'edit' | 'history') => (
  <SingletonViewMenu
    singleton="pages"
    activeView={activeView}
    locale="en"
    contentLocales={locales}
    defaultContentLocale="en"
  />
)

const Shell = ({ children }: { children: ReactNode }) => (
  <I18nProvider
    bundle={adminTranslations({ locales: ['en'] })}
    activeLocale="en"
    defaultLocale="en"
    localeDefinitions={[{ code: 'en', nativeName: 'English' }]}
  >
    <BylineFieldServicesProvider services={{} as never}>{children}</BylineFieldServicesProvider>
  </I18nProvider>
)

/** The menu as the edit view renders it: in the form's header slot. */
const inForm = (menu: ReactNode) => (
  <Shell>
    <FormRenderer
      mode="edit"
      fields={fields}
      collectionPath="pages"
      initialData={{ id: 'doc-1', fields: {} }}
      onCancel={() => {}}
      onSubmit={() => {}}
      headerSlot={menu}
    />
  </Shell>
)

const opener = () => container.querySelector<HTMLElement>('[data-assistant-opener]')
const navButtons = () => [...container.querySelectorAll<HTMLElement>('.byline-view-menu-nav > *')]

describe('assistant opener on the view menu', () => {
  it('the opener renders after the API button only on the edit view and only when enabled', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })

    act(() => root.render(inForm(collectionMenu('edit'))))
    const buttons = navButtons()
    const api = buttons.findIndex((el) => el.textContent === 'API')
    expect(api).toBeGreaterThan(-1)
    // Directly after the API button, and last on the row.
    expect(buttons[api + 1]).toBe(opener())
    expect(buttons.at(-1)).toBe(opener())

    // The assistant reports that the viewer may not use it.
    enabled = false
    act(() => root.render(inForm(<div key="again">{collectionMenu('edit')}</div>)))
    expect(opener()).toBeNull()
    enabled = true

    // The history and API views render the menu outside any form.
    for (const view of ['history', 'api'] as const) {
      act(() => root.render(<Shell>{collectionMenu(view)}</Shell>))
      expect(container.querySelector('.byline-view-menu')).not.toBeNull()
      expect(opener()).toBeNull()
    }
  })

  it('renders no opener without a registration', () => {
    defineAdminConfig(baseConfig)
    act(() => root.render(inForm(collectionMenu('edit'))))
    expect(container.querySelector('.byline-view-menu')).not.toBeNull()
    expect(opener()).toBeNull()
  })

  it('the singleton menu renders the opener last on the edit view only', () => {
    defineAdminConfig({ ...baseConfig, assistant: registration })
    act(() => root.render(inForm(singletonMenu('edit'))))
    expect(navButtons().at(-1)).toBe(opener())
    expect(opener()).not.toBeNull()

    act(() => root.render(<Shell>{singletonMenu('history')}</Shell>))
    expect(opener()).toBeNull()
  })
})
