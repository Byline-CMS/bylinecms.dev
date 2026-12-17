/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import {
  BylineFieldServicesProvider,
  createEditorViewStateStore,
  type EditorViewStateStore,
} from '@byline/admin/react'
import {
  defineAdminConfig,
  defineSingleton,
  ERR_DOCUMENT_HOOK_COMMITTED,
  ERR_DOCUMENT_STALE,
  type SingletonDefinition,
} from '@byline/core'
import { adminTranslations } from '@byline/i18n/admin'
import { I18nProvider } from '@byline/i18n/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CollectionDocumentCommittedHookFailureResponse } from '../../server-fns/collections/save-outcome.js'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  invalidate: vi.fn(async () => {}),
  toast: vi.fn(),
  guardStates: [] as boolean[],
  update: vi.fn(),
  changeStatus: vi.fn(),
  unpublish: vi.fn(),
  schedule: vi.fn(),
  confirmSchedule: vi.fn(),
  cancelSchedule: vi.fn(),
  copyToLocale: vi.fn(),
  viewStatesSeen: [] as Array<EditorViewStateStore | null | undefined>,
}))

// Records the view state each FormRenderer receives; behaviour is unchanged.
vi.mock('@byline/admin/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@byline/admin/react')>()
  return {
    ...actual,
    FormRenderer: (props: React.ComponentProps<typeof actual.FormRenderer>) => {
      mocks.viewStatesSeen.push(props.viewState)
      return <actual.FormRenderer {...props} />
    },
  }
})

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../chrome/loose-router.js', () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock('../collections/tanstack-navigation-guard.js', () => ({
  useTanStackNavigationGuard: (shouldBlock: boolean) => {
    mocks.guardStates.push(shouldBlock)
    return { isBlocked: false, stay: () => {}, proceed: () => {} }
  },
}))

vi.mock('../../server-fns/singletons/index.js', () => ({
  updateSingleton: mocks.update,
  changeSingletonStatus: mocks.changeStatus,
  unpublishSingleton: mocks.unpublish,
  scheduleSingletonPublish: mocks.schedule,
  confirmSingletonScheduledPublish: mocks.confirmSchedule,
  cancelSingletonScheduledPublish: mocks.cancelSchedule,
  copySingletonToLocale: mocks.copyToLocale,
}))

vi.mock('../../server-fns/collections/index.js', async () => {
  // The real guard, so the tests exercise the wire shape the host returns.
  const actualSaveOutcome = await vi.importActual<
    typeof import('../../server-fns/collections/save-outcome.js')
  >('../../server-fns/collections/save-outcome.js')
  return { hasCommittedDocumentHookFailure: actualSaveOutcome.hasCommittedDocumentHookFailure }
})

vi.mock('../../server-fns/preview/index.js', () => ({
  enablePreviewModeFn: vi.fn(async () => {}),
}))

vi.mock('@byline/ui/react', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  const Pass = ({ children }: any) => <div>{children}</div>
  const Modal: any = ({ children, isOpen }: any) => (isOpen ? <div>{children}</div> : null)
  Modal.Container = Pass
  Modal.Header = Pass
  Modal.Content = Pass
  Modal.Actions = Pass
  return {
    ...actual,
    useToastManager: () => ({ add: mocks.toast }),
    Dropdown: {
      Root: Pass,
      Trigger: ({ children }: any) => <div data-testid="actions-trigger">{children}</div>,
      Portal: Pass,
      Content: Pass,
      Item: ({ children, onClick }: any) => (
        <div onClick={onClick} onKeyDown={() => {}} role="menuitem" tabIndex={0}>
          {children}
        </div>
      ),
      Separator: () => <hr />,
    },
    Modal,
    Input: ({ name, value, onChange }: any) => (
      <input name={name} value={value ?? ''} onChange={onChange} />
    ),
    Label: ({ label, htmlFor, className }: any) => (
      <label htmlFor={htmlFor} className={className}>
        {label}
      </label>
    ),
    Select: ({ id, name, value, items, onValueChange, className }: any) => (
      <select
        id={id}
        name={name}
        value={value}
        className={className}
        onChange={(event) => onValueChange(event.target.value)}
      >
        {items.map((item: { value: string; label: string }) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    ),
  }
})

import { SingletonView } from './view.js'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const singleton = defineSingleton({
  path: 'site-settings',
  label: 'Site settings',
  fields: [
    { name: 'title', label: 'Title', type: 'text', defaultValue: 'Default title' },
    {
      name: 'attachment',
      label: 'Attachment',
      type: 'file',
      optional: true,
      upload: { requireSavedDocument: true },
    },
  ],
}) satisfies SingletonDefinition

const adminConfig = {
  singleton: true as const,
  path: singleton.path,
  preview: { url: () => '/preview-settings' },
}

const locales = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
]

