/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useCallback, useEffect, useRef } from 'react'

import type { Field, FieldHookContext } from '@byline/core'

import { getFieldChangeHooks, runFieldChangeHooks } from '../forms/field-change-pipeline'
import { useFormContext } from '../forms/form-context'

/**
 * Returns a change handler for the given field that runs through the
 * field-hook pipeline before committing the value:
 *
 *   1. `clearFieldError(path)`
 *   2. `field.hooks.beforeValidate(ctx)` — advisory: may set an error on
 *      the field but the value is **always** committed (user can keep typing)
 *   3. `field.hooks.beforeChange(ctx)` — may return `{ value }` to replace
 *      or `{ error }` to block the change entirely
 *   4. `setFieldValue(path, finalValue)`
 *
 * When the field has no hooks the function is a zero-overhead pass-through
 * to `setFieldValue` (no promises, no extra allocations).
 *
 * Each call takes the next change generation for `path` from the form store
 * (see `claimPathGeneration`), so a newer typed edit or guarded change on the
 * same path makes an older call's pending hook results stale. The hook loop
 * itself is shared with guarded changes (`./forms/field-change-pipeline`).
 */
export function useFieldChangeHandler(field: Field, path: string) {
  const {
    setFieldValue,
    getFieldValue,
    getFieldValues,
    setFieldError,
    clearFieldError,
    trackFieldChange,
    getPathGeneration,
    claimPathGeneration,
  } = useFormContext()

  // Widget-local token. A call from this widget is current only while it is
  // the widget's newest call AND still holds the path's shared generation.
  // The local half invalidates this widget's own pending work when a newer
  // call starts, when its path changes (a positionally addressed item that
  // moved) and on unmount, without advancing the shared generation, which may
  // by then belong to another writer.
  const localToken = useRef(0)
  const releasePending = useRef<(() => void) | undefined>(undefined)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cleanup must run whenever the path changes, and on unmount
  useEffect(
    () => () => {
      localToken.current++
      releasePending.current?.()
    },
    [path]
  )

  return useCallback(
    (value: any) => {
      releasePending.current?.()
      const local = ++localToken.current
      const invocation = claimPathGeneration(path)
      if (field.readOnly) return
      const current = () => local === localToken.current && invocation === getPathGeneration(path)
      const hooks = getFieldChangeHooks(field)

      // ── fast path: no hooks defined ────────────────────────────
      if (hooks.validateFns.length === 0 && hooks.changeFns.length === 0) {
        setFieldValue(path, value)
        return
      }

      // ── slow path: run async hook pipeline ─────────────────────
      const previousValue = getFieldValue(path)
      const ctx: FieldHookContext = {
        value,
        previousValue,
        data: getFieldValues(),
        path,
        field,
        operation: 'change',
        // Raw store write for cross-field behaviour (e.g. mutual exclusivity
        // across array items). Deliberately does not run the target field's
        // own hooks — see FieldHookContext.setFieldValue.
        setFieldValue: (target, next) => {
          if (current()) setFieldValue(target, next)
        },
      }

      clearFieldError(path)

      // When there are only advisory beforeValidate hooks (no beforeChange that can
      // block or transform the value), commit synchronously so that controlled inputs
      // (e.g. <input value={...}>) receive the updated value before React's next
      // render. Deferring even one microtask tick (via await) causes React to
      // reconcile the stale value prop against the DOM and reset cursor position.
      const hasChangeHooks = hooks.changeFns.length > 0
      if (!hasChangeHooks) {
        setFieldValue(path, value)
      }

      const pending = (async () => {
        const result = await runFieldChangeHooks(hooks, ctx, current)
        // The helper's own last check is one microtask behind this point.
        if (!current()) return
        switch (result.status) {
          case 'stale':
            return
          case 'blocked':
            setFieldError(path, result.message) // block the change
            return
          case 'threw':
            setFieldError(path, result.message)
            return
          case 'ok':
            // Commit the (possibly transformed) value and surface any advisory error.
            if (hasChangeHooks || !Object.is(result.value, value)) {
              setFieldValue(path, result.value)
            }
            if (result.advisoryError) {
              setFieldError(path, result.advisoryError)
            }
        }
      })()
      releasePending.current = trackFieldChange(pending)
    },
    // field reference is stable per render cycle; path is derived from props
    [
      field,
      path,
      setFieldValue,
      getFieldValue,
      getFieldValues,
      setFieldError,
      clearFieldError,
      trackFieldChange,
      getPathGeneration,
      claimPathGeneration,
    ]
  )
}
