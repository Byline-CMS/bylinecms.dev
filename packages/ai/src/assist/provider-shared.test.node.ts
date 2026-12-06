import { describe, expect, it } from 'vitest'

import { validatePlainValues } from './provider-shared'

describe('validatePlainValues', () => {
  it('trims string values and passes a non-string value through for its own alias', () => {
    expect(
      validatePlainValues({
        values: [
          { alias: 'f1', text: '  Kept  ' },
          { alias: 'f2', text: 42 },
          { alias: 'f3', text: null },
        ],
      })
    ).toEqual([
      { alias: 'f1', text: 'Kept' },
      { alias: 'f2', text: 42 },
      { alias: 'f3', text: null },
    ])
  })

  it('throws for a structurally invalid envelope', () => {
    expect(() => validatePlainValues({ items: [] })).toThrow()
    expect(() => validatePlainValues({ values: 'nope' })).toThrow()
    expect(() => validatePlainValues({ values: [{ text: 'no alias' }] })).toThrow()
    expect(() => validatePlainValues({ values: [{ alias: '', text: 'x' }] })).toThrow()
    expect(() => validatePlainValues({ values: ['f1'] })).toThrow()
  })
})
