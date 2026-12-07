'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { type Field, getDocumentFieldValidationDetails } from '@byline/core'
import type { DocumentPatch } from '@byline/core/patches'
import { useTranslation } from '@byline/i18n/react'

import { useBylineFieldServices } from '../fields/field-services-context'
import { useFormContext } from './form-context'
import { executeUploadsWithProgress } from './upload-executor'
import { useEditorViewState } from './view-state/editor-view-state-context'
import { beginSaveAttempt, settleSaveAttempt } from './view-state/restore-session'
import type { SaveOutcome } from './view-state/editor-view-state'

/**
 * Payload emitted by the form on Save. Carries the content (field data +
 * patches) alongside the document-grain system fields (path / advertised
 * locales) and per-bucket dirty flags so the host can route each piece to the
 * right write path — versioned for content, immediate/non-versioned for the
 * system fields. See docs/08-internationalization/index.md.
 */
export interface SystemFieldsSubmitPayload {
  // biome-ignore lint/suspicious/noExplicitAny: data is collection-specific
  data: any
  patches: DocumentPatch[]
  contentDirty: boolean
  pathDirty: boolean
  systemPath?: string | null
  availableLocalesDirty: boolean
  systemAvailableLocales?: string[]
}

/**
 * Where a save has got to. Mutually exclusive by construction: the form cannot
 * be validating and uploading at once, which two independent booleans allowed.
 */
export type SubmissionPhase =
  | { kind: 'idle' }
  | { kind: 'validating' }
  | { kind: 'uploading' }
  | { kind: 'confirmingSystemFields'; payload: SystemFieldsSubmitPayload }
  | { kind: 'submitting' }

export interface UseFormSubmissionOptions {
  mode: 'create' | 'edit'
  fields: Field[]
  /** Persisted document id (edit mode only); feeds server-side upload hooks. */
  documentId?: string
  /**
   * Only collections that opted into the advertised-locale widget emit the
   * locale set, so the write path never touches
   * `byline_document_available_locales` for the others.
   */
  advertiseLocales?: boolean
  onSubmit: (payload: SystemFieldsSubmitPayload) => void | Promise<void>
  /** Mutations blocked (stale/lock/discarding). Read synchronously, per call. */
  isBlocked: () => boolean
  /**
   * Called immediately before the form becomes `inert` — once before uploads
   * and once before submission — so the caller can record the focused element
   * and restore it when busy ends. The DOM refs stay in the component; the
   * hook only signals the transition.
   */
  onBeforeBusy?: () => void
  /**
   * Called once `onSubmit` has settled, before the form leaves its busy
   * phase. Only reached when a save was actually delivered: validation,
   * upload and confirmation exits never call it.
   */
  onSaveSettled?: (outcome: SaveOutcome) => void
}

export interface UseFormSubmissionResult {
  phase: SubmissionPhase
  isBusy: boolean
  submit: () => Promise<void>
  confirmSystemFields: () => Promise<void>
  cancelSystemFields: () => void
}

const IDLE: SubmissionPhase = { kind: 'idle' }

/**
 * Owns one save: validate → upload → (confirm) → submit.
 *
 * Admission is decided by a ref, not by `phase`. Rendered state is not a
 * re-entry guard: two `submit()` calls in the same turn both observe
 * `phase.kind === 'idle'` because React has not rerendered between them. The
 * ref is set synchronously at the top of `submit()` and cleared in `finally`,
 * spanning validation through submission — the whole window, not just the
 * final request. `phase` drives the UI; the ref decides admission.
 */
