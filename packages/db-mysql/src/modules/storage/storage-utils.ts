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
// `resolveStoreTypes` lives in `@byline/core` (`packages/core/src/storage/
// storage-utils.ts`) — it is dialect-independent. `getFirstOrThrow` stays
// here: it's a result helper tied to this adapter. Mirrors
// `packages/db-postgres/src/modules/storage/storage-utils.ts`.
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
 * Coerce a raw driver `DATETIME`/`TIMESTAMP` value from a `db.execute(sql\`...\`)`
 * call to a real `Date`. `drizzle-orm`'s mysql2 driver installs its own
 * `typeCast` on every raw-execute call that has no schema-typed `fields`
 * mapper — which every hand-written SQL read in this adapter is — that
 * unconditionally returns those column types as **strings**
 * (`'YYYY-MM-DD HH:MM:SS.ffffff'`, space-separated, no timezone marker),
 * regardless of the pool's own `timezone` option. Confirmed live across
 * three independent call sites in this adapter (Task 11's audit-log UNION,
 * `normalizeRow`'s `value_timestamp_tz`, and `findDocuments`' main query —
 * see the Task 11 report). Every `DATETIME`/`TIMESTAMP` column in this
 * schema is UTC by convention, so appending `Z` after normalising the
 * separator is the correct interpretation, not an assumed one. Tolerant of
 * `null`/`undefined` and of the value already being a `Date` (defensive —
 * not expected on this path, but cheap to allow and keeps callers simple).
 *
 * This is the sole gate between the raw driver row and three different
 * public contract shapes (`normalizeRow`'s `value_timestamp_tz`,
 * `findDocuments`'s `created_at`/`updated_at`, and the audit log's
 * `occurredAt`), so a malformed value must not fall through as a silent
 * `Invalid Date` — it throws instead (task 13b §M2; see
 * `packages/db-postgres/src/modules/storage/normalize-row.ts`'s `toDate`
 * for the pg-side equivalent of this guard). `context` is optional and
 * purely cosmetic — it names which column the caller is coercing in the
 * thrown message; omitted call sites still get a safe, if less specific,
 * error instead of a silently wrong `Date`.
 */
export function toDate(value: string | Date | null | undefined, context?: string): Date | null {
  if (value == null) return null
  if (value instanceof Date) return value
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `toDate: ${context ?? 'value'} is not a parseable timestamp — got ${JSON.stringify(value)}`
    )
  }
  return date
}

/**
 * Read the affected-row count off a drizzle mysql2 `update()`/`delete()`
 * result. MySQL has no `RETURNING`, so every guarded write in this adapter
 * (optimistic-concurrency `UPDATE`/`DELETE` gates, bulk-mutation counts)
 * uses this as its accept/reject or count signal instead. mysql2 resolves
 * these to a `[ResultSetHeader, FieldPacket[]]` tuple — `affectedRows`
 * lives on the first element, not `.rowCount` the way pg's driver shapes
 * it (confirmed live against the test database; see
 * `storage-commands.ts`'s `archivePublishedVersions` docblock for the
 * original finding). Centralised here so the admin repositories (`../admin/
 * *.ts`) share one cast instead of repeating it inline at every call site.
 */
export function affectedRowCount(result: unknown): number {
  return (result as [{ affectedRows: number }, unknown])[0]?.affectedRows ?? 0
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
