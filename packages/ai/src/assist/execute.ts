/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { CollectionDefinition, RichTextToMarkdownFn } from '@byline/core'

import { buildAiAssistContext, renderRichTextForPrompt } from './context'
import { type AiAssistPolicy, AiAssistRefusal, resolveAiAssistModelChoice } from './policy'
import { type AiAssistProvider, type AiAssistUsage, getAiAssistProvider } from './provider'
import {
  applyTextEdits,
  assertExactCoverage,
  chunkTextNodes,
  extractTextNodes,
  TextEditError,
  type TextNodeRef,
} from './text-nodes'
import {
  type AiAssistEvent,
  type AiAssistFailureCode,
  type AiAssistModelChoice,
  type AiAssistRequest,
  aiAssistRequestSchema,
} from './types'
import {
  checkPlainBatch,
  checkPlainValue,
  type ResolvedTarget,
  resolveRequestTargets,
} from './validate'
import type { Provider } from '../@types'

/**
 * Server-only executor for the document assistant. One unit per rich-text
 * target and one batch unit for all plain targets, run with limited
 * concurrency. A failure affects only its own unit's paths.
 *
 * Event order: `context` first, then any paths skipped before dispatch, then
 * unit events, then `done`. Within a unit, `unit.start` precedes its deltas
 * and its `result`, `skipped` and `failed` events; events of different units
 * may interleave. A whole-request refusal is a single `error` event.
 */

type Limits = {
  concurrency: number
  contextChars: number
  targetChars: number
  chunk: { maxNodes: number; maxChars: number; hardMaxChars: number }
}

export interface RunAiAssistDeps {
  definition: CollectionDefinition
  policy: AiAssistPolicy
  apiKeys: Partial<Record<Provider, string>>
  richTextToMarkdown?: RichTextToMarkdownFn
  /**
   * `info` records each run. `error` records the cause of a provider or
   * unexpected failure, which the event stream never carries; without it the
   * cause goes to `info`.
   */
  logger: {
    info(fields: Record<string, unknown>, message: string): void
    error?(fields: Record<string, unknown>, message: string): void
  }
  signal?: AbortSignal
  /** Injected in tests. */
  getProvider?: typeof getAiAssistProvider
  limits?: Limits
}

/**
 * Chunk sizes keep one chunk's edited output well inside a provider's output
 * token limit (16,000 for Anthropic), including translation into scripts
 * that need more tokens per character.
 */
const DEFAULT_LIMITS: Limits = {
  concurrency: 3,
  contextChars: 60_000,
  targetChars: 12_000,
  chunk: { maxNodes: 150, maxChars: 6_000, hardMaxChars: 24_000 },
}

const MESSAGES: Record<AiAssistFailureCode, string> = {
  'invalid-value': 'The model returned an empty or non-text value.',
  'too-long': 'The generated value is longer than this field allows.',
  'empty-source': 'The field is empty, so there is nothing to modify.',
  'no-text': 'The field has no text to modify.',
  coverage: "The model response did not cover this field's text exactly.",
  'too-large': 'A paragraph in this field is too large to process.',
  'generation-failed': 'The content could not be generated.',
  'provider-error': 'The AI provider request failed.',
  aborted: 'The request was cancelled.',
}

// ---------------------------------------------------------------------------
// Event queue and unit pool
// ---------------------------------------------------------------------------

/**
 * Units push events as they happen; the generator drains them in arrival
 * order. Each unit pushes its own events in sequence, so a unit's events are
 * never reordered or dropped.
 */
class EventQueue {
  private items: AiAssistEvent[] = []
  private wake: (() => void) | null = null
  private closed = false
  private discarded = false

  push(event: AiAssistEvent): void {
    if (this.discarded) return
    this.items.push(event)
    this.notify()
  }

  close(): void {
    this.closed = true
    this.notify()
  }

  /** The reader has gone: drop what is queued and ignore anything further. */
  discard(): void {
    this.discarded = true
    this.items = []
    this.close()
  }

  async *drain(): AsyncGenerator<AiAssistEvent> {
    while (true) {
      const next = this.items.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      if (this.closed) return
      await new Promise<void>((resolve) => {
        this.wake = resolve
      })
    }
  }

  private notify(): void {
    const wake = this.wake
    this.wake = null
    wake?.()
  }
}