const loadedDocument = {
  id: 'doc-settings',
  versionId: 'version-1',
  revision: 7,
  path: '__singleton__/site-settings',
  status: 'draft',
  fields: { title: 'Loaded title', attachment: null },
  _publishedVersion: {
    id: 'doc-settings',
    versionId: 'published-1',
    status: 'published',
    createdAt: '2026-08-25T00:00:00.000Z',
    updatedAt: '2026-08-25T00:00:00.000Z',
  },
  _scheduledPublicationEnabled: true,
  _canSchedulePublication: true,
  _scheduledPublish: null,
}

const fieldServices = {
  getCollectionDocuments: async () => ({ docs: [], total: 0 }),
  uploadField: async () => ({}),
} as any

let container: HTMLDivElement
let root: Root
let viewStateUnderTest: EditorViewStateStore | undefined

function view(
  currentDocument: typeof loadedDocument | null,
  locale = 'en',
  config: typeof adminConfig | { singleton: true; path: string } = adminConfig
) {
  return (
    <I18nProvider
      bundle={adminTranslations({ locales: ['en'] })}
      activeLocale="en"
      defaultLocale="en"
      localeDefinitions={[{ code: 'en', nativeName: 'English' }]}
    >
      <BylineFieldServicesProvider services={fieldServices}>
        <SingletonView
          singletonDefinition={singleton}
          adminConfig={config}
          document={currentDocument}
          initialData={currentDocument == null ? { title: 'Default title' } : undefined}
          locale={locale}
          contentLocales={locales}
          defaultContentLocale="en"
          viewState={viewStateUnderTest}
        />
      </BylineFieldServicesProvider>
    </I18nProvider>
  )
}

function render(
  currentDocument: typeof loadedDocument | null,
  locale = 'en',
  config: typeof adminConfig | { singleton: true; path: string } = adminConfig
) {
  act(() => root.render(view(currentDocument, locale, config)))
}

