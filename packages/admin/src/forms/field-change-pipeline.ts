/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 *
 * The per-field change pipeline shared by the two write paths of the form
 * store:
 *
 * - **Typed edits** (`useFieldChangeHandler`) keep a synchronous signature.
 *   They write straight away when a field has no hooks, write before advisory
 *   hooks resolve, and otherwise write once the hooks finish.
 * - **Guarded changes** (`commitGuardedChange` on the form context) are
 *   asynchronous writes made on the editor's behalf, for example by a form
 *   assistant. They write once, after hooks, and only if nothing newer has
 *   touched the path in the meantime.
 *
 * Both paths take the next generation for a path from the form store before
 * doing anything else; an asynchronous step commits only while its generation
 * is still current, so the newest action on a path wins. The hook loop below
 * is the single implementation of hook order and hook error handling for both.
 */

import type {
  Field,
  FieldBeforeChangeFn,
  FieldBeforeChangeResult,
  FieldBeforeValidateFn,
  FieldHookContext,
} from '@byline/core'
import { normalizeHooks, parseInstancePath } from '@byline/core'

/** What a guarded change actually did. */
export type FieldChangeOutcome =
  | { status: 'committed'; value: unknown }
  | { status: 'blocked'; message: string }
  | { status: 'superseded' }
  | {
      status: 'skipped'
      reason: 'stale' | 'missing' | 'read-only' | 'not-writable' | 'cancelled' | 'saving'
      message?: string
    }

/**
 * What the caller saw when it decided to make a guarded change: the path's
 * generation and live value at capture time.
 */
export interface FieldChangeGuard {
  generation: number
  value: unknown
}

export interface GuardedChangeOptions {
  guard: FieldChangeGuard
  signal?: AbortSignal
  /**
   * Flush any input the mounted control for this path is still holding. A
   * flushed edit is a typed edit and takes a newer generation, so the guarded
   * change is then superseded. Flushing nothing must take no generation.
   */
  settleInput?: (path: string) => void | Promise<void>
  /** Whether the mounted control for this path accepts a write right now. */
  writable?: (path: string) => { ok: true } | { ok: false; reason: string }
}

/** Result of one run of a field's change hooks. */
type FieldHookRunResult =
  /** A newer action took the path (or the caller's run was cancelled) while hooks ran. */
  | { status: 'stale' }
  /** A `beforeChange` hook refused the value. */
  | { status: 'blocked'; message: string }
  /** Hooks finished. `value` is the value to commit, after any transforms. */
  | { status: 'ok'; value: unknown; advisoryError?: string }
  /** A hook threw. */
  | { status: 'threw'; message: string }

interface FieldChangeHooks {
  validateFns: FieldBeforeValidateFn[]
  changeFns: FieldBeforeChangeFn[]
}

export function getFieldChangeHooks(field: Field): FieldChangeHooks {
  return {
    validateFns: normalizeHooks(field.hooks?.beforeValidate),
    changeFns: normalizeHooks(field.hooks?.beforeChange),
  }
}

/**
 * Run `beforeValidate` (advisory: an error never blocks, a returned value
 * replaces) and then `beforeChange` (an error blocks, a returned value
 * replaces) against `ctx`. `current()` is checked after every hook and again
 * at the end; once it returns false the run reports `stale` and the caller
 * writes nothing. `ctx.value` is updated as hooks transform it, so later
 * hooks see earlier transforms.
 *
 * The caller decides what to write and when: a typed edit may already have
 * written before this resolves, a guarded change writes only afterwards.
 */
