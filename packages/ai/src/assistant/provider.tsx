/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { useFormAssistantUiState, useFormContext } from '@byline/admin/react'
import type { FormAssistantPanelProps } from '@byline/core'

import { type ScopePreset, targetsForPreset } from './scope'
import {
  type AiAssistantForm,
  type AiAssistantSession,
  type AiAssistantSnapshot,
  createAiAssistantSession,
} from './session'
import type {
  AiAssistMode,
  AiAssistPreset,
  AiAssistTarget,
  AiAssistTransport,
} from '../assist/types'

/**
 * What the panel has selected. It lives with the provider, not the panel, so
 * a field button can set it before the panel has rendered and closing the
 * panel does not lose it.
 */
export interface AiAssistantSelection {
  /** The quick selection last chosen, until the tree is edited by hand. */
  scope: ScopePreset | null
  /** The field a field button opened the panel for. */
  fieldPath: string | null
  /** Selected target paths. */
  paths: string[]
  mode: AiAssistMode
  /** The shortcut whose instruction is in the box, sent with the request. */
  preset: AiAssistPreset | null
  /** Change rows showing the confirm for a revert that would discard edits. */
  confirming: string[]
}

const INITIAL_SELECTION: AiAssistantSelection = {
  scope: null,
  fieldPath: null,
  paths: [],
  mode: 'create',
  preset: null,
  confirming: [],
}

const EMPTY_SNAPSHOT: AiAssistantSnapshot = {
  discovery: null,
  model: null,
  running: false,
  preview: '',
  rows: [],
  changes: [],
  notices: [],
}

interface AiAssistantContextValue {
  /** `null` until the session has been created for this form. */
  session: AiAssistantSession | null
  panelId: string
  openerId: string
  selection: AiAssistantSelection
  select: (next: Partial<AiAssistantSelection>) => void
  /**
   * Starts a choice that must wait before it can be applied, and returns a
   * check that no later choice has been made. Every `select` of fields, mode
   * or shortcut counts as a choice, so a slow one never replaces a newer one.
   */
  beginChoice: () => () => boolean
  /** A choice is still waiting for the form to settle; nothing may run from the old selection. */
  choicePending: boolean
  /** Opens the panel, with one field selected when a path is given, and moves focus into it. */
  openPanel: (path?: string) => void
  /** Changes each time the panel is opened by hand, never by a remount. */
  focusToken: number
  /** The fields the assistant may target, as of the last `refreshTargets`. */
  targets: AiAssistTarget[]
  refreshTargets: () => AiAssistTarget[]
  /**
   * Flushes what mounted fields still hold and waits for field hooks, then
   * refreshes the targets. A selection that depends on which fields have
   * content is made from this, so it sees what the editor has typed.
   */
  settleTargets: () => Promise<AiAssistTarget[]>
  props: FormAssistantPanelProps
}

const AiAssistantContext = createContext<AiAssistantContextValue | null>(null)

/** The assistant of the enclosing form, or `null` outside one. */
export const useAiAssistant = () => useContext(AiAssistantContext)

const subscribeNothing = () => () => {}

/** The session's current state; an empty state before the session exists. */
export function useAiAssistantSnapshot(session: AiAssistantSession | null): AiAssistantSnapshot {
  return useSyncExternalStore(
    session ? session.subscribe : subscribeNothing,
    session ? session.getSnapshot : () => EMPTY_SNAPSHOT,
    session ? session.getSnapshot : () => EMPTY_SNAPSHOT
  )
}

const sameTargets = (a: AiAssistTarget[], b: AiAssistTarget[]) =>
  a.length === b.length &&
  a.every((target, index) => {
    const other = b[index]
    return (
      other != null &&
      target.path === other.path &&
      target.label === other.label &&
      target.empty === other.empty &&
      target.localized === other.localized &&
      target.fieldType === other.fieldType &&
      target.maxLength === other.maxLength &&
      target.trail.length === other.trail.length &&
      target.trail.every(
        (step, i) =>
          step.path === other.trail[i]?.path &&
          step.label === other.trail[i]?.label &&
          step.detail === other.trail[i]?.detail
      )
    )
  })

/**
 * Owns the assistant's session for one form. The session is created when the
 * form content mounts and disposed when the collection, document or locale
 * changes and on unmount, so nothing it holds can reach another document.
 */