function typeIntoTitle(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[name="title"]')
  if (input == null) throw new Error('title input not found')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function submit() {
  const form = container.querySelector('form')
  if (form == null) throw new Error('form not found')
  await act(async () => {
    form.requestSubmit()
  })
}

function latestToastDescription(): string {
  const call = mocks.toast.mock.calls.at(-1)?.[0] as { description?: string } | undefined
  return call?.description ?? ''
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.guardStates.length = 0
  mocks.viewStatesSeen.length = 0
  viewStateUnderTest = undefined
  mocks.update.mockResolvedValue({
    documentId: 'doc-settings',
    revision: 8,
    versionId: 'version-next',
  })
  mocks.changeStatus.mockResolvedValue({
    documentId: 'doc-settings',
    revision: 8,
    newStatus: 'published',
  })
  mocks.unpublish.mockResolvedValue({ documentId: 'doc-settings', revision: 8, archivedCount: 1 })
  mocks.schedule.mockResolvedValue({ documentId: 'doc-settings', revision: 8, state: 'armed' })
  mocks.confirmSchedule.mockResolvedValue({
    documentId: 'doc-settings',
    revision: 8,
    state: 'armed',
  })
  mocks.cancelSchedule.mockResolvedValue({ schedule: null, revision: 8 })
  mocks.copyToLocale.mockResolvedValue({
    documentId: 'doc-settings',
    revision: 8,
    versionId: 'version-next',
  })

  defineAdminConfig({
    routes: { admin: '/internal/cms' },
    collections: [singleton],
    admin: [adminConfig],
    slugifier: (value) => value.toLowerCase(),
    i18n: {
      admin: { defaultLocale: 'en', locales: ['en'] },
      content: {
        defaultLocale: 'en',
        locales: ['en', 'fr'],
        localeDefinitions: locales.map(({ code, label }) => ({ code, nativeName: label })),
      },
    },
  })

  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SingletonView', () => {
  it('renders an unmaterialised slot with stable identity and no document-only affordances', () => {
    render(null)

    expect(container.querySelector('h1')?.textContent).toBe('Site settings')
    expect(container.textContent).not.toContain('Create Site settings')
    expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
      'Default title'
    )
    expect(container.querySelector('.byline-form-path')).toBeNull()
    expect(container.querySelector('[data-testid="actions-trigger"]')).toBeNull()
    expect(container.querySelector('.byline-view-menu')).toBeNull()
    expect(container.querySelector('.byline-preview-link')).toBeNull()
    expect(container.querySelector('.byline-form-actions-status-wrap')).toBeNull()
    expect(container.querySelector('[data-testid="upload-require-saved-document"]')).not.toBeNull()
  })

  it('reveals the inherited editor capabilities only after materialisation', () => {
    render(loadedDocument)

    expect(container.querySelector('.byline-view-menu')).not.toBeNull()
    expect(container.querySelector('select[name="contentLocale"]')).not.toBeNull()
    expect(container.querySelector('.byline-preview-link')).not.toBeNull()
    expect(container.querySelector('button[aria-label="History"]')).not.toBeNull()
    expect(container.querySelector('.byline-form-actions-status-wrap')).not.toBeNull()
    expect(container.querySelector('[data-testid="actions-trigger"]')).not.toBeNull()
    expect(container.textContent).toContain('Copy to Locale')
    expect(container.textContent).toContain('Schedule')
    expect(container.textContent).toContain('Unpublish')
    expect(container.querySelector('[data-testid="upload-require-saved-document"]')).toBeNull()
    expect(container.querySelector('.byline-field-file-upload')).not.toBeNull()
    expect(container.textContent).not.toContain('Delete')
    expect(container.textContent).not.toContain('Duplicate')
    expect(container.textContent).not.toContain('API')

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="History"]')?.click())
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/internal/cms/singletons/$singleton/history',
      params: { singleton: 'site-settings' },
      search: { locale: 'en' },
    })
  })

  it('never derives a singleton preview from its internal stored path', () => {
    render(loadedDocument, 'en', { singleton: true, path: singleton.path })

    expect(container.querySelector('.byline-view-menu')).not.toBeNull()
    expect(container.querySelector('.byline-preview-link')).toBeNull()
  })

  it('saves full data with the active locale and the observed revision or explicit empty slot', async () => {
    render(null, 'en')
    typeIntoTitle('First save')
    await submit()

    expect(mocks.update).toHaveBeenLastCalledWith({
      data: {
        singleton: 'site-settings',
        data: { title: 'First save', attachment: undefined },
        locale: 'en',
        expectedState: 'empty',
      },
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)

    act(() => root.unmount())
    root = createRoot(container)
    render(loadedDocument, 'fr')
    typeIntoTitle('Second save')
    await submit()

    expect(mocks.update).toHaveBeenLastCalledWith({
      data: {
        singleton: 'site-settings',
        data: { title: 'Second save', attachment: null },
        locale: 'fr',
        expectedRevision: 7,
      },
    })
    expect(mocks.invalidate).toHaveBeenCalledTimes(2)
  })

  it('distinguishes stale saves from a singleton missing on the server', async () => {
    mocks.update.mockRejectedValueOnce(
      ERR_DOCUMENT_STALE({
        message: 'Test failure',
        details: {
          reason: 'revision_mismatch',
          documentId: 'doc-settings',
          expectedRevision: 7,
          currentRevision: 8,
        },
      })
    )
    render(loadedDocument)
    typeIntoTitle('Stale edit')
    await submit()
    expect(container.textContent).toContain('This document has changed since you opened it.')

    act(() => root.unmount())
    root = createRoot(container)
    mocks.update.mockRejectedValueOnce({ code: 'ERR_NOT_FOUND' })
    render(loadedDocument)
    typeIntoTitle('Missing edit')
    await submit()
    expect(container.textContent).toContain('This document is no longer available.')
    expect(container.textContent).not.toContain('This document has changed since you opened it.')
  })

  it('explains a repair-required save failure and keeps the unsaved editor dirty', async () => {
    mocks.update.mockRejectedValueOnce({
      code: 'ERR_VALIDATION',
      message: 'private server detail',
      details: { reason: 'stored_content_requires_repair' },
    })
    render(loadedDocument)
    typeIntoTitle('Unsaved change')
    await submit()
    expect(mocks.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        description: expect.stringContaining('Ask a developer'),
        data: expect.objectContaining({ intent: 'danger' }),
      })
    )
    expect(mocks.guardStates.at(-1)).toBe(true)
    expect(mocks.invalidate).not.toHaveBeenCalled()
    expect((container.querySelector('input[name="title"]') as HTMLInputElement).value).toBe(
      'Unsaved change'
    )
  })

  it('keeps a failed save dirty with the navigation guard active', async () => {
    mocks.update.mockRejectedValueOnce(
      ERR_DOCUMENT_STALE({
        message: 'Test failure',
        details: {
          reason: 'revision_mismatch',
          documentId: 'doc-settings',
          expectedRevision: 7,
          currentRevision: 8,
        },
      })
    )
    render(loadedDocument)
    typeIntoTitle('Unsaved change')
    await submit()

    expect(mocks.guardStates).toContain(true)
    expect(mocks.guardStates.at(-1)).toBe(true)
    expect(container.textContent).toContain('Cancel')
  })

  it('treats a committed afterSave failure as saved, warns, and reloads canonical state', async () => {
    mocks.update.mockResolvedValueOnce({
      status: 'committed-hook-failed',
      documentId: 'doc-settings',
      documentVersionId: 'version-next',
      revision: 8,
      sideEffectFailure: { phase: 'afterSave', code: 'ERR_UNHANDLED' },
    })
    render(loadedDocument)
    typeIntoTitle('Committed change')
    await submit()

    expect(latestToastDescription()).toContain(
      'Your changes were saved, but a post-save update failed'
    )
    expect(mocks.invalidate).toHaveBeenCalledOnce()
    expect(mocks.guardStates.at(-1)).toBe(false)
    expect(container.textContent).toContain('Close')
  })

  it('re-runs the loader and remounts before unlocking saved-document uploads', async () => {
    const loader = vi
      .fn<() => Promise<typeof loadedDocument | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(loadedDocument)

    render(await loader())
    expect(container.querySelector('[data-testid="upload-require-saved-document"]')).not.toBeNull()

    act(() => root.unmount())
    root = createRoot(container)
    render(await loader())
    expect(loader).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-testid="upload-require-saved-document"]')).toBeNull()
    expect(container.querySelector('.byline-field-file-upload')).not.toBeNull()
  })

  it('closes to the admin dashboard rather than a collection list', () => {
    render(null)
    const close = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Close'
    )
    if (close == null) throw new Error('Close button not found')
    act(() => close.click())

    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/internal/cms' })
  })

  it('gives the view-state store to an existing document but not to the empty create form', () => {
    const store = createEditorViewStateStore()
    viewStateUnderTest = store

    // Empty singleton: the form is in create mode and must not see the store.
    render(null)
    expect(mocks.viewStatesSeen.length).toBeGreaterThan(0)
    expect(mocks.viewStatesSeen.every((seen) => seen == null)).toBe(true)

    // First saved document: the route's store (same identity) reaches the edit form.
    mocks.viewStatesSeen.length = 0
    act(() => root.unmount())
    root = createRoot(container)
    render(loadedDocument)
    expect(mocks.viewStatesSeen.length).toBeGreaterThan(0)
    expect(mocks.viewStatesSeen.every((seen) => seen === store)).toBe(true)
  })
})

