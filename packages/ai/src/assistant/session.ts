/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { useFormContext } from '@byline/admin/react'
import { type CollectionDefinition, type Field, parseInstancePath } from '@byline/core'

import { listAiAssistTargets } from '../assist/targets'
import type {
  AiAssistDiscovery,
  AiAssistEvent,
  AiAssistMode,
  AiAssistModelChoice,
  AiAssistPreset,
  AiAssistRequest,
  AiAssistTarget,
  AiAssistTransport,
} from '../assist/types'

/**
 * The assistant's session for one form: it sends requests, applies results
 * to the form through the guarded change pipeline, and keeps the list of
 * changes it has made so they can be reverted. A plain store with no React;
 * read it with `useSyncExternalStore`.
 *
 * A run is one request. The change list belongs to the form instance and
 * outlives runs. Row `code` values are stable identifiers the interface
 * translates; `message` carries text that came from a field hook, the server
 * or an editor, when there is any.
 */

type FormContextValue = ReturnType<typeof useFormContext>

/** The part of the form store the session uses. */
export type AiAssistantForm = Pick<
  FormContextValue,
  | 'getFieldValues'
  | 'getFieldValue'
  | 'getPathGeneration'
  | 'commitGuardedChange'
  | 'flushMountedFields'
  | 'flushField'
  | 'waitForFieldChanges'
  | 'getFieldWritable'
  | 'resolveRichTextEditor'
  | 'isSaving'
  | 'subscribeSaving'
>

export type FieldRunStatus = 'queued' | 'running' | 'done' | 'skipped' | 'failed'

/**
 * Why a row was skipped or failed, when the session decided it. A row that
 * the server skipped or failed carries the server's failure code instead.
 */
export type FieldRunCode =
  | 'not-a-target'
  | 'not-writable'
  | 'changed'
  | 'removed'
  | 'read-only'
  | 'superseded'
  | 'blocked'
  | 'no-editor-capability'
  | 'not-adaptable'
  | 'stopped'
  | 'stopped-saving'
  | 'request-failed'
  | 'incomplete'

export interface FieldRunRow {
  path: string
  label: string
  status: FieldRunStatus
  code?: FieldRunCode | string
  message?: string
}

export interface ChangeRow {
  path: string
  label: string
  /** The value before the assistant first wrote to this path. */
  previous: unknown
  /** The value the assistant last committed, after any hook transform. */
  committed: unknown
}

export type AiAssistantNotice = 'context-truncated' | 'rich-text-not-in-context'

export interface AiAssistantSnapshot {
  discovery: AiAssistDiscovery | null
  /** The model a run uses when none is passed: the stored choice or the default. */
  model: AiAssistModelChoice | null
  running: boolean
  /** Rolling stream text of one unit, at most the last 200 characters. */
  preview: string
  /** The first field of the unit `preview` belongs to. */
  previewPath?: string
  /** The current or last run. */
  rows: FieldRunRow[]
  /** Lives for the form instance. */
  changes: ChangeRow[]
  notices: AiAssistantNotice[]
  /** A whole-request failure of the current or last run. */
  error?: string
}

export interface AiAssistantRunInput {
  mode: AiAssistMode
  preset?: AiAssistPreset
  instruction: string
  targets: string[]
  model?: AiAssistModelChoice
}

export type AiAssistantRevertResult = 'reverted' | 'needs-confirmation' | 'skipped'

export interface AiAssistantSession {
  subscribe(listener: () => void): () => void
  getSnapshot(): AiAssistantSnapshot
  /** The fields the assistant may target now, from the definition and live values. */
  listTargets(): AiAssistTarget[]
  /** Remembers the editor's model choice for later runs and visits. */
  setModel(choice: AiAssistModelChoice): void
  run(input: AiAssistantRunInput): Promise<void>
  stop(): void
  revert(path: string, options?: { discardLaterEdits?: boolean }): Promise<AiAssistantRevertResult>
  revertAll(): Promise<{ reverted: string[]; needsConfirmation: string[]; skipped: string[] }>
  /** Successful save: clears the change list and discards in-flight runs. */
  notifySaved(): void
  /** Form, document or locale change, or unmount. The session is unusable afterwards. */
  dispose(): void
}

