/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

export const MAX_TABLE_ROWS = 500
export const MAX_TABLE_COLUMNS = 50

/**
 * Returns true when `value` (the raw text of a number input) is a whole
 * number between 1 and `max` inclusive. Fractions are rejected because the
 * table insert command rounds them up: 2.5 rows would insert three.
 */
export function isValidTableDimension(value: string, max: number): boolean {
  if (value.trim() === '') {
    return false
  }
  const count = Number(value)
  return Number.isInteger(count) && count >= 1 && count <= max
}
