/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Browser-safe public surface for `@byline/ai`.
 *
 * Importing this entry pulls only type definitions, the assistant's request
 * contract and target listing, the `ai.use` ability, and small provider and
 * model helpers. It does NOT pull in the AI execution code (which depends on
 * the Anthropic/OpenAI/Google SDKs, etc., and would crash in the browser).
 *
 * The assistant's interface lives at `@byline/ai/assistant`, its interface
 * strings at `@byline/ai/i18n`, and the server-only execution APIs at
 * `@byline/ai/server`.
 */

export { AI_ABILITIES, registerAiAbilities } from './assist/abilities'
export { listAiAssistTargets } from './assist/targets'
export { aiAssistPresetInstruction, aiAssistRequestSchema } from './assist/types'
export {
  DEFAULT_MODELS,
  isProvider,
  PROVIDER_MODELS,
  PROVIDERS,
} from './config/ai-config'
export type { Provider } from './@types'
export type {
  AiAssistDiscovery,
  AiAssistEvent,
  AiAssistFailureCode,
  AiAssistFieldType,
  AiAssistMode,
  AiAssistModelChoice,
  AiAssistModelOption,
  AiAssistPreset,
  AiAssistRequest,
  AiAssistTarget,
  AiAssistTransport,
} from './assist/types'
