/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistModelChoice, AiAssistModelOption } from './types'

/**
 * Server-only: the assistant's model settings, declared by the host in its
 * server configuration. With nothing declared, `resolveAiAssistPolicy` falls
 * back to the curated models of every provider that has an API key in the
 * environment.
 */
export interface AiAssistConfig {
  /** The models an editor may choose from. */
  models?: AiAssistModelOption[]
  /** The model selected when the editor has not chosen one. */
  defaultModel?: AiAssistModelChoice
}

// Held on `globalThis` so one declaration is seen by every copy of this
// module a bundler may load on the server.
const KEY = Symbol.for('__byline_ai_assist_config__')
const holder = globalThis as unknown as Record<PropertyKey, AiAssistConfig | undefined>

/** Declares the assistant's allowed models and default. Call once at server start-up. */
export function configureAiAssist(config: AiAssistConfig): void {
  holder[KEY] = { ...config }
}

/** The declared settings, or an empty object when the host declared none. */
export function getAiAssistConfig(): AiAssistConfig {
  return holder[KEY] ?? {}
}
