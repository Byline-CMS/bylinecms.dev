/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { isValidTableDimension, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from './table-dimensions'

describe('isValidTableDimension', () => {
  it('accepts whole numbers from 1 to the limit', () => {
    expect(isValidTableDimension('1', MAX_TABLE_ROWS)).toBe(true)
    expect(isValidTableDimension('5', MAX_TABLE_ROWS)).toBe(true)
    expect(isValidTableDimension('500', MAX_TABLE_ROWS)).toBe(true)
    expect(isValidTableDimension('50', MAX_TABLE_COLUMNS)).toBe(true)
  })

  it('rejects fractional counts', () => {
    expect(isValidTableDimension('2.5', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('0.5', MAX_TABLE_COLUMNS)).toBe(false)
    expect(isValidTableDimension('49.9', MAX_TABLE_COLUMNS)).toBe(false)
  })

  it('rejects zero, negatives and values over the limit', () => {
    expect(isValidTableDimension('0', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('-3', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('501', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('51', MAX_TABLE_COLUMNS)).toBe(false)
  })

  it('rejects empty and non-numeric input', () => {
    expect(isValidTableDimension('', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('   ', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('abc', MAX_TABLE_ROWS)).toBe(false)
    expect(isValidTableDimension('Infinity', MAX_TABLE_ROWS)).toBe(false)
  })
})
