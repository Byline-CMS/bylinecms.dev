/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { z } from 'zod'

import type { Provider } from '../@types'

/**
 * Curated model configuration per application version.
 * These are the models suited to the text-handling work Byline's
 * editors ask for — rephrasing, grammar and spelling, and translation —
 * so the list deliberately omits reasoning-heavy "pro" tiers and
 * coding/agentic-focused models. Each provider offers a flagship,
 * a balanced default, and a low-cost option. Update this list when
 * adding or retiring models between releases. Use `pnpm list:models`
 * to discover available models from each provider.
 *
 * The Anthropic document-generation and patch paths use structured
 * outputs (`output_config.format`) rather than a forced tool call, so
 * every current Claude model works with them.
 */
export const PROVIDER_MODELS: Record<Provider, string[]> = {
  openai: ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-luna'],
  google: ['gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen'],
  anthropic: ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
}

export const DEFAULT_MODELS: Record<Provider, string> = {
  openai: 'gpt-6.2-sol',
  google: 'gemini-4-hydrogen',
  anthropic: 'claude-sonnet-5-5',
}

export const PROVIDERS: Array<[Provider, string]> = [
  ['openai', 'OpenAI'],
  ['google', 'Google'],
  ['anthropic', 'Anthropic'],
]

/** Environment variables that hold each provider's API key. */
export const PROVIDER_API_KEY_ENV: Record<Provider, string> = {
  openai: 'OPENAI_API_KEY',
  google: 'GOOGLE_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
}

/** Environment variable naming the default provider. */
const DEFAULT_PROVIDER_ENV = 'AI_DEFAULT_PROVIDER'

/** The provider used when `AI_DEFAULT_PROVIDER` is unset. */
const FALLBACK_DEFAULT_PROVIDER: Provider = 'openai'

export const isProvider = (value: string): value is Provider => {
  return value === 'openai' || value === 'google' || value === 'anthropic'
}

/**
 * The AI environment is misconfigured. The message names the variable and
 * the accepted values, never the value that was read.
 */
export class AiConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiConfigError'
  }
}

/**
 * Reads `AI_DEFAULT_PROVIDER`: the fallback when unset or empty, and an
 * `AiConfigError` for any other value that is not a provider. The server
 * configuration and the assistant's model policy both read it here, so they
 * cannot disagree about a value.
 */
export const readDefaultProvider = (env: NodeJS.ProcessEnv): Provider => {
  const value = env[DEFAULT_PROVIDER_ENV]
  if (!value) return FALLBACK_DEFAULT_PROVIDER
  if (isProvider(value)) return value
  throw new AiConfigError(
    `${DEFAULT_PROVIDER_ENV} is not a supported AI provider. Set it to one of: ${PROVIDERS.map(
      ([provider]) => provider
    ).join(', ')}, or leave it unset to use ${FALLBACK_DEFAULT_PROVIDER}.`
  )
}

/**
 * Server configuration schema and functions. Note that these
 * values are ONLY available on the server and NOT available
 * at build time and therefore not available to the browser.
 * Values here are populated via the projects's .env file
 * which is NOT committed to the project's Git repo and
 * CAN include secrets.
 */
const aiServerSchema = z.object({
  ai: z.object({
    defaultProvider: z.enum(['openai', 'google', 'anthropic']),
    openai: z.object({
      apiKey: z.string(),
    }),
    google: z.object({
      apiKey: z.string(),
    }),
    anthropic: z.object({
      apiKey: z.string(),
      baseUrl: z.string().optional(),
    }),
  }),
})

type AiServerConfig = z.infer<typeof aiServerSchema>

const initServerConfig = (): AiServerConfig =>
  aiServerSchema.parse({
    ai: {
      defaultProvider: readDefaultProvider(process.env),
      openai: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.openai] || '',
      },
      google: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.google] || '',
      },
      anthropic: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.anthropic] || '',
        baseUrl: process.env.ANTHROPIC_BASE_URL || undefined,
      },
    },
  })

let cachedAiServerConfig: AiServerConfig

export const getAiServerConfig = (): AiServerConfig => {
  if (cachedAiServerConfig == null) {
    cachedAiServerConfig = initServerConfig()
  }
  return cachedAiServerConfig
}
