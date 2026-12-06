/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistEvent } from '@byline/ai'

const isString = (value: unknown): value is string => typeof value === 'string'
const isCount = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
const isUnit = (value: unknown) => Number.isInteger(value)

/** Whether a parsed line is a complete event of a known type. */
function isAiAssistEvent(value: unknown): value is AiAssistEvent {
  if (value == null || typeof value !== 'object') return false
  const event = value as Record<string, unknown>
  switch (event.type) {
    case 'context':
      return typeof event.richTextIncluded === 'boolean' && typeof event.truncated === 'boolean'
    case 'unit.start':
      return isUnit(event.unit) && Array.isArray(event.paths) && event.paths.every(isString)
    case 'delta':
      return isUnit(event.unit) && isString(event.text)
    case 'result':
      return isString(event.path) && event.path !== '' && 'value' in event
    case 'skipped':
    case 'failed':
      return isString(event.path) && isString(event.code) && isString(event.message)
    case 'done': {
      const usage = event.usage as Record<string, unknown> | null | undefined
      return (
        usage != null &&
        typeof usage === 'object' &&
        isCount(usage.inputTokens) &&
        isCount(usage.outputTokens)
      )
    }
    case 'error':
      return isString(event.message)
    default:
      return false
  }
}

const READ_ERROR = 'The AI response could not be read.'
const INTERRUPTED = 'The AI response ended before it was complete.'

/**
 * Reads an assistant NDJSON response as events. Browser-safe.
 *
 * The stream always ends with exactly one terminal event, `done` or `error`,
 * and nothing after it:
 * - a response that is not OK or has no body yields one `error`;
 * - a line that is not a complete event of a known type yields one `error`;
 * - a body that ends before a terminal event yields one `error`, so a
 *   connection that closed early is never mistaken for completion. Events
 *   delivered before that point stand;
 * - anything after a terminal event is ignored.
 *
 * The exception is a request the caller cancelled (`signal` aborted): that
 * ends quietly, because the caller already knows. Lines may be split across
 * chunks anywhere, including inside a multi-byte character.
 */
export async function* readAiAssistEvents(
  response: Response,
  signal?: AbortSignal
): AsyncGenerator<AiAssistEvent> {
  if (!response.ok || response.body == null) {
    yield { type: 'error', message: `The AI request failed (${response.status}).` }
    return
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        if (line.trim() === '') continue
        let parsed: unknown
        try {
          parsed = JSON.parse(line)
        } catch {
          parsed = undefined
        }
        if (!isAiAssistEvent(parsed)) {
          yield { type: 'error', message: READ_ERROR }
          return
        }
        yield parsed
        if (parsed.type === 'done' || parsed.type === 'error') return
      }
      if (done) {
        if (!signal?.aborted) yield { type: 'error', message: INTERRUPTED }
        return
      }
    }
  } catch (error) {
    if (signal?.aborted) return
    throw error
  } finally {
    // Reached on completion and when the consumer stops early.
    await reader.cancel().catch(() => {})
  }
}
