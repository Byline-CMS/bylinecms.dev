/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistEvent } from '@byline/ai'

/**
 * Writes assistant events as NDJSON, one event per line.
 *
 * `abort` is the controller whose signal the run was started with. It is
 * aborted when the reader goes away, because closing the iterator alone can
 * wait behind a provider call that is still in flight.
 */
export function aiAssistEventsToNdjson(
  events: AsyncIterable<AiAssistEvent>,
  abort: AbortController
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  const iterator = events[Symbol.asyncIterator]()
  let cancelled = false
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next()
        if (cancelled) return
        if (next.done) {
          controller.close()
          return
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
      } catch {
        if (cancelled) return
        const event: AiAssistEvent = { type: 'error', message: 'The AI request failed.' }
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        controller.close()
      }
    },
    async cancel() {
      cancelled = true
      abort.abort()
      await iterator.return?.()
    },
  })
}

/** A complete NDJSON body holding one `error` event. */
export function aiAssistErrorBody(message: string): string {
  const event: AiAssistEvent = { type: 'error', message }
  return `${JSON.stringify(event)}\n`
}