export async function runFieldChangeHooks(
  hooks: FieldChangeHooks,
  ctx: FieldHookContext,
  current: () => boolean
): Promise<FieldHookRunResult> {
  try {
    // 1. beforeValidate (advisory — the value is never blocked)
    let advisoryError: string | undefined
    for (const fn of hooks.validateFns) {
      const result = (await fn(ctx)) as FieldBeforeChangeResult | undefined
      if (!current()) return { status: 'stale' }
      if (result?.error) {
        advisoryError = result.error
      }
      if (result?.value !== undefined) {
        ctx.value = result.value
      }
    }

    // 2. beforeChange
    for (const fn of hooks.changeFns) {
      const result = (await fn(ctx)) as FieldBeforeChangeResult | undefined
      if (!current()) return { status: 'stale' }
      if (result?.error) {
        return { status: 'blocked', message: result.error }
      }
      if (result?.value !== undefined) {
        ctx.value = result.value
      }
    }

    if (!current()) return { status: 'stale' }
    return { status: 'ok', value: ctx.value, advisoryError }
  } catch (err) {
    if (!current()) return { status: 'stale' }
    // Surface unexpected hook errors as field errors rather than crashing
    const message = err instanceof Error ? err.message : 'Unexpected hook error'
    return { status: 'threw', message }
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value == null || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * Structural equality for JSON-like form values (primitives, arrays, plain
 * objects). Object key order is ignored, and a key holding `undefined` is
 * treated as absent, as it would be after a JSON round trip. Rich-text values
 * are large nested objects, so this is a real deep walk rather than a
 * comparison of serialised strings.
 */
export function formValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!formValuesEqual(a[i], b[i])) return false
    }
    return true
  }
  if (isPlainObject(a)) {
    if (!isPlainObject(b)) return false
    const aKeys = Object.keys(a).filter((key) => a[key] !== undefined)
    const bKeys = Object.keys(b).filter((key) => b[key] !== undefined)
    if (aKeys.length !== bKeys.length) return false
    for (const key of aKeys) {
      if (!Object.hasOwn(b, key) || !formValuesEqual(a[key], b[key])) return false
    }
    return true
  }
  return false
}

/**
 * Whether every array or block item a path passes through still exists. The
 * leaf value itself may be absent (an empty optional field); a missing item
 * selector (`[id=…]` or `[n]`) is not.
 */
export function pathResolves(values: unknown, path: string): boolean {
  const parsed = parseInstancePath(path)
  if (!parsed.ok || parsed.segments.length === 0) return false

  let current: any = values
  for (const segment of parsed.segments) {
    if (segment.kind === 'field') {
      current = current?.[segment.name]
    } else if (segment.kind === 'index') {
      if (!Array.isArray(current) || current[segment.index] == null) return false
      current = current[segment.index]
    } else if (segment.kind === 'id') {
      if (!Array.isArray(current)) return false
      const item = current.find(
        (candidate) =>
          candidate != null && typeof candidate === 'object' && candidate._id === segment.id
      )
      if (item == null) return false
      current = item
    } else {
      return false
    }
  }
  return true
}

const fieldIsReadOnly = (field: Field): boolean =>
  // Counter values are allocator-assigned; the field renderer always renders
  // them read-only, so a guarded change treats them the same way.
  Boolean(field.readOnly) || field.type === 'counter'

/**
 * Whether the field at `path`, or any field above it, is read-only.
 *
 * `leaf` is always checked. When the form's field definitions are known,
 * the instance path is walked through them as well: groups and arrays descend
 * into their fields, and a block item descends into the fields of the block
 * type named by the live item's `_type`. A path the definitions do not
 * describe falls back to the leaf check alone.
 */
export function isPathReadOnly(
  definitions: readonly Field[] | undefined,
  values: unknown,
  leaf: Field,
  path: string
): boolean {
  if (fieldIsReadOnly(leaf)) return true
  if (definitions == null) return false

  const parsed = parseInstancePath(path)
  if (!parsed.ok) return false

  let candidates: readonly Field[] | undefined = definitions
  let container: Field | undefined
  let value: any = values
  for (const segment of parsed.segments) {
    if (segment.kind === 'field') {
      const field: Field | undefined = candidates?.find((c) => c.name === segment.name)
      if (field == null) return false
      if (fieldIsReadOnly(field)) return true
      value = value?.[segment.name]
      container = field
      candidates = field.type === 'group' || field.type === 'array' ? field.fields : undefined
      continue
    }

    if (segment.kind === 'index' || segment.kind === 'id') {
      const item = Array.isArray(value)
        ? segment.kind === 'index'
          ? value[segment.index]
          : value.find(
              (candidate) =>
                candidate != null && typeof candidate === 'object' && candidate._id === segment.id
            )
        : undefined
      value = item
      if (container?.type === 'blocks') {
        const blockType = item != null && typeof item === 'object' ? item._type : undefined
        candidates = container.blocks.find((block) => block.blockType === blockType)?.fields
      }
      // An array keeps its item fields as candidates; anything else has none.
      continue
    }

    return false
  }
  return false
}
