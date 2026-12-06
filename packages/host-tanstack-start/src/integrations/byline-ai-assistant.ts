/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The AI assistant's transport over TanStack Start server functions.
 * Browser-safe: the server functions it imports compile to RPC stubs here.
 */

import type { AiAssistDiscovery, AiAssistTransport } from '@byline/ai'

import { executeAiAssist, getAiAssistDiscovery } from '../server-fns/ai/index.js'
import { readAiAssistEvents } from './ai-assist-stream.js'

const DISABLED: AiAssistDiscovery = { enabled: false, models: [], defaultModel: null }

export const aiAssistTransport: AiAssistTransport = {
  async discover(input) {
    try {
      return await getAiAssistDiscovery({ data: input })
    } catch {
      return DISABLED
    }
  },
  async *run(request, signal) {
    let response: Response
    try {
      response = await executeAiAssist({ data: request, signal })
    } catch {
      // A cancelled request ends quietly; the caller already knows.
      if (!signal.aborted) yield { type: 'error', message: 'The AI request failed.' }
      return
    }
    try {
      yield* readAiAssistEvents(response, signal)
    } catch {
      if (!signal.aborted) yield { type: 'error', message: 'The AI response was interrupted.' }
    }
  },
}
