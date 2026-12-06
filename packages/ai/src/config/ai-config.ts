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
  openai: ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna'],
  google: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'],
  anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
}

export const DEFAULT_MODELS: Record<Provider, string> = {
  openai: 'gpt-5.6-terra',
  google: 'gemini-3.8-flash',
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
export const DEFAULT_PROVIDER_ENV = 'AI_DEFAULT_PROVIDER'

/** The provider used when `AI_DEFAULT_PROVIDER` is unset. */
export const FALLBACK_DEFAULT_PROVIDER: Provider = 'openai'

export const isProvider = (value: string): value is Provider => {
  return value === 'openai' || value === 'google' || value === 'anthropic'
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
      baseUrl: z.string().optional(),
    }),
    google: z.object({
      apiKey: z.string(),
      baseUrl: z.string().optional(),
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
      defaultProvider: process.env[DEFAULT_PROVIDER_ENV] || FALLBACK_DEFAULT_PROVIDER,
      openai: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.openai] || '',
        baseUrl: process.env.OPENAI_BASE_URL || undefined,
      },
      google: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.google] || '',
        baseUrl: process.env.GOOGLE_BASE_URL || undefined,
      },
      anthropic: {
        apiKey: process.env[PROVIDER_API_KEY_ENV.anthropic] || '',
        baseUrl: process.env.ANTHROPIC_BASE_URL || undefined,
      },
    },
    log: {
      level: process.env.LOG_LEVEL ?? 'info',
      pretty: process.env.LOG_PRETTY,
    },
  })

let cachedAiServerConfig: AiServerConfig

export const getAiServerConfig = (): AiServerConfig => {
  if (cachedAiServerConfig == null) {
    cachedAiServerConfig = initServerConfig()
  }
  return cachedAiServerConfig
}
