/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { pageCount } from './page-count.js'

describe('pageCount', () => {
  it('rounds a partial last page up', () => {
    expect(pageCount(41, 20)).toBe(3)
    expect(pageCount(40, 20)).toBe(2)
    expect(pageCount(1, 20)).toBe(1)
  })

  it('is zero for an empty result', () => {
    expect(pageCount(0, 20)).toBe(0)
  })

  it('is zero for a count-only read, with or without rows', () => {
    expect(pageCount(57, 0)).toBe(0)
    expect(pageCount(0, 0)).toBe(0)
    expect(JSON.stringify({ totalPages: pageCount(57, 0) })).toBe('{"totalPages":0}')
  })
})
