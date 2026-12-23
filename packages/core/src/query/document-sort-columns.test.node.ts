/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import {
  CONFIGURABLE_DOCUMENT_SORT_NAMES,
  DOCUMENT_SORT_COLUMNS,
  resolveStorageSortColumn,
} from './document-sort-columns.js'

describe('document sort columns', () => {
  it('maps every configurable name to a column', () => {
    for (const name of CONFIGURABLE_DOCUMENT_SORT_NAMES) {
      expect(DOCUMENT_SORT_COLUMNS[name]).toBeTypeOf('string')
    }
  })

  it('maps each name to a column storage can sort by, except path', () => {
    const unsortable = Object.entries(DOCUMENT_SORT_COLUMNS)
      .filter(([, column]) => resolveStorageSortColumn(column) !== column)
      .map(([name]) => name)
    expect(unsortable).toEqual(['path'])
  })

  it('resolves storage sort columns to themselves', () => {
    for (const column of ['created_at', 'updated_at', 'order_key', 'document_id']) {
      expect(resolveStorageSortColumn(column)).toBe(column)
    }
  })

  it('falls back to creation time for path and for an unknown name', () => {
    expect(resolveStorageSortColumn('path')).toBe('created_at')
    expect(resolveStorageSortColumn('title')).toBe('created_at')
    expect(resolveStorageSortColumn('constructor')).toBe('created_at')
  })
})
