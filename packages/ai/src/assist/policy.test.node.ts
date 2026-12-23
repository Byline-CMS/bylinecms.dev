import type { CollectionDefinition } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { DEFAULT_MODELS, PROVIDER_MODELS } from '../config/ai-config'
import {
  AiAssistRefusal,
  requiredAiAssistDocumentOperation,
  resolveAiAssistModelChoice,
  resolveAiAssistPolicy,
} from './policy'

describe('resolveAiAssistPolicy', () => {
  it('drops models without an API key', () => {
    const policy = resolveAiAssistPolicy(
      {
        models: [
          { provider: 'anthropic', model: 'a-1', label: 'A 1' },
          { provider: 'openai', model: 'o-1', label: 'O 1' },
          { provider: 'google', model: 'g-1', label: 'G 1' },
        ],
        defaultModel: { provider: 'openai', model: 'o-1' },
      },
      { ANTHROPIC_API_KEY: 'key-a', OPENAI_API_KEY: '', GOOGLE_API_KEY: undefined }
    )
    expect(policy.models).toEqual([{ provider: 'anthropic', model: 'a-1', label: 'A 1' }])
    expect(policy.defaultModel).toEqual({ provider: 'anthropic', model: 'a-1' })
  })

  it('falls back to the curated models of providers with a key and follows AI_DEFAULT_PROVIDER', () => {
    const policy = resolveAiAssistPolicy(
      {},
      { GOOGLE_API_KEY: 'key-g', ANTHROPIC_API_KEY: 'key-a', AI_DEFAULT_PROVIDER: 'google' }
    )
    expect(policy.models.map((m) => m.model)).toEqual([
      ...PROVIDER_MODELS.google,
      ...PROVIDER_MODELS.anthropic,
    ])
    expect(policy.models.every((m) => m.provider !== 'openai')).toBe(true)
    expect(policy.models[0]?.label).toBe(`Google ${PROVIDER_MODELS.google[0]}`)
    expect(policy.defaultModel).toEqual({ provider: 'google', model: DEFAULT_MODELS.google })
  })

  it('uses the first usable model when the default provider has no key', () => {
    const policy = resolveAiAssistPolicy(
      {},
      { ANTHROPIC_API_KEY: 'key-a', AI_DEFAULT_PROVIDER: 'openai' }
    )
    expect(policy.defaultModel).toEqual({
      provider: 'anthropic',
      model: PROVIDER_MODELS.anthropic[0],
    })
  })
})

describe('resolveAiAssistModelChoice', () => {
  const policy = resolveAiAssistPolicy(
    {
      models: [
        { provider: 'anthropic', model: 'a-1', label: 'A 1' },
        { provider: 'anthropic', model: 'a-2', label: 'A 2' },
      ],
      defaultModel: { provider: 'anthropic', model: 'a-2' },
    },
    { ANTHROPIC_API_KEY: 'key-a' }
  )

  it('returns the default when none is requested', () => {
    expect(resolveAiAssistModelChoice(policy)).toEqual({ provider: 'anthropic', model: 'a-2' })
    expect(resolveAiAssistModelChoice(policy, { provider: 'anthropic', model: 'a-1' })).toEqual({
      provider: 'anthropic',
      model: 'a-1',
    })
  })

  it('refuses a model not in the list', () => {
    expect(() => resolveAiAssistModelChoice(policy, { provider: 'openai', model: 'a-1' })).toThrow(
      AiAssistRefusal
    )
    expect(() =>
      resolveAiAssistModelChoice(policy, { provider: 'anthropic', model: 'retired' })
    ).toThrow(AiAssistRefusal)
  })

  it('refuses when no model is usable', () => {
    const empty = resolveAiAssistPolicy({}, {})
    expect(empty).toEqual({ models: [], defaultModel: null })
    expect(() => resolveAiAssistModelChoice(empty)).toThrow(AiAssistRefusal)
    expect(() =>
      resolveAiAssistModelChoice(empty, { provider: 'anthropic', model: 'a-1' })
    ).toThrow(AiAssistRefusal)
  })
})

describe('resolveAiAssistPolicy — invalid AI_DEFAULT_PROVIDER', () => {
  const env = { ANTHROPIC_API_KEY: 'key-a', OPENAI_API_KEY: 'key-o', AI_DEFAULT_PROVIDER: 'azure' }

  it('offers no model and reports the configuration error', () => {
    const policy = resolveAiAssistPolicy({}, env)
    expect(policy.models).toEqual([])
    expect(policy.defaultModel).toBeNull()
    expect(policy.configError).toContain('AI_DEFAULT_PROVIDER')
    expect(policy.configError).toContain('openai, google, anthropic')
    // The value read is not repeated: it may be a secret pasted into the wrong variable.
    expect(policy.configError).not.toContain('azure')
  })

  it('does not fall back to another provider, a configured list or a configured default', () => {
    const policy = resolveAiAssistPolicy(
      {
        models: [{ provider: 'anthropic', model: 'a-1', label: 'A1' }],
        defaultModel: { provider: 'anthropic', model: 'a-1' },
      },
      env
    )
    expect(policy.models).toEqual([])
    expect(policy.defaultModel).toBeNull()
  })

  it('refuses every run without naming the cause to the editor', () => {
    const policy = resolveAiAssistPolicy({}, env)
    for (const requested of [undefined, { provider: 'anthropic' as const, model: 'a-1' }]) {
      let thrown: unknown
      try {
        resolveAiAssistModelChoice(policy, requested)
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(AiAssistRefusal)
      expect((thrown as Error).message).toBe(
        'The AI Assistant is not configured correctly on the server.'
      )
    }
  })

  it('treats an unset or empty value as the fallback provider, not as an error', () => {
    for (const value of [undefined, '']) {
      const policy = resolveAiAssistPolicy(
        {},
        { ANTHROPIC_API_KEY: 'key-a', OPENAI_API_KEY: 'key-o', AI_DEFAULT_PROVIDER: value }
      )
      expect(policy.configError).toBeUndefined()
      expect(policy.defaultModel?.provider).toBe('openai')
    }
  })
})

describe('requiredAiAssistDocumentOperation', () => {
  const collection = { path: 'pages', fields: [] } as unknown as CollectionDefinition
  const singleton = {
    path: 'site-settings',
    singleton: true,
    label: 'Site settings',
    fields: [],
  } as unknown as CollectionDefinition

  it('create for a new document', () => {
    expect(requiredAiAssistDocumentOperation(collection, null)).toEqual({
      operation: 'create',
      singleton: false,
    })
  })

  it('update for an existing one', () => {
    expect(requiredAiAssistDocumentOperation(collection, 'doc-1')).toEqual({
      operation: 'update',
      singleton: false,
    })
  })

  it('singleton update for a singleton', () => {
    expect(requiredAiAssistDocumentOperation(singleton, 'doc-1')).toEqual({
      operation: 'update',
      singleton: true,
    })
    expect(requiredAiAssistDocumentOperation(singleton, null)).toEqual({
      operation: 'update',
      singleton: true,
    })
  })
})
