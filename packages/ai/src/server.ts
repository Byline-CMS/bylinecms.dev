/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Server-only surface for `@byline/ai`.
 *
 * Pulls in the AI execution code (the Anthropic, OpenAI and Google
 * SDKs). Import from this entry only on the server — typically
 * from a TanStack Start server function or a Node-side route handler.
 *
 * Browser code should import from `@byline/ai` (the root entry) for
 * types, the request contract, and provider/model helpers.
 */

export { configureAiAssist, getAiAssistConfig } from './assist/config'
export { buildAiAssistContext } from './assist/context'
export { runAiAssist } from './assist/execute'
export {
  AiAssistRefusal,
  requiredAiAssistDocumentOperation,
  resolveAiAssistModelChoice,
  resolveAiAssistPolicy,
} from './assist/policy'
export { getAiServerConfig } from './config/ai-config'
export type { AiAssistConfig } from './assist/config'
export type { RunAiAssistDeps } from './assist/execute'
export type { AiAssistDocumentOperation, AiAssistPolicy } from './assist/policy'
