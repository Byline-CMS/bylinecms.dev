/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { ERR_DATABASE, getLogger } from '@byline/core'

// ------------------------------------------------------------------------------
// Misc
//
// `resolveStoreTypes` moved to `@byline/core` (`packages/core/src/storage/
// storage-utils.ts`) — it is dialect-independent. `getFirstOrThrow` stays
// here: it's a Drizzle-result helper, tied to this adapter.
// ------------------------------------------------------------------------------

export const getFirstOrThrow =
  <T>(message: string) =>
  (values: T[]): T => {
    const value = values[0]
    if (value == null) {
      throw ERR_DATABASE({ message }).log(getLogger())
    }
    return value
  }

/**
 * Build the pattern for a "contains" match, with the value's own wildcards
 * escaped so they match literally. Pair it with `ESCAPE '!'` in the predicate.
 *
 * `!` is the escape character rather than a backslash because a backslash in a
 * SQL string literal means different things under different server settings.
 */
export function containsPattern(value: string): string {
  return `%${value.replace(/[!%_]/g, '!$&')}%`
}
