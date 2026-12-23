/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The number of pages a result of `total` rows spans at `pageSize` rows a
 * page.
 *
 * A page size of zero is a count-only read: storage returns the total and no
 * rows. Such a read has no pages, so the answer is zero, not the `Infinity`
 * or `NaN` that a plain division gives and that JSON then writes as `null`.
 */
export function pageCount(total: number, pageSize: number): number {
  if (!(pageSize > 0) || !(total > 0)) return 0
  return Math.ceil(total / pageSize)
}
