/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * AI assistant discovery server function: whether the viewer may use the
 * assistant on this form, and the models they may choose. The browser learns
 * both only from here; nothing is read from admin config on the server.
 *
 * This module exports only the server function.
 */

import { createServerFn } from '@tanstack/react-start'

import type { AiAssistDiscovery } from '@byline/ai'
import { getAiAssistConfig, resolveAiAssistPolicy } from '@byline/ai/server'
import { getAdminRequestContext } from '@byline/client/server'
import { getCollectionDefinition, getLogger } from '@byline/core'

import { adminSessionMiddleware } from '../../integrations/session-middleware.js'
import { authorizeAiAssist } from './authorize.js'

let configErrorReported = false

const DISABLED: AiAssistDiscovery = { enabled: false, models: [], defaultModel: null }

export const getAiAssistDiscovery = createServerFn({ method: 'GET' })
  .middleware([adminSessionMiddleware])
  .validator((input: { collectionPath: string; documentId: string | null }) => input)
  .handler(async ({ data }): Promise<AiAssistDiscovery> => {
    const definition = getCollectionDefinition(data.collectionPath)
    if (!definition) return DISABLED
    try {
      authorizeAiAssist(await getAdminRequestContext(), definition, data.documentId ?? null)
    } catch {
      return DISABLED
    }
    const policy = resolveAiAssistPolicy(getAiAssistConfig(), process.env)
    // A configuration mistake hides the assistant. Say why in the server log,
    // once per process, so the missing panel is not a mystery to the operator.
    if (policy.configError && !configErrorReported) {
      configErrorReported = true
      getLogger().warn(
        { configError: policy.configError },
        'ai assistant disabled by configuration'
      )
    }
    // With no usable model there is nothing the assistant could do.
    if (policy.models.length === 0) return DISABLED
    return { enabled: true, models: policy.models, defaultModel: policy.defaultModel }
  })
