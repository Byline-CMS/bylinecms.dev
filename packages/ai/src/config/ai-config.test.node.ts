/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { afterEach, describe, expect, it, test, vi } from 'vitest'

import { resolveAiAssistPolicy } from '../assist/policy'
import { AiConfigError, getAiServerConfig, readDefaultProvider } from './ai-config'

describe('AI_DEFAULT_PROVIDER', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  // `getAiServerConfig` caches its result, so each case loads a fresh module.
  const loadServerConfig = async () => (await import('./ai-config')).getAiServerConfig

  it('reads a provider, and the fallback when unset or empty', () => {
    expect(readDefaultProvider({ AI_DEFAULT_PROVIDER: 'google' })).toBe('google')
    expect(readDefaultProvider({})).toBe('openai')
    expect(readDefaultProvider({ AI_DEFAULT_PROVIDER: '' })).toBe('openai')
  })

  it('throws a configuration error that names the variable and not the value', () => {
    let thrown: unknown
    try {
      readDefaultProvider({ AI_DEFAULT_PROVIDER: 'sk-pasted-into-the-wrong-variable' })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(AiConfigError)
    const message = (thrown as Error).message
    expect(message).toContain('AI_DEFAULT_PROVIDER')
    expect(message).toContain('openai, google, anthropic')
    expect(message).not.toContain('sk-pasted')
  })

  it('the server configuration accepts a valid value', async () => {
    vi.resetModules()
    vi.stubEnv('AI_DEFAULT_PROVIDER', 'anthropic')
    const getConfig = await loadServerConfig()
    expect(getConfig().ai.defaultProvider).toBe('anthropic')
  })

  it('the server configuration and the model policy agree on an invalid value', async () => {
    vi.resetModules()
    vi.stubEnv('AI_DEFAULT_PROVIDER', 'azure')
    vi.stubEnv('ANTHROPIC_API_KEY', 'key-a')
    const getConfig = await loadServerConfig()

    // Configuration path: one clear error, on every call until it is fixed.
    expect(() => getConfig()).toThrow(/AI_DEFAULT_PROVIDER is not a supported AI provider/)
    expect(() => getConfig()).toThrow(/AI_DEFAULT_PROVIDER is not a supported AI provider/)

    // Policy path: the assistant is not offered, for the same reason.
    const policy = resolveAiAssistPolicy({}, process.env)
    expect(policy.models).toEqual([])
    expect(policy.defaultModel).toBeNull()
    let message = ''
    try {
      getConfig()
    } catch (error) {
      message = (error as Error).message
    }
    expect(policy.configError).toBe(message)
  })
})

describe('Config tests', () => {
  // NOTE: Disable caching in getAiServerConfig for 'real'
  // benchmarks
  test.skip('should get config quickly', () => {
    // Record the start time
    const startTime = performance.now()
    const iterations = 10000
    let _config: any
    for (let i = 0; i < iterations; i++) {
      // const start = performance.now();
      _config = getAiServerConfig()
      // totalTime += performance.now() - start;
    }

    // Record the end time
    const endTime = performance.now()

    // Calculate the time taken
    const timeTaken = endTime - startTime
    console.log(`Execution time: ${timeTaken}ms`)
    // console.log(config)
  })
})
