/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { anthropicAiAssistProvider } from './providers/anthropic'
import { googleAiAssistProvider } from './providers/google'
import { openaiAiAssistProvider } from './providers/openai'
import type { Provider } from '../@types'
import type { AiAssistMode } from './types'

/** Server-only: SDK-backed operations for the document assistant. */

export interface AiAssistUsage {
  inputTokens: number
  outputTokens: number
}

export interface ProviderCall {
  apiKey: string
  model: string
  signal?: AbortSignal
  /** Receives the raw streamed text for the transmission preview. */
  onDelta?: (text: string) => void
}

export interface AiAssistProvider {
  editTextNodes(
    call: ProviderCall,
    input: {
      instruction: string
      context: string
      nodes: Array<{ id: number; p: number; text: string }>
    }
  ): Promise<{ edits: Array<{ id: number; text: string }>; usage: AiAssistUsage }>

  writePlainFields(
    call: ProviderCall,
    input: {
      mode: AiAssistMode
      instruction: string
      context: string
      fields: Array<{
        alias: string
        label: string
        fieldType: 'text' | 'textArea'
        maxLength?: number
        current: string
      }>
    }
  ): Promise<{
    /** `text` is unchecked: the executor validates each value against its own path. */
    values: Array<{ alias: string; text: unknown }>
    usage: AiAssistUsage
  }>

  /** Returns Lexical state. Throws on failure; there is no HTML fallback. */
  createRichText(
    call: ProviderCall,
    input: {
      instruction: string
      context: string
      label: string
      /** The target's present content as plain text, '' when empty. */
      current: string
    }
  ): Promise<{ state: unknown; usage: AiAssistUsage }>
}

export function getAiAssistProvider(provider: Provider): AiAssistProvider {
  switch (provider) {
    case 'anthropic':
      return anthropicAiAssistProvider
    case 'openai':
      return openaiAiAssistProvider
    case 'google':
      return googleAiAssistProvider
  }
}
