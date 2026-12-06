/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The AI assistant for the document form. Browser-safe: this entry imports
 * no provider SDK and nothing from `@byline/ai/server`.
 */

export { createAiAssistant } from './assistant'
export { buildScopeTree, scopeNodePaths, targetsForPreset } from './scope'
export { AI_ASSISTANT_MODEL_STORAGE_KEY, createAiAssistantSession } from './session'
export type { ScopeNode, ScopePreset } from './scope'
export type {
  AiAssistantForm,
  AiAssistantNotice,
  AiAssistantRevertResult,
  AiAssistantRunInput,
  AiAssistantSession,
  AiAssistantSnapshot,
  ChangeRow,
  FieldRunCode,
  FieldRunRow,
  FieldRunStatus,
} from './session'
