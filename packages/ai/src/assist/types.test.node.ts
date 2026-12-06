import { describe, expect, it } from 'vitest'

import { aiAssistPresetInstruction, aiAssistRequestSchema } from './types'

const base = {
  collectionPath: 'pages',
  documentId: null,
  locale: 'en',
  mode: 'create' as const,
  instruction: 'Write something',
  targets: ['title'],
  values: {},
}

describe('aiAssistRequestSchema', () => {
  it('accepts a valid request and trims the instruction', () => {
    const parsed = aiAssistRequestSchema.parse({ ...base, instruction: '  Write it  ' })
    expect(parsed.instruction).toBe('Write it')
  })

  it('rejects a request with no targets', () => {
    expect(aiAssistRequestSchema.safeParse({ ...base, targets: [] }).success).toBe(false)
  })

  it('rejects duplicate target paths', () => {
    expect(aiAssistRequestSchema.safeParse({ ...base, targets: ['title', 'title'] }).success).toBe(
      false
    )
  })

  it('rejects a too-short instruction', () => {
    expect(aiAssistRequestSchema.safeParse({ ...base, instruction: ' ab ' }).success).toBe(false)
  })
})

describe('aiAssistPresetInstruction', () => {
  it('summary instruction uses maxLength when given', () => {
    expect(aiAssistPresetInstruction('summary', { maxLength: 300 })).toBe(
      'Write a summary of this document for list views and meta descriptions. Use at most 300 characters.'
    )
    expect(aiAssistPresetInstruction('summary', {})).toContain('between 150 and 300 characters')
  })

  it('translate instruction names the locale label', () => {
    expect(aiAssistPresetInstruction('translate', { localeLabel: 'Thai' })).toBe(
      'Translate into Thai. Keep proper names unchanged.'
    )
  })
})