describe('SingletonView: restoring the working target after a save', () => {
  const savedDocument = { ...loadedDocument, versionId: 'version-next', revision: 8 }

  it('a refresh that renders before the save settles still restores the working target', async () => {
    viewStateUnderTest = createEditorViewStateStore()
    // As observed in the host: `router.invalidate()` delivers the new version
    // and the form remounts before the submit handler has resolved.
    mocks.invalidate.mockImplementationOnce(async () => {
      root.render(view({ ...savedDocument, fields: { ...savedDocument.fields, title: 'Saved' } }))
    })
    render(loadedDocument)
    const before = container.querySelector<HTMLInputElement>('input[name="title"]')
    typeIntoTitle('Saved')
    await submit()

    const after = container.querySelector<HTMLInputElement>('input[name="title"]')
    expect(after).not.toBe(before)
    expect(document.activeElement).toBe(after)
  })

  it('returned committed-hook-failed result: the same inline warning has focus', async () => {
    viewStateUnderTest = createEditorViewStateStore()
    const result: CollectionDocumentCommittedHookFailureResponse = {
      status: 'committed-hook-failed',
      documentId: 'doc-settings',
      documentVersionId: 'version-next',
      revision: 8,
      sideEffectFailure: { phase: 'afterSave', code: 'ERR_UNHANDLED' },
    }
    mocks.update.mockResolvedValueOnce(result)
    mocks.invalidate.mockImplementationOnce(async () => {
      root.render(view(savedDocument))
    })
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      render(loadedDocument)
      typeIntoTitle('Saved')
      await submit()

      const warning = container.querySelector('.byline-document-concurrency')
      expect(warning).not.toBeNull()
      expect(document.activeElement).toBe(warning)
      // The restoration chose the warning and made it visible.
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(warning)
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'instant' })
    } finally {
      delete (Element.prototype as any).scrollIntoView
    }
  })

  it('thrown committed path: the warning has focus', async () => {
    viewStateUnderTest = createEditorViewStateStore()
    mocks.update.mockRejectedValueOnce(
      ERR_DOCUMENT_HOOK_COMMITTED({
        message: 'Test failure',
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-settings',
          documentVersionId: 'version-next',
          revision: 8,
          sideEffectCode: 'ERR_UNHANDLED',
        },
      })
    )
    mocks.invalidate.mockImplementationOnce(async () => {
      root.render(view(savedDocument))
    })
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      render(loadedDocument)
      typeIntoTitle('Saved')
      await submit()

      const warning = container.querySelector('.byline-document-concurrency')
      expect(warning).not.toBeNull()
      expect(document.activeElement).toBe(warning)
      // The restoration chose the warning and made it visible.
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(warning)
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'instant' })
    } finally {
      delete (Element.prototype as any).scrollIntoView
    }
  })
})

