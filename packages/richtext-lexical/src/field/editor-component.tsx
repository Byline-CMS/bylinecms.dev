'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type React from 'react'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'

import { HelpText, Label } from '@byline/ui/react'
import type { EditorState, SerializedEditorState } from 'lexical'
import { ErrorBoundary } from 'react-error-boundary'

import { richTextValidate } from '../validate/validate'
import { ApplyValuePlugin } from './apply-value-plugin'
import { createBaselineSignal } from './baseline-signal'
import { EditorContext } from './editor-context'
import { FieldControlPlugin } from './field-control-plugin'
import { SelectionRestorePlugin } from './selection-restore-plugin'
import { hashSerializedState } from './utils/hashSerializedState'
import type { EditorFieldProps } from '../types'

import './editor-component.css'
import './themes/lexical-editor-theme.css'

const baseClass = 'lexicalRichTextEditor'

// NOTE: @See ./editor-component.md mini doc for an explanation of our editor architecture.

// We memoize the EditorComponent to prevent re-renders from parent components or
// other editor instances. Only internal state changes for a given (this)
// editor instance should trigger re-renders. Our form-context and value handlers
// are subscription-based and so in theory this shouldn't be necessary, but
// here just in case.
export const EditorComponent = memo(function EditorComponent({
  name,
  id,
  label,
  description,
  required,
  readonly,
  editorConfig,
  defaultValue,
  value,
  onChange,
  minHeight,
  maxHeight,
  validate = richTextValidate,
  onError: _onError,
  lexicalEditorProps: _lexicalEditorProps,
  featureBeforeEditor,
  featureAfterEditor,
  featureChildren,
  selectionMemory,
  fieldControl,
}: EditorFieldProps): React.JSX.Element {
  const disabled = readonly ?? false
  const dispatchFieldUpdateTask = useRef<number>(undefined)
  // The deferred emission still waiting for idle time, if any. `flush` runs it now.
  const pendingEmission = useRef<(() => void) | undefined>(undefined)
  // Whether the field's address still names this field; captured when a
  // change is first deferred and consulted if the editor unmounts before idle.
  const pendingTarget = useRef<(() => boolean) | undefined>(undefined)
  const fieldControlRef = useRef(fieldControl)
  fieldControlRef.current = fieldControl
  const valueRef = useRef(value)
  valueRef.current = value
  const initialValueRef = useRef(defaultValue)
  initialValueRef.current = defaultValue
  const lastEmittedHashRef = useRef<string | undefined>(undefined)
  const normalizedIncomingHashRef = useRef<string | undefined>(undefined)
  const hasNormalizedBaselineRef = useRef<boolean>(false)
  const baselineSignal = useMemo(createBaselineSignal, [])
  // const _debugLogCountRef = useRef<number>(0)

  // TODO: implement validation handling (currently unused)
  const _memoizedValidate = useCallback(
    (val: SerializedEditorState | undefined) => {
      if (typeof validate === 'function') {
        return validate(val, { required })
      }
      return true
    },
    [validate, required]
  )

  // Debounced onChange -> emit to store
  const handleChange = useCallback(
    (editorState: EditorState, _editor: unknown, _tags?: Set<string>) => {
      // const _capturedTags = tags != null ? Array.from(tags) : []
      const updateFieldValue = (editorState: EditorState) => {
        const newState = editorState.toJSON()
        const nextHash = hashSerializedState(newState)

        // If we have an incoming form value but haven't established a normalized baseline yet,
        // ignore mount-time normalization updates (often appear as tags: []).
        if (
          (valueRef.current ?? initialValueRef.current) != null &&
          hasNormalizedBaselineRef.current !== true
        ) {
          // if (process.env.NODE_ENV === 'production' && _debugLogCountRef.current < 10) {
          //   _debugLogCountRef.current++
          //   // eslint-disable-next-line no-console
          //   console.log('[lexical][payload][skip] waiting baseline', {
          //     tags: _capturedTags,
          //     nextHash,
          //     normalizedIncomingHash: normalizedIncomingHashRef.current,
          //     lastEmittedHash: lastEmittedHashRef.current,
          //   })
          // }
          return
        }
        // Prefer comparing against Lexical-normalized incoming JSON (critical for nested editors).
        if (
          normalizedIncomingHashRef.current != null &&
          nextHash === normalizedIncomingHashRef.current
        ) {
          return
        }

        // Also avoid re-emitting the exact same state multiple times.
        if (lastEmittedHashRef.current != null && nextHash === lastEmittedHashRef.current) return

        lastEmittedHashRef.current = nextHash

        // if (process.env.NODE_ENV === 'production' && _debugLogCountRef.current < 10) {
        //   _debugLogCountRef.current++
        //   // eslint-disable-next-line no-console
        //   console.log('[lexical][payload][setValue]', {
        //     tags: _capturedTags,
        //     nextHash,
        //     normalizedIncomingHash: normalizedIncomingHashRef.current,
        //     rawIncomingHash: rawIncomingHashRef.current,
        //     lastEmittedHash: lastEmittedHashRef.current,
        //   })
        // }

        if (typeof onChange === 'function') {
          onChange(newState)
        }
      }

      if (typeof window.requestIdleCallback === 'function') {
        // Cancel earlier scheduled value updates,
        // so that a CPU-limited event loop isn't flooded with n callbacks for n keystrokes
        // into the rich text field, but that there's only ever the latest one state update
        // dispatch task, to be executed with the next idle time,
        // or the deadline of 500ms.
        if (typeof window.cancelIdleCallback === 'function' && dispatchFieldUpdateTask.current) {
          cancelIdleCallback(dispatchFieldUpdateTask.current)
        }
        // Schedule the state update to happen the next time the browser has sufficient resources,
        // or the latest after 500ms.
        const emit = () => {
          // Runs once: a flush and the idle callback may both reach it, and a
          // superseded emission must never write an older state.
          if (pendingEmission.current !== emit) return
          pendingEmission.current = undefined
          updateFieldValue(editorState)
        }
        // Captured with the first change of a deferred run, not the latest:
        // the form has seen none of them yet.
        if (pendingEmission.current === undefined) {
          pendingTarget.current = fieldControlRef.current?.current.captureTarget?.()
        }
        pendingEmission.current = emit
        dispatchFieldUpdateTask.current = requestIdleCallback(emit, { timeout: 500 })
      } else {
        updateFieldValue(editorState)
      }
    },
    [onChange]
  )

  // Lets the form push a deferred change into the store at once, so a reader
  // of the whole document sees what has just been typed here. With nothing
  // pending it does nothing.
  useEffect(() => {
    if (!fieldControl) return
    fieldControl.current.flush = async () => {
      // Let an editor update that is still committing reach the change handler.
      await Promise.resolve()
      const emit = pendingEmission.current
      if (!emit) return
      if (typeof window.cancelIdleCallback === 'function' && dispatchFieldUpdateTask.current) {
        cancelIdleCallback(dispatchFieldUpdateTask.current)
      }
      emit()
    }
    return () => {
      fieldControl.current.flush = undefined
    }
  }, [fieldControl])

  // A change still deferred when the editor unmounts is settled here, once.
  // It is emitted when the field is still the one this editor was showing (it
  // left the screen with a tab switch, say), so the form does not lose what
  // was just typed. Otherwise it is dropped. Either way the idle callback that
  // was queued for it can no longer write.
  useEffect(
    () => () => {
      const emit = pendingEmission.current
      if (!emit) return
      if (typeof window.cancelIdleCallback === 'function' && dispatchFieldUpdateTask.current) {
        cancelIdleCallback(dispatchFieldUpdateTask.current)
      }
      if (pendingTarget.current?.() ?? true) emit()
      else pendingEmission.current = undefined
    },
    []
  )

  const incomingValue = value ?? defaultValue ?? undefined

  const incomingHash = useMemo(
    () => (incomingValue != null ? hashSerializedState(incomingValue) : undefined),
    [incomingValue]
  )

  return (
    <div className={baseClass}>
      <div className={`${baseClass}__wrap`}>
        {label != null &&
          (typeof label === 'string' ? (
            <Label id={`${id}-label`} label={label} htmlFor={id} required={required} />
          ) : (
            label
          ))}
        <ErrorBoundary fallbackRender={fallbackRender} onReset={() => {}}>
          <EditorContext
            composerKey={id}
            editorConfig={editorConfig}
            key={id}
            onChange={handleChange}
            readOnly={disabled}
            value={incomingValue}
            minHeight={minHeight}
            maxHeight={maxHeight}
            beforeEditor={featureBeforeEditor}
            afterEditor={featureAfterEditor}
          >
            <ApplyValuePlugin
              value={incomingValue}
              incomingHash={incomingHash}
              lastEmittedHashRef={lastEmittedHashRef}
              normalizedIncomingHashRef={normalizedIncomingHashRef}
              hasNormalizedBaselineRef={hasNormalizedBaselineRef}
              onBaselineReady={selectionMemory ? baselineSignal.ready : undefined}
              onBaselineReset={selectionMemory ? baselineSignal.reset : undefined}
            />
            {selectionMemory && (
              <SelectionRestorePlugin memory={selectionMemory} baseline={baselineSignal} />
            )}
            {fieldControl && <FieldControlPlugin control={fieldControl} />}
            {featureChildren}
          </EditorContext>
        </ErrorBoundary>
        {description && <HelpText text={description} />}
      </div>
    </div>
  )
})

function fallbackRender({ error }: any): React.JSX.Element {
  return (
    <div className="errorBoundary" role="alert">
      <p>Something went wrong:</p>
      <pre style={{ color: 'red' }}>{error.message}</pre>
    </div>
  )
}