export const AI_ASSISTANT_MODEL_STORAGE_KEY = 'byline:ai-assistant:model'
/** The error a run reports when its request failed without a message from the server. */
export const AI_ASSISTANT_REQUEST_FAILED = 'The AI request failed.'
const PREVIEW_CHARS = 200
const PREVIEW_INTERVAL_MS = 150

interface Capture {
  target: AiAssistTarget
  field: Field
  generation: number
  value: unknown
}

interface Unit {
  paths: string[]
  text: string
}

interface Run {
  mode: AiAssistMode
  abort: AbortController
  /** Set by stop: later events of this run are ignored. */
  stopped: boolean
  captures: Map<string, Capture>
  /** Units that have started and still have a path without an outcome. */
  units: Map<number, Unit>
  /** Paths whose outcome has arrived or is being applied: one outcome per path. */
  claimed: Set<string>
  /** Paths whose outcome is final; a unit with none left has finished. */
  settled: Set<string>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]))
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && deepEqual(a[key], b[key]))
    )
  }
  return false
}

const copy = <T>(value: T): T => (value === undefined ? value : structuredClone(value))

/** The field definition a form instance path leads to. */
function fieldAt(
  definition: CollectionDefinition,
  values: Record<string, unknown>,
  path: string
): Field | undefined {
  const parsed = parseInstancePath(path)
  if (!parsed.ok) return undefined
  let candidates: readonly Field[] | undefined = definition.fields
  let container: Field | undefined
  let leaf: Field | undefined
  let cursor: unknown = values
  for (const segment of parsed.segments) {
    if (segment.kind === 'field') {
      const field: Field | undefined = candidates?.find((c) => c.name === segment.name)
      if (!field) return undefined
      cursor = isRecord(cursor) ? cursor[segment.name] : undefined
      container = field
      leaf = field
      candidates = field.type === 'group' || field.type === 'array' ? field.fields : undefined
      continue
    }
    const item: unknown = !Array.isArray(cursor)
      ? undefined
      : segment.kind === 'id'
        ? cursor.find((candidate) => isRecord(candidate) && candidate._id === segment.id)
        : segment.kind === 'index'
          ? cursor[segment.index]
          : undefined
    if (!isRecord(item)) return undefined
    cursor = item
    leaf = undefined
    if (container?.type === 'blocks') {
      candidates = container.blocks.find((block) => block.blockType === item._type)?.fields
    }
  }
  return leaf
}

