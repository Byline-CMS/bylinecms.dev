/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * AI assistant execute server function. Authorises the request with the rule
 * discovery uses, then streams `runAiAssist` as NDJSON, one `AiAssistEvent`
 * per line. A request that is refused gets a single `error` event.
 *
 * This module exports only the server function: any other export would be
 * kept in the browser bundle together with the server imports above it.
 */

import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

import { aiAssistRequestSchema } from '@byline/ai'
import {
  getAiAssistConfig,
  getAiServerConfig,
  resolveAiAssistPolicy,
  runAiAssist,
} from '@byline/ai/server'
import { getAdminRequestContext } from '@byline/client/server'
import { getCollectionDefinition, getLogger, getServerConfig } from '@byline/core'

import { adminSessionMiddleware } from '../../integrations/session-middleware.js'
import { aiAssistErrorBody, aiAssistEventsToNdjson } from './assist-stream.js'
import { authorizeAiAssist } from './authorize.js'

const NDJSON = { 'Content-Type': 'application/x-ndjson; charset=utf-8' }

const refuse = (message: string) => new Response(aiAssistErrorBody(message), { headers: NDJSON })

export const executeAiAssist = createServerFn({ method: 'POST' })
  .middleware([adminSessionMiddleware])
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<Response> => {
    const parsed = aiAssistRequestSchema.safeParse(data)
    if (!parsed.success) return refuse('The request is not valid.')
    const request = parsed.data

    const definition = getCollectionDefinition(request.collectionPath)
    if (!definition) return refuse('The collection was not found.')
    try {
      authorizeAiAssist(await getAdminRequestContext(), definition, request.documentId)
    } catch {
      return refuse('You do not have permission to use the AI Assistant here.')
    }

    const ai = getAiServerConfig().ai
    // Stops the run when the request is cancelled or the response loses its reader.
    const abort = new AbortController()
    const signal = getRequest().signal
    if (signal?.aborted) abort.abort()
    else signal?.addEventListener('abort', () => abort.abort(), { once: true })

    const events = runAiAssist(request, {
      definition,
      policy: resolveAiAssistPolicy(getAiAssistConfig(), process.env),
      apiKeys: {
        openai: ai.openai.apiKey,
        google: ai.google.apiKey,
        anthropic: ai.anthropic.apiKey,
      },
      richTextToMarkdown: getServerConfig().fields?.richText?.toMarkdown,
      logger: getLogger(),
      signal: abort.signal,
    })
    return new Response(aiAssistEventsToNdjson(events, abort), { headers: NDJSON })
  })
