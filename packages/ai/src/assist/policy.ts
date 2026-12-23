/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { type CollectionDefinition, isSingleton } from '@byline/core'

import {
  AiConfigError,
  DEFAULT_MODELS,
  PROVIDER_API_KEY_ENV,
  PROVIDER_MODELS,
  PROVIDERS,
  readDefaultProvider,
} from '../config/ai-config'
import type { Provider } from '../@types'
import type { AiAssistModelChoice, AiAssistModelOption } from './types'

/** Server-only: model policy and the document-ability rule for the assistant. */

export interface AiAssistPolicy {
  models: AiAssistModelOption[]
  defaultModel: AiAssistModelChoice | null
  /**
   * Set when the AI environment is misconfigured. `models` is then empty, so
   * the assistant is not offered and a run is refused. Written for the
   * server operator: log it, do not send it to the editor.
   */
  configError?: string
}

/**
 * A whole-request refusal: the run is rejected before any provider call. The
 * message is short, human-readable and safe to show to the editor.
 */
export class AiAssistRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiAssistRefusal'
  }
}

export type AiAssistDocumentOperation = 'create' | 'update'

const sameModel = (a: AiAssistModelChoice, b: AiAssistModelChoice) =>
  a.provider === b.provider && a.model === b.model

const hasKey = (env: NodeJS.ProcessEnv, provider: Provider) =>
  (env[PROVIDER_API_KEY_ENV[provider]] ?? '').trim() !== ''

const providerLabel = (provider: Provider) =>
  PROVIDERS.find(([key]) => key === provider)?.[1] ?? provider

/**
 * Resolves the allowed models and the default. A model whose provider has no
 * API key in `env` is dropped. With no configured list, the curated
 * `PROVIDER_MODELS` are used, filtered the same way. The default is the
 * configured one when usable, otherwise the default model of
 * `AI_DEFAULT_PROVIDER` when usable, otherwise the first usable model, or
 * `null` when none is usable.
 *
 * An `AI_DEFAULT_PROVIDER` value that is not a provider is a configuration
 * error, the same one `getAiServerConfig()` throws. No model is offered and
 * `configError` holds the reason, so the assistant is not offered for runs
 * that the server configuration would then fail.
 */
export function resolveAiAssistPolicy(
  config: { models?: AiAssistModelOption[]; defaultModel?: AiAssistModelChoice },
  env: NodeJS.ProcessEnv
): AiAssistPolicy {
  let defaultProvider: Provider
  try {
    defaultProvider = readDefaultProvider(env)
  } catch (error) {
    if (error instanceof AiConfigError) {
      return { models: [], defaultModel: null, configError: error.message }
    }
    throw error
  }

  const configured =
    config.models ??
    PROVIDERS.flatMap(([provider]) =>
      PROVIDER_MODELS[provider].map((model) => ({
        provider,
        model,
        label: `${providerLabel(provider)} ${model}`,
      }))
    )

  const models = configured
    .filter((option) => hasKey(env, option.provider))
    .map((option) => ({ ...option }))

  const usable = (choice: AiAssistModelChoice | undefined): AiAssistModelChoice | null => {
    if (choice == null) return null
    const found = models.find((option) => sameModel(option, choice))
    return found ? { provider: found.provider, model: found.model } : null
  }

  const first = models[0]

  const defaultModel =
    usable(config.defaultModel) ??
    usable({ provider: defaultProvider, model: DEFAULT_MODELS[defaultProvider] }) ??
    (first ? { provider: first.provider, model: first.model } : null)

  return { models, defaultModel }
}

/**
 * Returns the model to run: the requested one when it is in the allowed list,
 * the default when none is requested. Throws `AiAssistRefusal` when the
 * request names a model that is not allowed or no model is usable.
 */
export function resolveAiAssistModelChoice(
  policy: AiAssistPolicy,
  requested?: AiAssistModelChoice
): AiAssistModelChoice {
  if (policy.configError != null) {
    throw new AiAssistRefusal('The AI Assistant is not configured correctly on the server.')
  }
  if (policy.models.length === 0) {
    throw new AiAssistRefusal('No AI model is available. Configure an API key for a provider.')
  }
  if (requested == null) {
    const fallback = policy.defaultModel ?? policy.models[0]
    if (fallback == null) {
      throw new AiAssistRefusal('No AI model is available. Configure an API key for a provider.')
    }
    return { provider: fallback.provider, model: fallback.model }
  }
  const found = policy.models.find((option) => sameModel(option, requested))
  if (!found) {
    throw new AiAssistRefusal('The selected AI model is not allowed. Choose another model.')
  }
  return { provider: found.provider, model: found.model }
}

/**
 * The document ability a request needs, derived from the registered
 * definition rather than the request: `update` on a singleton; `create` for a
 * new collection document; `update` for an existing one. Discovery and
 * execution share this function so they cannot disagree.
 */
export function requiredAiAssistDocumentOperation(
  definition: CollectionDefinition,
  documentId: string | null
): { operation: AiAssistDocumentOperation; singleton: boolean } {
  if (isSingleton(definition)) return { operation: 'update', singleton: true }
  return { operation: documentId == null ? 'create' : 'update', singleton: false }
}