/** Runs tasks in order with at most `concurrency` in flight. */
async function runPool(tasks: Array<() => Promise<void>>, concurrency: number): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++]
      if (task) await task()
    }
  }
  const width = Math.max(1, Math.min(Math.floor(concurrency), tasks.length))
  await Promise.all(Array.from({ length: width }, worker))
}

// ---------------------------------------------------------------------------
// Run state and error classification
// ---------------------------------------------------------------------------

interface RunState {
  mode: AiAssistRequest['mode']
  instruction: string
  context: string
  provider: AiAssistProvider
  apiKey: string
  model: string
  signal?: AbortSignal
  limits: Limits
  aliases: Map<string, string>
  usage: AiAssistUsage
  emit: (event: AiAssistEvent) => void
  /** Records a failure's cause in the server log. */
  logFailure: (fields: Record<string, unknown>) => void
}

class ProviderFailure extends Error {
  constructor(cause: unknown) {
    super('Provider call failed', { cause })
    this.name = 'ProviderFailure'
  }
}

class Aborted extends Error {
  constructor() {
    super('Aborted')
    this.name = 'Aborted'
  }
}

const isAborted = (run: RunState) => run.signal?.aborted === true

function throwIfAborted(run: RunState): void {
  if (isAborted(run)) throw new Aborted()
}

/** Calls the provider, counts usage when it returns, and tags a throw. */
async function callProvider<T extends { usage: AiAssistUsage }>(
  run: RunState,
  fn: () => Promise<T>
): Promise<T> {
  throwIfAborted(run)
  let out: T
  try {
    out = await fn()
  } catch (error) {
    throw new ProviderFailure(error)
  }
  run.usage.inputTokens += out.usage.inputTokens
  run.usage.outputTokens += out.usage.outputTokens
  throwIfAborted(run)
  return out
}

function classify(
  run: RunState,
  error: unknown,
  providerCode: AiAssistFailureCode
): AiAssistFailureCode {
  if (isAborted(run) || error instanceof Aborted) return 'aborted'
  if (error instanceof ProviderFailure) return providerCode
  if (error instanceof TextEditError) {
    if (error.code === 'too-large') return 'too-large'
    if (error.code === 'write') return 'generation-failed'
    return 'coverage'
  }
  return 'generation-failed'
}

/** Identifier-like metadata only: a short token with no spaces or quotes. */
const CAUSE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/

function causeToken(value: unknown): string | undefined {
  return typeof value === 'string' && CAUSE_TOKEN.test(value) ? value : undefined
}

/**
 * What the server log keeps of a thrown value: the error's class name and
 * the status, code and request id a provider SDK error carries, each
 * accepted only in an identifier-like shape. The message is never logged,
 * not even shortened: a provider's message can repeat the API key or the
 * document text it was sent. The error object itself is not logged either,
 * because an SDK error also holds response headers and a response body.
 */
function describeCause(error: unknown): Record<string, unknown> {
  const cause = error instanceof ProviderFailure ? error.cause : error
  if (!(cause instanceof Error)) return { errorName: typeof cause }
  const extra = cause as Error & { status?: unknown; code?: unknown; requestID?: unknown }
  const out: Record<string, unknown> = { errorName: causeToken(cause.name) ?? 'Error' }
  if (typeof extra.status === 'number' && Number.isInteger(extra.status)) {
    if (extra.status >= 100 && extra.status <= 599) out.status = extra.status
  }
  const code = causeToken(extra.code)
  if (code != null) out.errorCode = code
  const requestId = causeToken(extra.requestID)
  if (requestId != null) out.requestId = requestId
  return out
}

/**
 * Logs the cause of a provider or unexpected failure. The `failed` event
 * sent to the editor carries only the code and its fixed message. A
 * cancelled run and a model response that fails its checks are expected
 * outcomes and are not logged.
 */
function logFailure(
  run: RunState,
  scope: UnitScope,
  error: unknown,
  code: AiAssistFailureCode
): void {
  if (code === 'aborted' || error instanceof TextEditError) return
  run.logFailure({ unit: scope.unit, paths: [...scope.pending], code, ...describeCause(error) })
}

/** One unit's view of the run: numbered events and its unfinished paths. */
class UnitScope {
  readonly pending: Set<string>

  constructor(
    private readonly run: RunState,
    readonly unit: number,
    readonly paths: string[]
  ) {
    this.pending = new Set(paths)
  }