function readStoredModel(): AiAssistModelChoice | null {
  try {
    const raw = globalThis.localStorage?.getItem(AI_ASSISTANT_MODEL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AiAssistModelChoice> | null
    return parsed && typeof parsed.provider === 'string' && typeof parsed.model === 'string'
      ? { provider: parsed.provider, model: parsed.model }
      : null
  } catch {
    return null
  }
}

function storeModel(choice: AiAssistModelChoice): void {
  try {
    globalThis.localStorage?.setItem(
      AI_ASSISTANT_MODEL_STORAGE_KEY,
      JSON.stringify({ provider: choice.provider, model: choice.model })
    )
  } catch {
    // Storage may be unavailable or full; the choice then lasts for the session only.
  }
}

/** The stored choice when discovery still allows it, otherwise the default. */
function resolveModel(
  discovery: AiAssistDiscovery,
  stored: AiAssistModelChoice | null
): AiAssistModelChoice | null {
  const allowed = (choice: AiAssistModelChoice | null) =>
    choice != null &&
    discovery.models.some(
      (option) => option.provider === choice.provider && option.model === choice.model
    )
  if (allowed(stored)) return stored
  return discovery.defaultModel
}

export function createAiAssistantSession(deps: {
  form: AiAssistantForm
  definition: CollectionDefinition
  collectionPath: string
  documentId: string | null
  locale: string
  transport: AiAssistTransport
}): AiAssistantSession {
  const { form, definition, transport } = deps
  const listeners = new Set<() => void>()
  let snapshot: AiAssistantSnapshot = {
    discovery: null,
    model: null,
    running: false,
    preview: '',
    rows: [],
    changes: [],
    notices: [],
  }
  let disposed = false
  /** Bumped by `notifySaved` and `dispose`: nothing started before it may write or record. */
  let formEpoch = 0
  /** Aborted at the same moment, so a revert still in a hook cannot write afterwards. */
  let formAbort = new AbortController()
  let active: Run | null = null
  /** The run whose rows the snapshot shows. */
  let shown: Run | null = null
  const changes = new Map<string, ChangeRow>()
  let previewTimer: ReturnType<typeof setTimeout> | null = null

  const publish = (next: Partial<AiAssistantSnapshot>) => {
    if (disposed) return
    snapshot = { ...snapshot, ...next }
    for (const listener of [...listeners]) listener()
  }

  const publishChanges = () => publish({ changes: [...changes.values()] })

  const setRow = (run: Run, path: string, next: Partial<FieldRunRow>) => {
    if (shown !== run) return
    publish({
      rows: snapshot.rows.map((row) => {
        if (row.path !== path) return row
        const merged = { ...row, ...next }
        // A new status replaces the earlier reason instead of adding to it.
        if (next.status && !('code' in next)) delete merged.code
        if (next.status && !('message' in next)) delete merged.message
        return merged
      }),
    })
  }

  const unfinished = (row: FieldRunRow) => row.status === 'queued' || row.status === 'running'

  const failUnfinished = (run: Run, code: FieldRunCode, message?: string) => {
    if (shown !== run) return
    publish({
      rows: snapshot.rows.map((row) =>
        unfinished(row)
          ? {
              path: row.path,
              label: row.label,
              status: 'failed',
              code,
              ...(message ? { message } : {}),
            }
          : row
      ),
    })
  }

  // ── preview ──────────────────────────────────────────────────────────────

  /** The lowest-numbered unit that has started and not finished. */
  const previewUnit = (run: Run): Unit | undefined => {
    let lowest: number | undefined
    for (const unit of run.units.keys()) if (lowest === undefined || unit < lowest) lowest = unit
    return lowest === undefined ? undefined : run.units.get(lowest)
  }

  const flushPreview = () => {
    if (previewTimer != null) clearTimeout(previewTimer)
    previewTimer = null
    const unit = active ? previewUnit(active) : undefined
    const preview = unit ? unit.text : ''
    const previewPath = unit?.paths[0]
    if (preview === snapshot.preview && previewPath === snapshot.previewPath) return
    publish({ preview, previewPath })
  }

  const schedulePreview = () => {
    if (previewTimer != null) return
    previewTimer = setTimeout(flushPreview, PREVIEW_INTERVAL_MS)
  }

  /** Marks a path as having its outcome; a unit with none left has finished. */
  const settle = (run: Run, path: string) => {
    run.settled.add(path)
    for (const [number, unit] of run.units) {
      if (unit.paths.every((unitPath) => run.settled.has(unitPath))) {
        run.units.delete(number)
        // The window resets to the next running unit at once.
        if (active === run) flushPreview()
      }
    }
  }

  // ── stopping ─────────────────────────────────────────────────────────────

  const stopRun = (code: 'stopped' | 'stopped-saving') => {
    const run = active
    if (!run) return
    run.stopped = true
    run.abort.abort()
    active = null
    failUnfinished(run, code)
    if (previewTimer != null) clearTimeout(previewTimer)
    previewTimer = null
    publish({ running: false, preview: '', previewPath: undefined })
  }

  // A save that begins mid-run stops the run, as the Stop button does.
  const unsubscribeSaving = form.subscribeSaving((saving) => {
    if (saving) stopRun('stopped-saving')
  })

  // ── applying a result ────────────────────────────────────────────────────

  const recordCommit = (capture: Capture, committed: unknown) => {
    const { path, label } = capture.target
    const existing = changes.get(path)
    changes.set(path, {
      path,
      label,
      // The first write in this change list fixes what revert returns to.
      previous: existing ? existing.previous : capture.value,
      committed: copy(committed),
    })
    publishChanges()
  }

  const applyResult = async (run: Run, epoch: number, path: string, value: unknown) => {
    // A result is accepted only for a path this run asked for, and once.
    // The path is reserved before the first await, so a second event for it
    // cannot start while this one is still flushing, adapting or in a hook.
    const capture = run.captures.get(path)
    if (!capture || run.claimed.has(path)) return
    run.claimed.add(path)
    const live = () => !run.stopped && epoch === formEpoch
    const skip = (code: FieldRunCode, message?: string) => {
      setRow(run, path, { status: 'skipped', code, ...(message ? { message } : {}) })
      settle(run, path)
    }

    await form.flushField(path)
    if (!live()) return
    const writable = form.getFieldWritable(path)
    if (!writable.ok) return skip('not-writable', writable.reason)

    let proposed = value
    if (capture.target.fieldType === 'richText' && run.mode === 'create') {
      // Generated rich text may hold node types this field's editor does not
      // accept. The editor that renders the field shapes or refuses it.
      const resolved = form.resolveRichTextEditor(path)
      const adapt = resolved?.editor.adaptGeneratedValue
      if (!resolved || !adapt) return skip('no-editor-capability')
      let adapted: Awaited<ReturnType<typeof adapt>>
      try {
        adapted = await adapt(value, {
          collectionPath: deps.collectionPath,
          fieldPath: path,
          field: resolved.field,
          ...(resolved.fieldAdmin ? { fieldAdmin: resolved.fieldAdmin } : {}),
        })
      } catch {
        adapted = { status: 'refused', reason: 'editor-not-measurable' }
      }
      if (!live()) return
      if (adapted.status === 'refused') return skip('not-adaptable', adapted.reason)
      proposed = adapted.value
    }

    const outcome = await form.commitGuardedChange(capture.field, path, proposed, {
      guard: { generation: capture.generation, value: capture.value },
      signal: run.abort.signal,
      settleInput: form.flushField,
      writable: form.getFieldWritable,
    })
    // The form this run belonged to is gone: nothing to record or show.
    if (epoch !== formEpoch) return

    switch (outcome.status) {
      case 'committed':
        // Recorded even if the run was stopped while the write was landing,
        // so the change list always matches the store.
        recordCommit(capture, outcome.value)
        setRow(run, path, { status: 'done' })
        break
      case 'blocked':
        if (run.stopped) return
        setRow(run, path, { status: 'failed', code: 'blocked', message: outcome.message })
        break
      case 'superseded':
        if (run.stopped) return
        setRow(run, path, { status: 'skipped', code: 'superseded' })
        break
      case 'skipped': {
        if (outcome.reason === 'saving') {
          setRow(run, path, { status: 'failed', code: 'stopped-saving' })
          break
        }
        if (run.stopped) return
        const code: FieldRunCode =
          outcome.reason === 'stale'
            ? 'changed'
            : outcome.reason === 'missing'
              ? 'removed'
              : outcome.reason === 'cancelled'
                ? 'stopped'
                : outcome.reason
        setRow(run, path, {
          status: outcome.reason === 'cancelled' ? 'failed' : 'skipped',
          code,
          ...(outcome.message ? { message: outcome.message } : {}),
        })
      }
    }
    settle(run, path)
  }

  // ── a run ────────────────────────────────────────────────────────────────

  const handle = (run: Run, epoch: number, event: AiAssistEvent, pending: Promise<void>[]) => {
    switch (event.type) {
      case 'context': {
        const notices: AiAssistantNotice[] = []
        if (event.truncated) notices.push('context-truncated')
        if (!event.richTextIncluded) notices.push('rich-text-not-in-context')
        publish({ notices })
        return
      }
      case 'unit.start': {
        const paths = event.paths.filter((path) => run.captures.has(path))
        run.units.set(event.unit, { paths, text: '' })
        if (shown === run) {
          publish({
            rows: snapshot.rows.map((row) =>
              paths.includes(row.path) && row.status === 'queued'
                ? { ...row, status: 'running' }
                : row
            ),
          })
        }
        schedulePreview()
        return
      }
      case 'delta': {
        const unit = run.units.get(event.unit)
        if (!unit) return
        unit.text = (unit.text + event.text).slice(-PREVIEW_CHARS)
        if (previewUnit(run) === unit) schedulePreview()
        return
      }
      case 'result':
        pending.push(applyResult(run, epoch, event.path, event.value))
        return
      case 'skipped':
      case 'failed':
        if (!run.captures.has(event.path) || run.claimed.has(event.path)) return
        run.claimed.add(event.path)
        setRow(run, event.path, { status: event.type, code: event.code, message: event.message })
        settle(run, event.path)
        return
      case 'error':
        publish({ error: event.message })
        return
      case 'done':
        return
    }
  }

  const run = async (input: AiAssistantRunInput): Promise<void> => {
    if (disposed || active) return
    const epoch = formEpoch
    const current: Run = {
      mode: input.mode,
      abort: new AbortController(),
      stopped: false,
      captures: new Map(),
      units: new Map(),
      claimed: new Set(),
      settled: new Set(),
    }
    active = current
    shown = current
    publish({
      running: true,
      rows: [],
      notices: [],
      error: undefined,
      preview: '',
      previewPath: undefined,
    })
    const live = () => !current.stopped && epoch === formEpoch

    try {
      // The request reads the whole document, so every mounted field's
      // pending edit is flushed, not only the targets'. This also waits for
      // field-hook work to settle.
      await form.flushMountedFields()
      if (!live()) return

      const liveValues = form.getFieldValues()
      const eligible = new Map(
        listAiAssistTargets(definition, liveValues).map((target) => [target.path, target])
      )
      const saving = form.isSaving()
      const rows: FieldRunRow[] = []
      for (const path of new Set(input.targets)) {
        const target = eligible.get(path)
        const field = target ? fieldAt(definition, liveValues, path) : undefined
        if (!target || !field) {
          rows.push({ path, label: target?.label ?? path, status: 'skipped', code: 'not-a-target' })
          continue
        }
        if (saving) {
          rows.push({ path, label: target.label, status: 'failed', code: 'stopped-saving' })
          continue
        }
        const writable = form.getFieldWritable(path)
        if (!writable.ok) {
          rows.push({
            path,
            label: target.label,
            status: 'skipped',
            code: 'not-writable',
            message: writable.reason,
          })
          continue
        }
        current.captures.set(path, {
          target,
          field,
          generation: form.getPathGeneration(path),
          value: copy(form.getFieldValue(path)),
        })
        rows.push({ path, label: target.label, status: 'queued' })
      }
      publish({ rows })
      // With nothing eligible no request is sent.
      if (current.captures.size === 0) return

      const model = input.model ?? snapshot.model ?? undefined
      const request: AiAssistRequest = {
        collectionPath: deps.collectionPath,
        documentId: deps.documentId,
        locale: deps.locale,
        mode: input.mode,
        instruction: input.instruction,
        ...(input.preset ? { preset: input.preset } : {}),
        targets: [...current.captures.keys()],
        // A JSON copy: what is sent is fixed at this moment, and anything
        // that is not JSON (a pending upload's file) is not sent.
        values: JSON.parse(JSON.stringify(liveValues)) as Record<string, unknown>,
        ...(model ? { model } : {}),
      }

      const pending: Promise<void>[] = []
      try {
        for await (const event of transport.run(request, current.abort.signal)) {
          if (!live()) break
          handle(current, epoch, event, pending)
        }
      } catch {
        if (live()) publish({ error: AI_ASSISTANT_REQUEST_FAILED })
      }
      await Promise.all(pending)
    } finally {
      if (active === current) {
        active = null
        if (epoch === formEpoch) {
          // A row with no outcome when the stream ended did not complete.
          failUnfinished(current, snapshot.error ? 'request-failed' : 'incomplete')
          if (previewTimer != null) clearTimeout(previewTimer)
          previewTimer = null
          publish({ running: false, preview: '', previewPath: undefined })
        }
      }
    }
  }

  // ── revert ───────────────────────────────────────────────────────────────

  const revert = async (
    path: string,
    options?: { discardLaterEdits?: boolean }
  ): Promise<AiAssistantRevertResult> => {
    if (disposed) return 'skipped'
    const epoch = formEpoch
    const row = changes.get(path)
    if (!row) return 'skipped'
    const { signal } = formAbort
    // A confirmed revert discards the edits the editor could see when they
    // confirmed, and no others. Its guard is therefore captured here, before
    // anything is awaited: an edit made after this point changes the path's
    // generation or value and the revert is skipped.
    const confirmed = options?.discardLaterEdits
      ? { generation: form.getPathGeneration(path), value: copy(form.getFieldValue(path)) }
      : null

    // Typing still held by the mounted field counts as a later edit. Flushing
    // it can start a field hook that has not written yet, so that work is
    // awaited too before the live value is read. This wait is made here, not
    // inside the guarded change, which must never wait for itself.
    await form.flushField(path)
    await form.waitForFieldChanges()
    if (epoch !== formEpoch || changes.get(path) !== row) return 'skipped'

    let guard = confirmed
    if (!guard) {
      // Unconfirmed: compare the settled value with what the assistant wrote.
      const liveValue = copy(form.getFieldValue(path))
      if (!deepEqual(liveValue, row.committed)) return 'needs-confirmation'
      guard = { generation: form.getPathGeneration(path), value: liveValue }
    }
    const field = fieldAt(definition, form.getFieldValues(), path)
    if (!field) return 'skipped'
    const outcome = await form.commitGuardedChange(field, path, copy(row.previous), {
      guard,
      // Ends with the form: a revert still in a hook when the form is saved
      // or left writes nothing.
      signal,
      settleInput: form.flushField,
      writable: form.getFieldWritable,
    })
    if (epoch !== formEpoch) return 'skipped'
    if (outcome.status !== 'committed') return 'skipped'
    if (changes.get(path) === row) {
      changes.delete(path)
      publishChanges()
    }
    return 'reverted'
  }

  const revertAll = async () => {
    const result = {
      reverted: [] as string[],
      needsConfirmation: [] as string[],
      skipped: [] as string[],
    }
    // One path at a time; a row edited since is reported, never overwritten.
    const epoch = formEpoch
    for (const path of [...changes.keys()]) {
      // The form was saved or left meanwhile: the remaining rows are not this form's.
      if (disposed || epoch !== formEpoch) {
        result.skipped.push(path)
        continue
      }
      const outcome = await revert(path)
      if (outcome === 'reverted') result.reverted.push(path)
      else if (outcome === 'needs-confirmation') result.needsConfirmation.push(path)
      else result.skipped.push(path)
    }
    return result
  }

  // ── lifecycle ────────────────────────────────────────────────────────────

  const endForm = () => {
    formEpoch++
    formAbort.abort()
    formAbort = new AbortController()
    const running = active
    if (running) {
      running.stopped = true
      running.abort.abort()
      active = null
    }
    shown = null
    if (previewTimer != null) clearTimeout(previewTimer)
    previewTimer = null
    changes.clear()
  }

  void transport
    .discover({ collectionPath: deps.collectionPath, documentId: deps.documentId })
    .catch((): AiAssistDiscovery => ({ enabled: false, models: [], defaultModel: null }))
    .then((discovery) => {
      publish({ discovery, model: resolveModel(discovery, readStoredModel()) })
    })

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,
    listTargets: () => listAiAssistTargets(definition, form.getFieldValues()),
    setModel(choice) {
      const model = { provider: choice.provider, model: choice.model }
      storeModel(model)
      publish({ model })
    },
    run,
    stop: () => stopRun('stopped'),
    revert,
    revertAll,
    notifySaved() {
      if (disposed) return
      endForm()
      publish({
        running: false,
        rows: [],
        changes: [],
        notices: [],
        error: undefined,
        preview: '',
        previewPath: undefined,
      })
    },
    dispose() {
      if (disposed) return
      endForm()
      unsubscribeSaving()
      disposed = true
      listeners.clear()
    },
  }
}
