/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 *
 * The form assistant seam. An assistant is a panel that works beside the
 * document form, registered on `AdminConfig.assistant` by the package that
 * provides it. This module renders its slots and holds its interface state;
 * it knows nothing else about what the assistant does.
 *
 * - `FormAssistantBoundary` wraps the form content. With a registration it
 *   renders `Provider` once for the form, and `Panel` beside the form.
 * - `FormAssistantFieldAction` is rendered by the field renderer beside each
 *   eligible field.
 * - `FormAssistantOpener` is rendered by the host on the form's menu row.
 * - `useFormAssistantUiState` holds the open flag and the instruction draft.
 *
 * Without a registration every component here renders nothing extra.
 */

import type { ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react'

import type { Field, FormAssistantPanelProps, FormAssistantRegistration } from '@byline/core'
import { getAdminConfig } from '@byline/core'

import { useEditorViewState } from './view-state/editor-view-state-context'
import type { FormAssistantUi } from './view-state/editor-view-state'

interface UiStore {
  get: () => FormAssistantUi
  set: (next: Partial<FormAssistantUi>) => void
  subscribe: (listener: () => void) => () => void
}

interface FormAssistantSeam {
  registration: FormAssistantRegistration
  /** Interface state used when the form has no visit store. */
  localUi: UiStore
}

/**
 * `null` when the enclosing form renders no assistant. A nested form always
 * provides its own value, so its fields can never reach an outer form's
 * assistant.
 */
const FormAssistantSeamContext = createContext<FormAssistantSeam | null>(null)

const CLOSED: FormAssistantUi = { open: false, draft: '' }

function createLocalUiStore(): UiStore {
  let state = CLOSED
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(next) {
      const merged = { ...state, ...next }
      if (merged.open === state.open && merged.draft === state.draft) return
      state = merged
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const INERT_UI: UiStore = { get: () => CLOSED, set: () => {}, subscribe: () => () => {} }

export interface FormAssistantUiState {
  open: boolean
  setOpen: (open: boolean) => void
  draft: string
  setDraft: (draft: string) => void
}

/**
 * The assistant's open flag and instruction draft for the form in scope.
 *
 * Held in the editor view-state store for the visit when the form has one, so
 * both survive the remount that follows a save and are dropped when the visit
 * ends. A form without a visit store keeps them for the life of its content.
 */
export function useFormAssistantUiState(): FormAssistantUiState {
  const viewState = useEditorViewState()
  const seam = useContext(FormAssistantSeamContext)
  const store: UiStore = useMemo(() => {
    if (viewState) {
      return {
        get: viewState.getAssistantUi,
        set: viewState.setAssistantUi,
        subscribe: viewState.subscribeAssistantUi,
      }
    }
    return seam?.localUi ?? INERT_UI
  }, [viewState, seam])

  const ui = useSyncExternalStore(store.subscribe, store.get, store.get)
  const setOpen = useCallback((open: boolean) => store.set({ open }), [store])
  const setDraft = useCallback((draft: string) => store.set({ draft }), [store])
  return { open: ui.open, setOpen, draft: ui.draft, setDraft }
}

/** Field types an assistant can write to. */
const ASSISTANT_FIELD_TYPES = new Set(['text', 'textArea', 'richText'])

export function isFormAssistantField(field: Field): boolean {
  return ASSISTANT_FIELD_TYPES.has(field.type) && field.readOnly !== true
}

/** Whether the enclosing form renders an assistant. */
export function useHasFormAssistant(): boolean {
  return useContext(FormAssistantSeamContext) != null
}

interface BoundaryProps {
  /** Set by a form that must render no assistant, such as a form nested in another. */
  disabled?: boolean
  collectionPath?: string | null
  documentId: string | null
  locale: string
  children: ReactNode
}

/**
 * Wraps the form content. Renders the registered `Provider` once for this
 * form with `Panel` beside the content; otherwise renders the content alone.
 * The seam context is always provided, so a nested form shadows an outer one.
 */
export function FormAssistantBoundary({
  disabled = false,
  collectionPath,
  documentId,
  locale,
  children,
}: BoundaryProps) {
  const localUi = useRef<UiStore | null>(null)
  if (localUi.current == null) localUi.current = createLocalUiStore()

  const registration = disabled ? undefined : getAdminConfig().assistant
  const definition =
    registration && collectionPath
      ? getAdminConfig().collections.find((collection) => collection.path === collectionPath)
      : undefined

  const seam = useMemo<FormAssistantSeam | null>(
    () =>
      registration && definition ? { registration, localUi: localUi.current as UiStore } : null,
    [registration, definition]
  )

  if (!seam || !registration || !definition || !collectionPath) {
    return (
      <FormAssistantSeamContext.Provider value={null}>{children}</FormAssistantSeamContext.Provider>
    )
  }

  const panelProps: FormAssistantPanelProps = { collectionPath, documentId, locale, definition }
  const { Provider, Panel } = registration
  return (
    <FormAssistantSeamContext.Provider value={seam}>
      <Provider {...panelProps}>
        {children}
        <Panel {...panelProps} />
      </Provider>
    </FormAssistantSeamContext.Provider>
  )
}

/** The registered field action for one field, or nothing. */
export function FormAssistantFieldAction({ path, field }: { path: string; field: Field }) {
  const seam = useContext(FormAssistantSeamContext)
  if (!seam || !isFormAssistantField(field)) return null
  const { FieldAction } = seam.registration
  return <FieldAction path={path} field={field} />
}

/**
 * The registered opener, or nothing. Rendered by the host on the form's menu
 * row; outside a form that renders an assistant it renders nothing.
 */
export function FormAssistantOpener() {
  const seam = useContext(FormAssistantSeamContext)
  if (!seam) return null
  const { Opener } = seam.registration
  return <Opener />
}