  start(): void {
    this.run.emit({ type: 'unit.start', unit: this.unit, paths: this.paths })
  }

  call() {
    return {
      apiKey: this.run.apiKey,
      model: this.run.model,
      signal: this.run.signal,
      onDelta: (text: string) => {
        if (text.length > 0) this.run.emit({ type: 'delta', unit: this.unit, text })
      },
    }
  }

  result(path: string, value: unknown): void {
    if (!this.pending.delete(path)) return
    this.run.emit({ type: 'result', path, value })
  }

  fail(path: string, code: AiAssistFailureCode, message = MESSAGES[code]): void {
    if (!this.pending.delete(path)) return
    this.run.emit({ type: 'failed', path, code, message })
  }

  failRemaining(code: AiAssistFailureCode, message = MESSAGES[code]): void {
    for (const path of [...this.pending]) this.fail(path, code, message)
  }
}

// ---------------------------------------------------------------------------
// Unit runners
// ---------------------------------------------------------------------------

type PlainField = Parameters<AiAssistProvider['writePlainFields']>[1]['fields'][number]

const plainText = (value: unknown) => (typeof value === 'string' ? value : '')

function toPlainField(run: RunState, target: ResolvedTarget): PlainField {
  return {
    alias: run.aliases.get(target.path) as string,
    label: target.label,
    fieldType: target.fieldType as 'text' | 'textArea',
    ...(target.maxLength != null ? { maxLength: target.maxLength } : {}),
    current: plainText(target.value),
  }
}

/**
 * Retries one over-length value alone, stating the overrun. The only place
 * the server adds text to the submitted instruction.
 */
async function retryOverLength(
  scope: UnitScope,
  run: RunState,
  field: PlainField,
  path: string,
  overrun: { length: number; maxLength: number }
): Promise<void> {
  const instruction = `${run.instruction}\n\nThe previous value for this field was ${overrun.length} characters long; the limit is ${overrun.maxLength} characters. Use at most ${overrun.maxLength} characters.`
  let values: Array<{ alias: string; text: unknown }>
  try {
    const res = await callProvider(run, () =>
      run.provider.writePlainFields(scope.call(), {
        mode: run.mode,
        instruction,
        context: run.context,
        fields: [field],
      })
    )
    values = res.values
  } catch (error) {
    const code = classify(run, error, 'provider-error')
    logFailure(run, scope, error, code)
    scope.fail(path, code)
    return
  }
  const batch = checkPlainBatch([field.alias], values)
  if (!batch.ok || !batch.byAlias.has(field.alias)) {
    scope.fail(path, 'coverage')
    return
  }
  const checked = checkPlainValue(batch.byAlias.get(field.alias), field.maxLength)
  if (checked.ok) scope.result(path, checked.text)
  else scope.fail(path, checked.code, checked.message)
}

async function runPlainBatch(
  scope: UnitScope,
  run: RunState,
  targets: ResolvedTarget[]
): Promise<void> {
  scope.start()
  const fields = targets.map((target) => toPlainField(run, target))
  const res = await callProvider(run, () =>
    run.provider.writePlainFields(scope.call(), {
      mode: run.mode,
      instruction: run.instruction,
      context: run.context,
      fields,
    })
  )
  const batch = checkPlainBatch(
    fields.map((field) => field.alias),
    res.values
  )
  if (!batch.ok) {
    scope.failRemaining('coverage', batch.message)
    return
  }
  for (const [index, target] of targets.entries()) {
    const field = fields[index] as PlainField
    if (isAborted(run)) {
      scope.failRemaining('aborted')
      return
    }
    if (!batch.byAlias.has(field.alias)) {
      scope.fail(target.path, 'coverage', 'The model response omitted this field.')
      continue
    }
    const checked = checkPlainValue(batch.byAlias.get(field.alias), target.maxLength)
    if (checked.ok) scope.result(target.path, checked.text)
    else if (checked.code === 'too-long')
      await retryOverLength(scope, run, field, target.path, checked)
    else scope.fail(target.path, checked.code, checked.message)
  }
}

