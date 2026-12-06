/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { afterEach, describe, expect, it } from 'vitest'

import { configureAiAssist, getAiAssistConfig } from './config'
import { resolveAiAssistPolicy } from './policy'

afterEach(() => configureAiAssist({}))

describe('assistant server configuration', () => {
  it('is empty until the host declares it', () => {
    expect(getAiAssistConfig()).toEqual({})
  })

  it('feeds the declared models and default to the policy', () => {
    configureAiAssist({
      models: [
        { provider: 'anthropic', model: 'model-a', label: 'Model A' },
        { provider: 'openai', model: 'model-b', label: 'Model B' },
      ],
      defaultModel: { provider: 'anthropic', model: 'model-a' },
    })
    const policy = resolveAiAssistPolicy(getAiAssistConfig(), {
      ANTHROPIC_API_KEY: 'key',
    } as NodeJS.ProcessEnv)
    // The model whose provider has no key is dropped.
    expect(policy.models).toEqual([{ provider: 'anthropic', model: 'model-a', label: 'Model A' }])
    expect(policy.defaultModel).toEqual({ provider: 'anthropic', model: 'model-a' })
  })
})