export function AiAssistantProvider({
  transport,
  children,
  ...props
}: FormAssistantPanelProps & { transport: AiAssistTransport; children?: ReactNode }) {
  const { collectionPath, documentId, locale, definition } = props
  const form = useFormContext()
  const ui = useFormAssistantUiState()
  const panelId = useId()
  const openerId = useId()

  // The session keeps one form object for its whole life. The store's
  // functions are read through a ref so a new context value never replaces
  // the session, which would drop its change list.
  const formRef = useRef(form)
  formRef.current = form

  const [session, setSession] = useState<AiAssistantSession | null>(null)
  const [selection, setSelection] = useState<AiAssistantSelection>(INITIAL_SELECTION)
  const [targets, setTargets] = useState<AiAssistTarget[]>([])

  const choice = useRef(0)
  // The number of the choice still waiting for the form to settle, if any.
  const [pendingChoice, setPendingChoice] = useState<number | null>(null)
  const select = useCallback((next: Partial<AiAssistantSelection>) => {
    if ('scope' in next || 'paths' in next || 'mode' in next || 'preset' in next) {
      choice.current += 1
      // A newer choice replaces one that was waiting.
      setPendingChoice(null)
    }
    setSelection((previous) => ({ ...previous, ...next }))
  }, [])
  const beginChoice = useCallback(() => {
    choice.current += 1
    const mine = choice.current
    setPendingChoice(mine)
    return () => {
      setPendingChoice((pending) => (pending === mine ? null : pending))
      return mine === choice.current
    }
  }, [])
  /** Drops any choice still waiting: its form or its panel is gone. */
  const cancelChoices = useCallback(() => {
    choice.current += 1
    setPendingChoice(null)
  }, [])

  useEffect(() => {
    const current = () => formRef.current
    const sessionForm: AiAssistantForm = {
      getFieldValues: () => current().getFieldValues(),
      getFieldValue: (path) => current().getFieldValue(path),
      getPathGeneration: (path) => current().getPathGeneration(path),
      commitGuardedChange: (...args) => current().commitGuardedChange(...args),
      flushMountedFields: () => current().flushMountedFields(),
      flushField: (path) => current().flushField(path),
      waitForFieldChanges: () => current().waitForFieldChanges(),
      getFieldWritable: (path) => current().getFieldWritable(path),
      resolveRichTextEditor: (path) => current().resolveRichTextEditor(path),
      isSaving: () => current().isSaving(),
      subscribeSaving: (listener) => current().subscribeSaving(listener),
    }
    const created = createAiAssistantSession({
      form: sessionForm,
      definition,
      collectionPath,
      documentId,
      locale,
      transport,
    })
    setSession(created)
    setSelection(INITIAL_SELECTION)
    cancelChoices()

    // Only a save that succeeded makes the assistant's changes part of the
    // saved document. A refused or failed save keeps the change list and the
    // last run's rows, whether or not the form had anything unsaved.
    const unsubscribe = current().subscribeSaveSucceeded(() => created.notifySaved())
    return () => {
      unsubscribe()
      created.dispose()
      setSession(null)
    }
  }, [collectionPath, documentId, locale, definition, transport, cancelChoices])

  const refreshTargets = useCallback(() => {
    const next = session ? session.listTargets() : []
    setTargets((previous) => (sameTargets(previous, next) ? previous : next))
    return next
  }, [session])

  const settleTargets = useCallback(async () => {
    await formRef.current.flushMountedFields()
    return refreshTargets()
  }, [refreshTargets])

  const { setOpen, open } = ui
  // A selection that was waiting when the panel closed is not applied later.
  useEffect(() => {
    if (!open) cancelChoices()
  }, [open, cancelChoices])
  const [focusToken, setFocusToken] = useState(0)
  const openPanel = useCallback(
    (path?: string) => {
      const live = refreshTargets()
      if (path != null) {
        select({ scope: 'field', fieldPath: path, paths: targetsForPreset(live, 'field', path) })
      }
      setFocusToken((token) => token + 1)
      setOpen(true)
    },
    [refreshTargets, select, setOpen]
  )

  const choicePending = pendingChoice != null
  const value = useMemo<AiAssistantContextValue>(
    () => ({
      session,
      panelId,
      openerId,
      selection,
      select,
      beginChoice,
      choicePending,
      openPanel,
      focusToken,
      targets,
      refreshTargets,
      settleTargets,
      props: { collectionPath, documentId, locale, definition },
    }),
    [
      session,
      panelId,
      openerId,
      selection,
      select,
      beginChoice,
      choicePending,
      openPanel,
      focusToken,
      targets,
      refreshTargets,
      settleTargets,
      collectionPath,
      documentId,
      locale,
      definition,
    ]
  )

  return <AiAssistantContext.Provider value={value}>{children}</AiAssistantContext.Provider>
}