async function runRichModify(
  scope: UnitScope,
  run: RunState,
  target: ResolvedTarget,
  nodes: TextNodeRef[]
): Promise<void> {
  scope.start()
  const chunks = chunkTextNodes(nodes, run.limits.chunk)
  const edits: Array<{ id: number; text: string }> = []
  for (const chunk of chunks) {
    const res = await callProvider(run, () =>
      run.provider.editTextNodes(scope.call(), {
        instruction: run.instruction,
        context: run.context,
        nodes: chunk.nodes.map(({ id, p, text }) => ({ id, p, text })),
      })
    )
    assertExactCoverage(chunk, res.edits)
    edits.push(...res.edits)
  }
  scope.result(target.path, applyTextEdits(target.value, nodes, edits))
}

async function runRichCreate(
  scope: UnitScope,
  run: RunState,
  target: ResolvedTarget
): Promise<void> {
  scope.start()
  const current = target.empty ? '' : renderRichTextForPrompt(target.value, run.limits.targetChars)
  const res = await callProvider(run, () =>
    run.provider.createRichText(scope.call(), {
      instruction: run.instruction,
      context: run.context,
      label: target.label,
      current,
    })
  )
  scope.result(target.path, res.state)
}

interface Unit {
  paths: string[]
  /** The failure code for a provider throw in this unit. */
  providerCode: AiAssistFailureCode
  execute: (scope: UnitScope) => Promise<void>
}

