/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { containsPattern } from './storage-utils.js'

describe('containsPattern', () => {
  it('wraps plain text for a contains match', () => {
    expect(containsPattern('storage')).toBe('%storage%')
  })

  it('escapes the wildcards and the escape character itself', () => {
    expect(containsPattern('100%')).toBe('%100!%%')
    expect(containsPattern('a_b')).toBe('%a!_b%')
    expect(containsPattern('wow!')).toBe('%wow!!%')
  })

  it('leaves a backslash alone, because it is not the escape character', () => {
    expect(containsPattern('a\\b')).toBe('%a\\b%')
  })
})
