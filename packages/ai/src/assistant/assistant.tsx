/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { ReactNode } from 'react'

import type { FormAssistantPanelProps, FormAssistantRegistration } from '@byline/core'

import { AiAssistantFieldAction, AiAssistantOpener } from './field-action'
import { AiAssistantPanel } from './panel'
import { AiAssistantProvider } from './provider'
import type { AiAssistTransport } from '../assist/types'

/**
 * Builds the AI assistant's registration for `AdminConfig.assistant`.
 *
 * `transport` is how the assistant reaches the server: the host adapter
 * supplies one that calls its assist and discovery server functions. Call
 * this once, at module scope, so the components keep one identity.
 *
 * @example
 * ```ts
 * defineAdminConfig({
 *   assistant: createAiAssistant({ transport: aiAssistTransport }),
 * })
 * ```
 */
export function createAiAssistant(options: {
  transport: AiAssistTransport
}): FormAssistantRegistration {
  const { transport } = options
  // biome-ignore lint/correctness/noComponentHookFactories: called once at module scope, so the component keeps one identity; it closes over the transport, which the registration's props cannot carry
  const Provider = (props: FormAssistantPanelProps & { children?: ReactNode }) => (
    <AiAssistantProvider transport={transport} {...props} />
  )
  return {
    Provider,
    Panel: AiAssistantPanel,
    Opener: AiAssistantOpener,
    FieldAction: AiAssistantFieldAction,
  }
}