async function runUnit(run: RunState, unit: Unit, number: number): Promise<void> {
  const scope = new UnitScope(run, number, unit.paths)
  if (isAborted(run)) {
    scope.failRemaining('aborted')
    return
  }
  try {
    await unit.execute(scope)
  } catch (error) {
    const code = classify(run, error, unit.providerCode)
    logFailure(run, scope, error, code)
    scope.failRemaining(code)
  } finally {
    scope.failRemaining(isAborted(run) ? 'aborted' : 'generation-failed')
  }
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

type Skip = { path: string; code: AiAssistFailureCode }

function safeTextNodes(value: unknown): TextNodeRef[] {
  try {
    return extractTextNodes(value)
  } catch {
    return []
  }
}

/** Splits targets into units in request order, and skips decided before dispatch. */
function planUnits(run: RunState, targets: ResolvedTarget[]): { units: Unit[]; skips: Skip[] } {
  const units: Unit[] = []
  const skips: Skip[] = []
  const plain: ResolvedTarget[] = []
  const plainPaths: string[] = []

  for (const target of targets) {
    if (target.fieldType !== 'richText') {
      if (run.mode === 'modify' && plainText(target.value).trim() === '') {
        skips.push({ path: target.path, code: 'empty-source' })
        continue
      }
      // The batch unit takes the position of its first target.
      if (plain.length === 0) {
        units.push({
          paths: plainPaths,
          providerCode: 'provider-error',
          execute: (scope) => runPlainBatch(scope, run, plain),
        })
      }
      plain.push(target)
      plainPaths.push(target.path)
      continue
    }
    if (run.mode === 'create') {
      units.push({
        paths: [target.path],
        providerCode: 'generation-failed',
        execute: (scope) => runRichCreate(scope, run, target),
      })
      continue
    }
    const nodes = safeTextNodes(target.value)
    if (nodes.length === 0) {
      skips.push({ path: target.path, code: 'no-text' })
      continue
    }
    units.push({
      paths: [target.path],
      providerCode: 'provider-error',
      execute: (scope) => runRichModify(scope, run, target, nodes),
    })
  }

  return { units, skips }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

type Prepared =
  | { error: string }
  | {
      request: ReturnType<typeof aiAssistRequestSchema.parse>
      targets: ResolvedTarget[]
      choice: AiAssistModelChoice
      apiKey: string
      context: ReturnType<typeof buildAiAssistContext>
      limits: Limits
    }

/** Every whole-request check, in order, before any provider call. */
function prepare(request: AiAssistRequest, deps: RunAiAssistDeps): Prepared {
  const parsed = aiAssistRequestSchema.safeParse(request)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { error: `The request is invalid${issue ? `: ${issue.message}` : '.'}` }
  }
  const resolved = resolveRequestTargets(deps.definition, parsed.data.values, parsed.data.targets)
  if (!resolved.ok) return { error: resolved.message }

  let choice: AiAssistModelChoice
  try {
    choice = resolveAiAssistModelChoice(deps.policy, parsed.data.model)
  } catch (error) {
    if (error instanceof AiAssistRefusal) return { error: error.message }
    throw error
  }
  const apiKey = deps.apiKeys[choice.provider]?.trim()
  if (!apiKey) return { error: 'No API key is configured for the selected AI provider.' }

  const limits: Limits = {
    ...DEFAULT_LIMITS,
    ...deps.limits,
    chunk: { ...DEFAULT_LIMITS.chunk, ...deps.limits?.chunk },
  }
  let context: ReturnType<typeof buildAiAssistContext>
  try {
    context = buildAiAssistContext({
      definition: deps.definition,
      values: parsed.data.values,
      locale: parsed.data.locale,
      richTextToMarkdown: deps.richTextToMarkdown,
      budgetChars: limits.contextChars,
    })
  } catch {
    return { error: 'The document context could not be built.' }
  }
  return { request: parsed.data, targets: resolved.targets, choice, apiKey, context, limits }
}

async function* execute(
  request: AiAssistRequest,
  deps: RunAiAssistDeps
): AsyncGenerator<AiAssistEvent> {
  const prepared = prepare(request, deps)
  if ('error' in prepared) {
    yield { type: 'error', message: prepared.error }
    return
  }

  const counts = { results: 0, skipped: 0, failed: 0 }
  const queue = new EventQueue()
  // The run's own signal: aborted by the caller's signal, and by the consumer
  // closing the iterator early, so an abandoned stream stops paying for work.
  const controller = new AbortController()
  const onCallerAbort = () => controller.abort()
  if (deps.signal?.aborted) controller.abort()
  else deps.signal?.addEventListener('abort', onCallerAbort, { once: true })
  const run: RunState = {
    mode: prepared.request.mode,
    instruction: prepared.request.instruction,
    context: prepared.context.markdown,
    provider: (deps.getProvider ?? getAiAssistProvider)(prepared.choice.provider),
    apiKey: prepared.apiKey,
    model: prepared.choice.model,
    signal: controller.signal,
    limits: prepared.limits,
    aliases: new Map(prepared.targets.map((target, index) => [target.path, `f${index + 1}`])),
    usage: { inputTokens: 0, outputTokens: 0 },
    emit: (event) => {
      if (event.type === 'result') counts.results++
      else if (event.type === 'skipped') counts.skipped++
      else if (event.type === 'failed') counts.failed++
      queue.push(event)
    },
    logFailure: (fields) => {
      const logger = deps.logger
      const record = logger.error?.bind(logger) ?? logger.info.bind(logger)
      record(
        {
          collectionPath: prepared.request.collectionPath,
          provider: prepared.choice.provider,
          model: prepared.choice.model,
          ...fields,
        },
        'ai assist unit failed'
      )
    },
  }

  run.emit({
    type: 'context',
    richTextIncluded: prepared.context.richTextIncluded,
    truncated: prepared.context.truncated,
  })
  const { units, skips } = planUnits(run, prepared.targets)
  for (const skip of skips) {
    run.emit({ type: 'skipped', path: skip.path, code: skip.code, message: MESSAGES[skip.code] })
  }

  const pool = runPool(
    units.map((unit, index) => () => runUnit(run, unit, index + 1)),
    run.limits.concurrency
  ).finally(() => queue.close())

  let logged = false
  const log = () => {
    if (logged) return
    logged = true
    deps.logger.info(
      {
        collectionPath: prepared.request.collectionPath,
        targets: prepared.targets.map((target) => target.path),
        mode: prepared.request.mode,
        preset: prepared.request.preset,
        provider: prepared.choice.provider,
        model: prepared.choice.model,
        inputTokens: run.usage.inputTokens,
        outputTokens: run.usage.outputTokens,
        ...counts,
      },
      'ai assist run'
    )
  }

  try {
    yield* queue.drain()
    await pool
    // Logged before `done` so a consumer that stops reading at `done` still leaves a record.
    log()
    yield { type: 'done', usage: { ...run.usage } }
  } finally {
    deps.signal?.removeEventListener('abort', onCallerAbort)
    if (!logged) {
      // The consumer closed the iterator early. Abort the call in flight, stop
      // further dispatch, drop unread events and record what was spent so far.
      controller.abort()
      queue.discard()
      log()
    }
  }
}

/**
 * Runs an assistant request as a stream of events. Assumes authentication
 * and the ability checks have passed (the host's job). Persists nothing.
 */
export function runAiAssist(
  request: AiAssistRequest,
  deps: RunAiAssistDeps
): AsyncIterable<AiAssistEvent> {
  return { [Symbol.asyncIterator]: () => execute(request, deps) }
}
