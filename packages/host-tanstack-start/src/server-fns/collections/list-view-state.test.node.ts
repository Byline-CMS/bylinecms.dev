/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import {
  defaultSortFieldNames,
  resolveConfiguredSort,
  resolveListViewState,
  sortableFieldNames,
  usableListParams,
} from './list-view-state.js'

const base = {
  params: {},
  preference: null,
  orderable: false,
  sortableFields: ['title', 'summary', 'created_at', 'updated_at'],
  configuredSort: undefined,
}

describe('resolveListViewState', () => {
  it('defaults to page size 15 and no sort when nothing is set', () => {
    expect(resolveListViewState({ ...base })).toEqual({ pageSize: 15 })
  })

  it('lets explicit URL params win over preference and configured sort', () => {
    const result = resolveListViewState({
      ...base,
      params: { page_size: 15, order: 'title', desc: false },
      preference: { page_size: 100, order: 'summary', desc: true },
      configuredSort: { order: 'created_at', desc: true },
    })
    expect(result).toEqual({
      pageSize: 15,
      sort: { title: 'asc' },
      metaOrder: 'title',
      metaDesc: false,
    })
  })

  describe('a URL order the collection cannot sort by', () => {
    const isSortable = (name: string) => name === 'title' || name === 'summary'

    it('is discarded with its direction, and a usable one is kept', () => {
      expect(usableListParams({ page_size: 20, order: 'path', desc: false }, isSortable)).toEqual({
        page_size: 20,
        order: undefined,
        desc: undefined,
      })
      const usable = { page_size: 20, order: 'title', desc: false }
      expect(usableListParams(usable, isSortable)).toBe(usable)
      expect(usableListParams({ page_size: 20 }, isSortable)).toEqual({ page_size: 20 })
    })

    // The list read loads the stored preference only when a param is absent.
    // With a page size and an unusable order both in the URL, the order must
    // count as absent so the preference is loaded and applied.
    it('counts as absent, so the stored preference is loaded and wins over the configured default', () => {
      const params = usableListParams({ page_size: 20, order: 'path' }, isSortable)
      expect(params.page_size == null || params.order == null).toBe(true)
      expect(
        resolveListViewState({
          ...base,
          params,
          preference: { order: 'title', desc: false },
          configuredSort: { order: 'createdAt', desc: true },
        })
      ).toEqual({ pageSize: 20, sort: { title: 'asc' }, metaOrder: 'title', metaDesc: false })
    })

    it('falls through to no sort when nothing else is set', () => {
      const params = usableListParams({ order: 'no-such-field' }, isSortable)
      expect(resolveListViewState({ ...base, params })).toEqual({ pageSize: 15 })
    })
  })

  it('preserves the pre-existing "omitted desc means descending" param semantics', () => {
    const result = resolveListViewState({ ...base, params: { order: 'title' } })
    expect(result.sort).toEqual({ title: 'desc' })
    // meta passthrough stays exactly what the URL carried (undefined here).
    expect(result.metaOrder).toBe('title')
    expect(result.metaDesc).toBeUndefined()
  })

  it('applies the preference on a params-less landing', () => {
    const result = resolveListViewState({
      ...base,
      preference: { page_size: 50, order: 'title', desc: true },
    })
    expect(result).toEqual({
      pageSize: 50,
      sort: { title: 'desc' },
      metaOrder: 'title',
      metaDesc: true,
    })
  })

  it('skips a stale preference order and falls through to configuredSort', () => {
    const result = resolveListViewState({
      ...base,
      preference: { order: 'removed_field', desc: true },
      configuredSort: { order: 'created_at', desc: true },
    })
    expect(result.sort).toEqual({ created_at: 'desc' })
    expect(result.metaOrder).toBe('created_at')
  })

  it('ignores an out-of-range or non-integer preference page_size', () => {
    expect(resolveListViewState({ ...base, preference: { page_size: 0 } }).pageSize).toBe(15)
    expect(resolveListViewState({ ...base, preference: { page_size: 999 } }).pageSize).toBe(15)
    expect(resolveListViewState({ ...base, preference: { page_size: 12.5 } }).pageSize).toBe(15)
  })

  it('applies page_size but never sort preferences on orderable collections', () => {
    const result = resolveListViewState({
      ...base,
      orderable: true,
      preference: { page_size: 50, order: 'title', desc: true },
    })
    expect(result).toEqual({ pageSize: 50, sort: { order_key: 'asc' } })
  })

  it('still lets explicit params override the drag order on orderable collections', () => {
    const result = resolveListViewState({
      ...base,
      orderable: true,
      params: { order: 'title', desc: true },
    })
    expect(result.sort).toEqual({ title: 'desc' })
  })

  it('combines a page_size-only preference with configuredSort', () => {
    const result = resolveListViewState({
      ...base,
      preference: { page_size: 30 },
      configuredSort: { order: 'created_at', desc: true },
    })
    expect(result).toEqual({
      pageSize: 30,
      sort: { created_at: 'desc' },
      metaOrder: 'created_at',
      metaDesc: true,
    })
  })
})