describe('SingletonView: focus and scroll across in-editor navigations', () => {
  const frames = async (ms = 80) => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
    })
  }
  const statusControl = () =>
    container.querySelector<HTMLElement>('[data-byline-role="action:status"] button')

  it('after a locale switch the locale selector has focus and scroll is not reset', () => {
    viewStateUnderTest = createEditorViewStateStore()
    render(loadedDocument)
    const select = container.querySelector<HTMLSelectElement>('select[name="contentLocale"]')
    if (select == null) throw new Error('locale selector not found')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
    act(() => {
      setter?.call(select, 'fr')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      to: '/internal/cms/singletons/$singleton',
      params: { singleton: 'site-settings' },
      search: { locale: 'fr' },
      resetScroll: false,
    })

    render(loadedDocument, 'fr')
    expect(document.activeElement).toBe(container.querySelector('select[name="contentLocale"]'))
  })

  it('a status change refreshed before its handler resolves focuses the status control once it is enabled again', async () => {
    viewStateUnderTest = createEditorViewStateStore()
    // `router.invalidate()` delivers the refreshed document while the status
    // control is still disabled by the running action.
    mocks.invalidate.mockImplementationOnce(async () => {
      root.render(view({ ...loadedDocument, revision: 8, status: 'published' }))
    })
    render(loadedDocument)
    await act(async () => {
      statusControl()?.click()
    })
    expect(mocks.changeStatus).toHaveBeenCalledTimes(1)
    await frames()
    expect(statusControl()).not.toBeNull()
    expect(document.activeElement).toBe(statusControl())
  })
})
