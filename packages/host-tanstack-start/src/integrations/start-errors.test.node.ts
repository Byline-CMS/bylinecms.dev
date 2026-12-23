import { ERR_CONFLICT, ERR_TREE_HOOK_COMMITTED } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { bylineCodedErrorAdapter, codedErrorCode } from './start-errors.js'

describe('Byline coded error serialization', () => {
  it.each([
    ERR_CONFLICT({ message: 'stale tree' }),
    ERR_TREE_HOOK_COMMITTED({ message: 'tree committed; hook failed' }),
  ])('preserves core BylineError code $code', (error) => {
    expect(bylineCodedErrorAdapter.test(error)).toBe(true)

    const payload = bylineCodedErrorAdapter.toSerializable(error)
    const restored = bylineCodedErrorAdapter.fromSerializable(payload)

    expect(restored).toMatchObject({
      name: 'BylineError',
      code: error.code,
      message: error.message,
    })
  })
})

describe('codedErrorCode', () => {
  it('reads the same code from the thrown error and from its browser-side copy', () => {
    const thrown = ERR_CONFLICT({ message: 'conflict' })
    const received = bylineCodedErrorAdapter.fromSerializable(
      bylineCodedErrorAdapter.toSerializable(thrown)
    )
    expect(codedErrorCode(thrown)).toBe(thrown.code)
    expect(codedErrorCode(received)).toBe(thrown.code)
  })

  it('returns nothing for an ordinary error or a non-error', () => {
    expect(codedErrorCode(new Error('plain'))).toBeUndefined()
    expect(codedErrorCode({ code: 'ERR_NOT_FOUND' })).toBeUndefined()
    expect(codedErrorCode(null)).toBeUndefined()
  })
})