describe('sortableFieldNames', () => {
  it('keeps scalar-store fields plus system columns; drops structure, json, file, and relation fields', () => {
    const fields = [
      { name: 'title', type: 'text' },
      { name: 'viewCount', type: 'integer' },
      { name: 'publishedOn', type: 'datetime' },
      { name: 'featured', type: 'checkbox' },
      { name: 'content', type: 'blocks' },
      { name: 'gallery', type: 'array' },
      { name: 'body', type: 'richText' },
      { name: 'featureImage', type: 'image' },
      { name: 'category', type: 'relation' },
      { name: 'meta', type: 'group' },
    ]
    expect(sortableFieldNames(fields)).toEqual([
      'title',
      'viewCount',
      'publishedOn',
      'featured',
      'created_at',
      'updated_at',
    ])
  })

  it('returns only the system columns for a collection with no sortable fields', () => {
    expect(sortableFieldNames([{ name: 'content', type: 'blocks' }])).toEqual([
      'created_at',
      'updated_at',
    ])
  })
})

describe('resolveConfiguredSort', () => {
  const allowed = defaultSortFieldNames([{ name: 'title' }, { name: 'summary' }])

  it('uses the server-registered admin config when present', () => {
    expect(
      resolveConfiguredSort(
        { defaultSort: { field: 'title', direction: 'desc' } },
        { order: 'summary', desc: false },
        allowed
      )
    ).toEqual({ order: 'title', desc: true })
  })

  it('falls back to the loader-sent default when the server has no admin config', () => {
    expect(resolveConfiguredSort(null, { order: 'title', desc: false }, allowed)).toEqual({
      order: 'title',
      desc: false,
    })
  })

  // Boot validation accepts any top-level field as a default sort, so a
  // group, array or blocks field can be configured. Storage cannot order by
  // one, and strict query validation would refuse it.
  it('drops a configured default the collection cannot sort by, warm and cold', () => {
    const isSortable = (name: string) => name !== 'content'
    const withStructure = defaultSortFieldNames([{ name: 'title' }, { name: 'content' }])
    expect(withStructure).toContain('content')

    const warm = resolveConfiguredSort(
      { defaultSort: { field: 'content', direction: 'asc' } },
      null,
      withStructure,
      isSortable
    )
    const cold = resolveConfiguredSort(
      null,
      { order: 'content', desc: false },
      withStructure,
      isSortable
    )
    expect(warm).toBeUndefined()
    expect(cold).toBeUndefined()

    // A sortable default is unaffected.
    expect(
      resolveConfiguredSort({ defaultSort: { field: 'title' } }, null, withStructure, isSortable)
    ).toEqual({ order: 'title', desc: false })
    expect(
      resolveConfiguredSort(null, { order: 'title', desc: true }, withStructure, isSortable)
    ).toEqual({ order: 'title', desc: true })
  })

  it('ignores a loader-sent default of path, which boot validation rejects', () => {
    expect(resolveConfiguredSort(null, { order: 'path', desc: false }, allowed)).toBeUndefined()
  })

  // Cold (no server admin config, loader-sent default) and warm (server admin
  // config registered) must resolve identically for every name boot
  // validation accepts, including the document columns.
  for (const field of ['title', 'createdAt', 'updatedAt']) {
    for (const direction of ['asc', 'desc'] as const) {
      it(`resolves ${field} ${direction} the same on a cold and a warm server`, () => {
        const warm = resolveConfiguredSort({ defaultSort: { field, direction } }, null, allowed)
        const cold = resolveConfiguredSort(
          null,
          { order: field, desc: direction === 'desc' },
          allowed
        )
        expect(cold).toEqual(warm)
        expect(cold).toEqual({ order: field, desc: direction === 'desc' })
      })
    }
  }

  it('ignores a loader-sent default that boot validation would reject', () => {
    expect(resolveConfiguredSort(null, { order: 'body', desc: true }, allowed)).toBeUndefined()
    expect(resolveConfiguredSort(null, { order: 42, desc: true }, allowed)).toBeUndefined()
  })

  it('leaves a stored preference ahead of the loader-sent default', () => {
    const configuredSort = resolveConfiguredSort(null, { order: 'title', desc: false }, allowed)
    const result = resolveListViewState({
      ...base,
      preference: { order: 'summary', desc: true },
      configuredSort,
    })
    expect(result.sort).toEqual({ summary: 'desc' })
  })
})
