/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The document columns a read can sort by, in one place.
 *
 * A sort can name a collection field or one of a few columns every document
 * has. The names of those columns are needed by the sort parser, by the
 * validation of `defaultSort` and `itemViewSort`, by the host's list reads and
 * by each storage adapter. Each of them imports the lists below, so they
 * cannot disagree about which names exist.
 *
 * `path` is not a storage sort column. A document's path lives in its own
 * table and is resolved per locale, so the adapters have no version-row
 * column to order by. A configured `defaultSort` or `itemViewSort` may not
 * name it. A request-time sort still parses `path` and falls back to
 * {@link FALLBACK_STORAGE_SORT_COLUMN}; that permissive behaviour is kept for
 * now.
 */

/** Every name a sort may use for a document column, mapped to its column. */
export const DOCUMENT_SORT_COLUMNS: Readonly<Record<string, string>> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  path: 'path',
  created_at: 'created_at',
  updated_at: 'updated_at',
  orderKey: 'order_key',
  order_key: 'order_key',
}

/**
 * The document column names an admin `defaultSort` or `itemViewSort` may
 * use, in addition to a top-level schema field. Each maps to a column
 * storage can order by.
 */
export const CONFIGURABLE_DOCUMENT_SORT_NAMES = ['createdAt', 'updatedAt'] as const

/** The columns a storage adapter can order documents by. */
const STORAGE_SORT_COLUMNS = ['created_at', 'updated_at', 'order_key', 'document_id'] as const

type StorageSortColumn = (typeof STORAGE_SORT_COLUMNS)[number]

/** The column an adapter orders by when asked for one it cannot sort. */
const FALLBACK_STORAGE_SORT_COLUMN: StorageSortColumn = 'created_at'

/**
 * The storage column to order by for a requested document-level sort.
 * Returns the fallback for `path` and for any name that is not a storage
 * sort column.
 */
export function resolveStorageSortColumn(orderBy: string): StorageSortColumn {
  return (STORAGE_SORT_COLUMNS as readonly string[]).includes(orderBy)
    ? (orderBy as StorageSortColumn)
    : FALLBACK_STORAGE_SORT_COLUMN
}