export function useFormSubmission(options: UseFormSubmissionOptions): UseFormSubmissionResult {
  const {
    mode,
    fields,
    documentId,
    advertiseLocales,
    onSubmit,
    isBlocked,
    onBeforeBusy,
    onSaveSettled,
  } = options
  const viewState = useEditorViewState()

  const {
    getFieldValues,
    runFieldHooks,
    validateForm,
    getDraftErrors,
    resetHasChanges,
    getPatches,
    getDirtyBreakdown,
    getSystemPath,
    getSystemAvailableLocales,
    setFieldValue,
    setFieldError,
    getPendingUploads,
    removePendingUpload,
    clearFieldError,
    waitForFieldChanges,
    setFieldUploading,
    setSavingInProgress,
    notifySaveSucceeded,
  } = useFormContext()
  const { t } = useTranslation('byline-admin')
  const { uploadField } = useBylineFieldServices()

  const [phase, setPhase] = useState<SubmissionPhase>(IDLE)
  const inFlightRef = useRef(false)
  const confirmationRef = useRef<SystemFieldsSubmitPayload | null>(null)

  const isBusy = phase.kind === 'uploading' || phase.kind === 'submitting'

  // The form store's saving flag is set immediately before the payload is
  // captured and cleared on every exit: delivery (success, refusal or error),
  // a cancelled confirmation, an exception, and unmount. A held confirmation
  // keeps it set, because the captured payload is still waiting to be sent.
  // `ownsSavingRef` records whether this hook set it, so unmount clears only
  // a flag this hook owns.
  const ownsSavingRef = useRef(false)
  const setSaving = useCallback(
    (saving: boolean) => {
      ownsSavingRef.current = saving
      setSavingInProgress(saving)
    },
    [setSavingInProgress]
  )
  useEffect(
    () => () => {
      if (ownsSavingRef.current) setSaving(false)
    },
    [setSaving]
  )

  // Await the host handler. Resolution means the save succeeded and the clean
  // baseline can be committed; rejection preserves dirty state so the editor
  // does not lose work and the navigation guard keeps blocking. Host handlers
  // that surface their own toast MUST rethrow afterwards.
  const deliver = useCallback(
    async (payload: SystemFieldsSubmitPayload) => {
      // Settle before returning. `runUploads` may have left the phase at
      // `uploading`, and this is the only reset on the delivery path: returning
      // without it strands the form busy and inert with nothing in flight.
      // Dirty state is deliberately untouched, so the save can be retried once
      // the block clears.
      if (isBlocked() || typeof onSubmit !== 'function') {
        setPhase(IDLE)
        return
      }
      onBeforeBusy?.()
      setPhase({ kind: 'submitting' })
      // The save attempt begins here and nowhere earlier: a validation
      // failure, an upload failure or a cancelled confirmation never reaches
      // this point, so it never leaves a restoration pending. The host's
      // `onSubmit` must be called synchronously after this, because it
      // claims the attempt before its first `await` (`claimSaveAttempt`).
      const saveSeq = viewState ? beginSaveAttempt(viewState) : null
      let outcome: SaveOutcome = 'refused'
      try {
        await onSubmit(payload)
        resetHasChanges()
        outcome = 'success'
        // The one place a save is known to have succeeded. Told after the
        // unsaved state is reset, so a listener sees the form as saved.
        notifySaveSucceeded()
      } catch (error) {
        const validation = getDocumentFieldValidationDetails(error)
        for (const issue of validation?.issues ?? []) setFieldError(issue.field, issue.message)
        // Intentionally swallowed here — the host has already reported the
        // failure to the user. Dirty state is preserved by not resetting.
      } finally {
        if (viewState && saveSeq != null) settleSaveAttempt(viewState, saveSeq, outcome)
        onSaveSettled?.(outcome)
        setPhase(IDLE)
      }
    },
    [
      isBlocked,
      notifySaveSucceeded,
      onBeforeBusy,
      onSaveSettled,
      onSubmit,
      resetHasChanges,
      setFieldError,
      viewState,
    ]
  )

  const runUploads = useCallback(async (): Promise<boolean> => {
    const pendingUploads = getPendingUploads()
    if (pendingUploads.size === 0) return true

    onBeforeBusy?.()
    setPhase({ kind: 'uploading' })
    try {
      const uploadResult = await executeUploadsWithProgress(
        pendingUploads,
        uploadField,
        ({ fieldPath, status }) => {
          setFieldUploading(fieldPath, status === 'uploading')
        },
        {
          // Document context for server-side upload hooks: the persisted
          // document id (edit mode only) plus any `upload.context` form
          // values declared on the schema field. See UploadConfig.context
          // in @byline/core.
          documentId: mode === 'edit' ? documentId : undefined,
          fields,
          getFormValues: getFieldValues,
        }
      )

      // Adopt each success before reporting partial failure, so retries only
      // transport failed files. Do not overwrite a selection replaced in flight.
      for (const [fieldPath, storedFile] of uploadResult.successful) {
        if (getPendingUploads().get(fieldPath) !== pendingUploads.get(fieldPath)) continue
        setFieldValue(fieldPath, storedFile)
        clearFieldError(fieldPath)
        removePendingUpload(fieldPath)
      }
      if (!uploadResult.allSucceeded) {
        for (const [fieldPath, errorMessage] of uploadResult.errors) {
          if (getPendingUploads().get(fieldPath) === pendingUploads.get(fieldPath)) {
            setFieldError(fieldPath, t('forms.uploadFailedFieldError', { message: errorMessage }))
          }
        }
        return false
      }
      if (getPendingUploads().size > 0) return false
      return true
    } catch (err) {
      console.error('Upload execution error:', err)
      return false
    }
  }, [
    removePendingUpload,
    clearFieldError,
    documentId,
    fields,
    getFieldValues,
    getPendingUploads,
    mode,
    onBeforeBusy,
    setFieldError,
    setFieldUploading,
    setFieldValue,
    t,
    uploadField,
  ])

  const buildPayload = useCallback((): { payload: SystemFieldsSubmitPayload; reason: string } => {
    const { contentDirty, pathDirty, availableLocalesDirty, reason } = getDirtyBreakdown()
    return {
      reason,
      payload: {
        data: structuredClone(getFieldValues()),
        patches: structuredClone(getPatches()),
        contentDirty,
        pathDirty,
        systemPath: getSystemPath(),
        availableLocalesDirty,
        systemAvailableLocales: advertiseLocales ? getSystemAvailableLocales() : undefined,
      },
    }
  }, [
    advertiseLocales,
    getDirtyBreakdown,
    getFieldValues,
    getPatches,
    getSystemAvailableLocales,
    getSystemPath,
  ])

  const submit = useCallback(async () => {
    if (isBlocked()) return
    if (inFlightRef.current || confirmationRef.current) return
    inFlightRef.current = true
    try {
      setPhase({ kind: 'validating' })

      // Run field-level beforeValidate hooks (submit-time), then validate
      await waitForFieldChanges()
      if (isBlocked()) {
        setPhase(IDLE)
        return
      }
      // Metadata-only saves do not create a content version and must remain
      // available even when an older document lacks newly required fields.
      if (mode !== 'edit' || getDirtyBreakdown().reason !== 'direct-write') {
        const hookErrors = await runFieldHooks(fields)
        const formErrors = validateForm(fields, hookErrors)
        if (formErrors.length > 0) {
          console.error('Form validation failed:', formErrors)
          setPhase(IDLE)
          return
        }
      } else {
        // No store validation on this path, but text a widget refused to
        // write still blocks: saving would remount the form and discard it.
        const drafts = getDraftErrors()
        if (drafts.length > 0) {
          for (const draft of drafts) setFieldError(draft.field, draft.message)
          setPhase(IDLE)
          return
        }
      }

      if (isBlocked()) {
        setPhase(IDLE)
        return
      }

      if (!(await runUploads())) {
        setPhase(IDLE)
        return
      }

      // From here until the payload is delivered or dropped, a store write
      // would be marked saved without having been sent; the saving flag makes
      // guarded changes refuse. A held confirmation keeps the flag set and the
      // confirm / cancel callbacks clear it.
      setSaving(true)
      let holdForConfirmation = false
      try {
        const { payload, reason } = buildPayload()

        // Editing the document-grain system fields (path / advertised locales) is
        // an immediate, non-versioned write that does NOT reset workflow status,
        // so confirm it before saving. Create mode writes everything as part of
        // the initial version, so no confirmation applies there.
        if (mode === 'edit' && (reason === 'direct-write' || reason === 'both')) {
          confirmationRef.current = payload
          setPhase({ kind: 'confirmingSystemFields', payload })
          holdForConfirmation = true
          return
        }

        await deliver(payload)
      } finally {
        if (!holdForConfirmation) setSaving(false)
      }
    } finally {
      inFlightRef.current = false
    }
  }, [
    buildPayload,
    getDirtyBreakdown,
    deliver,
    fields,
    isBlocked,
    mode,
    runUploads,
    runFieldHooks,
    setSaving,
    validateForm,
    getDraftErrors,
    setFieldError,
    waitForFieldChanges,
  ])

  const confirmSystemFields = useCallback(async () => {
    if (phase.kind !== 'confirmingSystemFields' || confirmationRef.current !== phase.payload) return
    if (inFlightRef.current) return
    inFlightRef.current = true
    const { payload } = phase
    confirmationRef.current = null
    try {
      await deliver(payload)
    } finally {
      inFlightRef.current = false
      setSaving(false)
    }
  }, [deliver, phase, setSaving])

  const cancelSystemFields = useCallback(() => {
    // Only a held confirmation owns the saving flag here; a cancel that finds
    // none (already confirmed or cancelled) must not clear a save in flight.
    const held = confirmationRef.current != null
    confirmationRef.current = null
    if (held) setSaving(false)
    setPhase((current) => (current.kind === 'confirmingSystemFields' ? IDLE : current))
  }, [setSaving])

  return { phase, isBusy, submit, confirmSystemFields, cancelSystemFields }
}
