/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { defineCollection, defineWorkflow } from '../@types/collection-types.js'
import {
  isSortableName,
  mergePredicates,
  parsePredicateFilters,
  parseSort,
  parseWhere,
} from './parse-where.js'
import type { CollectionDefinition } from '../@types/collection-types.js'

const testCollection = defineCollection({
  path: 'test-articles',
  labels: { singular: 'Article', plural: 'Articles' },
  workflow: defineWorkflow({
    draft: { label: 'Draft', verb: 'Revert to Draft' },
    published: { label: 'Published', verb: 'Publish' },
  }),
  fields: [
    { name: 'title', type: 'text', label: 'Title', localized: true },
    { name: 'summary', type: 'textArea', label: 'Summary', localized: true },
    { name: 'views', type: 'integer', label: 'Views', optional: true },
    { name: 'rating', type: 'float', label: 'Rating', optional: true },
    { name: 'featured', type: 'checkbox', label: 'Featured', optional: true },
    { name: 'published_at', type: 'datetime', label: 'Published At', optional: true },
    {
      name: 'category',
      type: 'relation',
      label: 'Category',
      targetCollection: 'test-categories',
      optional: true,
    },
    {
      name: 'tags',
      type: 'relation',
      label: 'Tags',
      targetCollection: 'test-categories',
      hasMany: true,
      optional: true,
    },
  ],
})

const categoriesCollection = defineCollection({
  path: 'test-categories',
  labels: { singular: 'Category', plural: 'Categories' },
  workflow: defineWorkflow({
    draft: { label: 'Draft', verb: 'Revert to Draft' },
    published: { label: 'Published', verb: 'Publish' },
  }),
  fields: [
    { name: 'name', type: 'text', label: 'Name', localized: true },
    // `slug`, not `path` — `path` is a reserved key that resolves to the
    // target document's `byline_document_paths` row inside a nested
    // sub-clause (same precedence as the top level), so a real `path`
    // field would be unreachable through the where clause.
    { name: 'slug', type: 'text', label: 'Slug' },
    {
      name: 'parent',
      type: 'relation',
      label: 'Parent',
      targetCollection: 'test-categories',
      optional: true,
    },
  ],
})

const collections: CollectionDefinition[] = [testCollection, categoriesCollection]

/** Stub resolver keyed to deterministic string ids for assertions. */
const resolveCollectionId = async (path: string) => `id-${path}`
const ctx = { collections, resolveCollectionId }

// ---------------------------------------------------------------------------
// parseWhere
// ---------------------------------------------------------------------------

describe('parseWhere', () => {
  it('should return empty result for undefined where', async () => {
    const result = await parseWhere(undefined, testCollection)
    expect(result.filters).toEqual([])
    expect(result.status).toBeUndefined()
    expect(result.query).toBeUndefined()
    expect(result.pathFilter).toBeUndefined()
  })

  it('should extract status as a document-level condition', async () => {
    const result = await parseWhere({ status: 'published' }, testCollection)
    expect(result.status).toBe('published')
    expect(result.filters).toEqual([])
  })

  it('should extract query as a document-level condition', async () => {
    const result = await parseWhere({ query: 'search term' }, testCollection)
    expect(result.query).toBe('search term')
    expect(result.filters).toEqual([])
  })

  it('should extract path with bare value as a document-level $eq filter', async () => {
    const result = await parseWhere({ path: 'hello-world' }, testCollection)
    expect(result.pathFilter).toEqual({ operator: '$eq', value: 'hello-world' })
    expect(result.filters).toEqual([])
  })

  it('should extract path with $contains operator', async () => {
    const result = await parseWhere({ path: { $contains: 'news' } }, testCollection)
    expect(result.pathFilter).toEqual({ operator: '$contains', value: 'news' })
  })

  it('should normalise bare value to $eq for text fields', async () => {
    const result = await parseWhere({ title: 'Hello' }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'title',
      storeType: 'text',
      valueColumn: 'value',
      operator: '$eq',
      value: 'Hello',
      localized: true,
    })
  })

  it('should resolve $contains on a text field', async () => {
    const result = await parseWhere({ title: { $contains: 'launch' } }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'title',
      storeType: 'text',
      valueColumn: 'value',
      operator: '$contains',
      value: 'launch',
      localized: true,
    })
  })

  it('should resolve integer fields to numeric store with value_integer column', async () => {
    const result = await parseWhere({ views: { $gte: 100 } }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'views',
      storeType: 'numeric',
      valueColumn: 'value_integer',
      operator: '$gte',
      value: 100,
      localized: false,
    })
  })

  it('should resolve float fields to numeric store with value_float column', async () => {
    const result = await parseWhere({ rating: { $gt: 4.5 } }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'rating',
      storeType: 'numeric',
      valueColumn: 'value_float',
      operator: '$gt',
      value: 4.5,
      localized: false,
    })
  })

  it('should resolve checkbox fields to boolean store', async () => {
    const result = await parseWhere({ featured: true }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'featured',
      storeType: 'boolean',
      valueColumn: 'value',
      operator: '$eq',
      value: true,
      localized: false,
    })
  })

  it('should resolve datetime fields to datetime store', async () => {
    const result = await parseWhere(
      { published_at: { $gte: '2026-01-01T00:00:00Z' } },
      testCollection
    )
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'published_at',
      storeType: 'datetime',
      valueColumn: 'value_timestamp_tz',
      operator: '$gte',
      value: '2026-01-01T00:00:00Z',
      localized: false,
    })
  })

  it('should handle $in operator', async () => {
    const result = await parseWhere({ title: { $in: ['Hello', 'World'] } }, testCollection)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'title',
      storeType: 'text',
      valueColumn: 'value',
      operator: '$in',
      value: ['Hello', 'World'],
      localized: true,
    })
  })

  it('should handle mixed document-level and field-level conditions', async () => {
    const result = await parseWhere(
      {
        status: 'published',
        query: 'search',
        title: { $contains: 'launch' },
        views: { $gte: 50 },
      },
      testCollection
    )

    expect(result.status).toBe('published')
    expect(result.query).toBe('search')
    expect(result.filters).toHaveLength(2)
    const fieldNames = result.filters.flatMap((f) => (f.kind === 'field' ? [f.fieldName] : []))
    expect(fieldNames.sort()).toEqual(['title', 'views'])
  })

  it('should skip unknown field names silently', async () => {
    const result = await parseWhere({ nonexistent: 'value' }, testCollection)
    expect(result.filters).toEqual([])
  })

  it('should handle null values', async () => {
    const result = await parseWhere({ title: null }, testCollection)
    expect(result.filters).toHaveLength(1)
    const f = result.filters[0]!
    if (f.kind !== 'field') throw new Error('expected field filter')
    expect(f.operator).toBe('$eq')
    expect(f.value).toBeNull()
  })

  // -------------------------------------------------------------------------
  // Relation sub-where
  // -------------------------------------------------------------------------

  it('should treat bare string on a relation field as $eq on targetDocumentId', async () => {
    const result = await parseWhere({ category: 'some-category-doc-id' }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'category',
      storeType: 'relation',
      valueColumn: 'target_document_id',
      operator: '$eq',
      value: 'some-category-doc-id',
      localized: false,
    })
  })

  it('should treat an operator-object on a relation field as a scalar filter', async () => {
    const result = await parseWhere({ category: { $in: ['cat-a', 'cat-b'] } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'field',
      fieldName: 'category',
      storeType: 'relation',
      valueColumn: 'target_document_id',
      operator: '$in',
      value: ['cat-a', 'cat-b'],
      localized: false,
    })
  })

  it('should emit a RelationFilter for a nested plain-object sub-where (field key)', async () => {
    const result = await parseWhere({ category: { slug: 'news' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'category',
      targetCollectionId: 'id-test-categories',
      nested: [
        {
          kind: 'field',
          fieldName: 'slug',
          storeType: 'text',
          valueColumn: 'value',
          operator: '$eq',
          value: 'news',
          localized: false,
        },
      ],
    })
  })

  it('promotes `path` inside a nested sub-where to a DocumentColumnFilter', async () => {
    // Reserved-key precedence: `path` inside a relation sub-clause maps to
    // the target document's `byline_document_paths` row, never to a field
    // of the same name. The adapter resolves it via a `pathProjection`
    // subquery scoped to the inner relation hop's `td${depth}.document_id`.
    const result = await parseWhere({ category: { path: 'news' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'category',
      targetCollectionId: 'id-test-categories',
      nested: [
        {
          kind: 'docColumn',
          column: 'path',
          operator: '$eq',
          value: 'news',
        },
      ],
    })
  })

  it('promotes `status` inside a nested sub-where to a DocumentColumnFilter', async () => {
    const result = await parseWhere({ category: { status: 'draft' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'category',
      targetCollectionId: 'id-test-categories',
      nested: [
        {
          kind: 'docColumn',
          column: 'status',
          operator: '$eq',
          value: 'draft',
        },
      ],
    })
  })

  it('drops `query` inside a nested sub-where (no nested filter emitted)', async () => {
    // Same rationale as `query` inside a combinator: text search has no
    // sensible composition through a relation hop.
    const result = await parseWhere({ category: { query: 'news' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    const relation = result.filters[0]
    expect(relation?.kind).toBe('relation')
    if (relation?.kind !== 'relation') return
    expect(relation.nested).toEqual([])
  })

  it('should support operator objects inside a nested sub-where', async () => {
    const result = await parseWhere(
      { category: { name: { $contains: 'news' } } },
      testCollection,
      ctx
    )
    const relation = result.filters[0]
    expect(relation?.kind).toBe('relation')
    if (relation?.kind !== 'relation') return
    expect(relation.nested).toEqual([
      {
        kind: 'field',
        fieldName: 'name',
        storeType: 'text',
        valueColumn: 'value',
        operator: '$contains',
        value: 'news',
        localized: true,
      },
    ])
  })

  it('should recurse into multi-hop relation sub-wheres', async () => {
    const result = await parseWhere({ category: { parent: { slug: 'news' } } }, testCollection, ctx)
    const top = result.filters[0]
    expect(top?.kind).toBe('relation')
    if (top?.kind !== 'relation') return
    expect(top.fieldName).toBe('category')
    expect(top.targetCollectionId).toBe('id-test-categories')
    expect(top.nested).toHaveLength(1)

    const inner = top.nested[0]
    expect(inner?.kind).toBe('relation')
    if (inner?.kind !== 'relation') return
    expect(inner.fieldName).toBe('parent')
    expect(inner.targetCollectionId).toBe('id-test-categories')
    expect(inner.nested).toEqual([
      {
        kind: 'field',
        fieldName: 'slug',
        storeType: 'text',
        valueColumn: 'value',
        operator: '$eq',
        value: 'news',
        localized: false,
      },
    ])
  })

  it('recurses multi-hop with the doc-column form (target.path at depth 2)', async () => {
    const result = await parseWhere({ category: { parent: { path: 'news' } } }, testCollection, ctx)
    const top = result.filters[0]
    expect(top?.kind).toBe('relation')
    if (top?.kind !== 'relation') return
    expect(top.nested).toHaveLength(1)
    const inner = top.nested[0]
    expect(inner?.kind).toBe('relation')
    if (inner?.kind !== 'relation') return
    expect(inner.nested).toEqual([
      {
        kind: 'docColumn',
        column: 'path',
        operator: '$eq',
        value: 'news',
      },
    ])
  })

  it('should skip nested sub-where when ctx is not provided', async () => {
    const result = await parseWhere({ category: { path: 'news' } }, testCollection)
    expect(result.filters).toEqual([])
  })

  it('should skip nested sub-where when target collection is not registered', async () => {
    const lonelyCollection = defineCollection({
      path: 'lonely',
      labels: { singular: 'Lonely', plural: 'Lonelies' },
      workflow: defineWorkflow({
        draft: { label: 'Draft', verb: 'Revert to Draft' },
        published: { label: 'Published', verb: 'Publish' },
      }),
      fields: [
        {
          name: 'ghost',
          type: 'relation',
          label: 'Ghost',
          targetCollection: 'not-registered',
          optional: true,
        },
      ],
    })
    const result = await parseWhere({ ghost: { path: 'x' } }, lonelyCollection, {
      collections: [lonelyCollection],
      resolveCollectionId,
    })
    expect(result.filters).toEqual([])
  })

  it('should compose ordinary filters alongside a relation sub-where', async () => {
    const result = await parseWhere(
      {
        title: { $contains: 'launch' },
        category: { path: 'news' },
      },
      testCollection,
      ctx
    )
    expect(result.filters).toHaveLength(2)
    const kinds = result.filters.map((f) => f.kind).sort()
    expect(kinds).toEqual(['field', 'relation'])
  })
})

// ---------------------------------------------------------------------------
// parseSort
// ---------------------------------------------------------------------------

describe('parseSort', () => {
  it('should default to created_at desc when no sort provided', () => {
    const result = parseSort(undefined, testCollection)
    expect(result.orderBy).toBe('created_at')
    expect(result.orderDirection).toBe('desc')
    expect(result.fieldSort).toBeUndefined()
  })

  it('should default to created_at desc for empty object', () => {
    const result = parseSort({}, testCollection)
    expect(result.orderBy).toBe('created_at')
    expect(result.orderDirection).toBe('desc')
  })

  it('should map camelCase createdAt to document-level column', () => {
    const result = parseSort({ createdAt: 'asc' }, testCollection)
    expect(result.orderBy).toBe('created_at')
    expect(result.orderDirection).toBe('asc')
    expect(result.fieldSort).toBeUndefined()
  })

  it('should return field sort for a text field', () => {
    const result = parseSort({ title: 'asc' }, testCollection)
    expect(result.fieldSort).toEqual({
      fieldName: 'title',
      storeType: 'text',
      valueColumn: 'value',
      direction: 'asc',
      localized: true,
    })
    expect(result.orderBy).toBeUndefined()
  })

  it('should return field sort for a numeric field', () => {
    const result = parseSort({ views: 'desc' }, testCollection)
    expect(result.fieldSort).toEqual({
      fieldName: 'views',
      storeType: 'numeric',
      valueColumn: 'value_integer',
      direction: 'desc',
      localized: false,
    })
  })

  it('should fall back to created_at for unknown field name', () => {
    const result = parseSort({ nonexistent: 'asc' }, testCollection)
    expect(result.orderBy).toBe('created_at')
    expect(result.orderDirection).toBe('desc')
    expect(result.fieldSort).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// The field's current `localized` flag (spec 4.4)
// ---------------------------------------------------------------------------

describe('parseWhere / parseSort — the current localized flag', () => {
  // An omitted flag selects the adapters' legacy locale arms, so the parser
  // must always set an explicit boolean — `false` included.
  it('sets localized: true on a filter for a localized field', async () => {
    const result = await parseWhere({ title: 'x' }, testCollection)
    expect(result.filters[0]).toMatchObject({ kind: 'field', fieldName: 'title', localized: true })
  })

  it('sets localized: false, not omitted, on a filter for a shared field', async () => {
    const result = await parseWhere({ views: 3 }, testCollection)
    const filter = result.filters[0]
    expect(filter?.kind).toBe('field')
    if (filter?.kind !== 'field') return
    expect(filter.localized).toBe(false)
  })

  it('sets localized: false on a scalar filter on a relation field', async () => {
    const result = await parseWhere({ category: 'abc' }, testCollection)
    const filter = result.filters[0]
    if (filter?.kind !== 'field') throw new Error('expected a field filter')
    expect(filter.localized).toBe(false)
  })

  it('sets localized on every filter in a combinator', async () => {
    const result = await parseWhere({ $or: [{ title: 'x' }, { views: 3 }] }, testCollection)
    const group = result.filters[0]
    if (group?.kind !== 'or') throw new Error('expected an or group')
    expect(group.children.map((c) => (c.kind === 'field' ? c.localized : 'n/a'))).toEqual([
      true,
      false,
    ])
  })

  it('sets localized on a relation sub-filter nested filter from the target definition', async () => {
    const result = await parseWhere({ category: { name: 'x', slug: 'y' } }, testCollection, ctx)
    const relation = result.filters[0]
    if (relation?.kind !== 'relation') throw new Error('expected a relation filter')
    expect(relation.nested).toEqual([
      expect.objectContaining({ kind: 'field', fieldName: 'name', localized: true }),
      expect.objectContaining({ kind: 'field', fieldName: 'slug', localized: false }),
    ])
    for (const nested of relation.nested) {
      if (nested.kind === 'field') expect(typeof nested.localized).toBe('boolean')
    }
  })

  it('sets localized: true on a sort for a localized field', () => {
    const result = parseSort({ title: 'asc' }, testCollection)
    expect(result.fieldSort?.localized).toBe(true)
  })

  it('sets localized: false, not omitted, on a sort for a shared field', () => {
    const result = parseSort({ views: 'desc' }, testCollection)
    expect(result.fieldSort).toHaveProperty('localized', false)
  })
})

// ---------------------------------------------------------------------------
// $and / $or combinators
// ---------------------------------------------------------------------------

describe('parseWhere — combinators', () => {
  it('flattens a top-level $and into the implicit-AND filter list', async () => {
    const result = await parseWhere(
      { $and: [{ title: 'Hello' }, { views: { $gte: 100 } }] },
      testCollection
    )
    expect(result.filters).toHaveLength(2)
    expect(result.filters[0]).toMatchObject({ kind: 'field', fieldName: 'title' })
    expect(result.filters[1]).toMatchObject({ kind: 'field', fieldName: 'views' })
  })

  it('wraps a top-level $or in a single combinator node', async () => {
    const result = await parseWhere(
      { $or: [{ title: 'Hello' }, { views: { $gte: 100 } }] },
      testCollection
    )
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toMatchObject({
      kind: 'or',
      children: [
        { kind: 'field', fieldName: 'title' },
        { kind: 'field', fieldName: 'views' },
      ],
    })
  })

  it('wraps multi-key $or branches in a nested AND combinator', async () => {
    const result = await parseWhere(
      {
        $or: [{ title: 'Hello', featured: true }, { views: { $gte: 100 } }],
      },
      testCollection
    )
    expect(result.filters).toHaveLength(1)
    const top = result.filters[0]!
    expect(top.kind).toBe('or')
    if (top.kind !== 'or') return
    expect(top.children).toHaveLength(2)
    expect(top.children[0]).toMatchObject({
      kind: 'and',
      children: [
        { kind: 'field', fieldName: 'title' },
        { kind: 'field', fieldName: 'featured' },
      ],
    })
    expect(top.children[1]).toMatchObject({ kind: 'field', fieldName: 'views' })
  })

  it('combines field predicates and combinators at the same level', async () => {
    const result = await parseWhere(
      {
        featured: true,
        $or: [{ title: 'Hello' }, { title: 'World' }],
      },
      testCollection
    )
    expect(result.filters).toHaveLength(2)
    expect(result.filters[0]).toMatchObject({ kind: 'field', fieldName: 'featured' })
    expect(result.filters[1]).toMatchObject({ kind: 'or' })
  })

  it('skips empty $or branches that parse to no filters', async () => {
    const result = await parseWhere(
      {
        $or: [
          { title: 'Hello' },
          // unknown-field branch — parser drops it, leaving an empty group
          { nonexistent: 'value' },
        ],
      },
      testCollection
    )
    expect(result.filters).toHaveLength(1)
    const top = result.filters[0]!
    expect(top.kind).toBe('or')
    if (top.kind !== 'or') return
    // Only the title branch survives.
    expect(top.children).toHaveLength(1)
    expect(top.children[0]).toMatchObject({ kind: 'field', fieldName: 'title' })
  })

  it('drops a $or whose every branch is empty', async () => {
    const result = await parseWhere(
      {
        $or: [{ nonexistent: 'a' }, { alsoNonexistent: 'b' }],
      },
      testCollection
    )
    // No combinator emitted — would have meant "OR of nothing", a semantic
    // landmine if compiled to SQL.
    expect(result.filters).toEqual([])
  })

  it.each(['$and', '$or'])('rejects a non-array %s value', async (key) => {
    await expect(
      parseWhere(
        // biome-ignore lint/suspicious/noExplicitAny: deliberately malformed input
        { [key]: { title: 'Hello' } } as any,
        testCollection
      )
    ).rejects.toThrow(`${key} must be an array of predicates`)
  })

  it('nests $or inside $and correctly', async () => {
    const result = await parseWhere(
      {
        $and: [{ featured: true }, { $or: [{ title: 'a' }, { title: 'b' }] }],
      },
      testCollection
    )
    // $and flattens to two top-level filters.
    expect(result.filters).toHaveLength(2)
    expect(result.filters[0]).toMatchObject({ kind: 'field', fieldName: 'featured' })
    expect(result.filters[1]).toMatchObject({
      kind: 'or',
      children: [
        { kind: 'field', fieldName: 'title' },
        { kind: 'field', fieldName: 'title' },
      ],
    })
  })

  it('emits a docColumn filter when status appears inside an $or', async () => {
    const result = await parseWhere(
      {
        $or: [{ status: 'published' }, { status: 'draft', title: 'Hello' }],
      },
      testCollection
    )
    // Top-level $or stays as a single combinator wrapping each branch.
    expect(result.filters).toHaveLength(1)
    const top = result.filters[0]!
    expect(top.kind).toBe('or')
    if (top.kind !== 'or') return
    expect(top.children).toHaveLength(2)
    // First branch: just a status check, downshifted from reserved key.
    expect(top.children[0]).toMatchObject({
      kind: 'docColumn',
      column: 'status',
      operator: '$eq',
      value: 'published',
    })
    // Second branch has both a status check and a title filter — wrapped
    // in an inner `and` so the outer `or` sees one node per branch.
    expect(top.children[1]).toMatchObject({ kind: 'and' })
    if (top.children[1]?.kind !== 'and') return
    expect(top.children[1].children).toHaveLength(2)
    expect(top.children[1].children[0]).toMatchObject({
      kind: 'docColumn',
      column: 'status',
      value: 'draft',
    })
    expect(top.children[1].children[1]).toMatchObject({ kind: 'field', fieldName: 'title' })
    // None of the combinator-internal status writes should leak into
    // `result.status` — that's reserved for top-level scalar filters.
    expect(result.status).toBeUndefined()
  })

  it('emits a docColumn filter when path appears inside an $or', async () => {
    const result = await parseWhere(
      { $or: [{ path: 'a' }, { path: { $contains: 'b' } }] },
      testCollection
    )
    expect(result.pathFilter).toBeUndefined() // not the top-level reserved form
    const top = result.filters[0]!
    expect(top.kind).toBe('or')
    if (top.kind !== 'or') return
    expect(top.children[0]).toMatchObject({
      kind: 'docColumn',
      column: 'path',
      operator: '$eq',
      value: 'a',
    })
    expect(top.children[1]).toMatchObject({
      kind: 'docColumn',
      column: 'path',
      operator: '$contains',
      value: 'b',
    })
  })

  it('still treats top-level status / path as the reserved scalar form', async () => {
    // Sanity: outside a combinator, status and path go on the ParsedWhere
    // top-level slots and emit no DocumentFilter.
    const result = await parseWhere({ status: 'published', path: 'foo' }, testCollection)
    expect(result.status).toBe('published')
    expect(result.pathFilter).toEqual({ operator: '$eq', value: 'foo' })
    expect(result.filters).toEqual([])
  })

  it('parses combinators inside a nested relation sub-where', async () => {
    // Inside the nested sub-where: `name` is a real field on the target
    // (resolves to a FieldFilter) and `path` is a reserved key that
    // downshifts to a `DocumentColumnFilter` against the target version's
    // path column. Inside an `$or` either side composes — the OR is
    // emitted as a CombinatorFilter wrapping both children.
    const result = await parseWhere(
      {
        category: {
          $or: [{ name: 'News' }, { path: 'announcements' }],
        },
      },
      testCollection,
      ctx
    )
    expect(result.filters).toHaveLength(1)
    const rel = result.filters[0]!
    expect(rel.kind).toBe('relation')
    if (rel.kind !== 'relation') return
    expect(rel.nested).toHaveLength(1)
    expect(rel.nested[0]).toMatchObject({
      kind: 'or',
      children: [
        { kind: 'field', fieldName: 'name' },
        { kind: 'docColumn', column: 'path', operator: '$eq', value: 'announcements' },
      ],
    })
  })
})

// ---------------------------------------------------------------------------
// parseWhere — `id` reserved key
// ---------------------------------------------------------------------------
//
// `id` is the logical document id (`document_id` on the current-documents
// view). It is reserved at every scope and always downshifts to a
// `DocumentColumnFilter` — no top-level scalar form like `status` /
// `pathFilter`, because `id` is a plain column comparable directly.

describe('parseWhere — `id` reserved key', () => {
  it('emits a docColumn filter for a bare top-level `id` value', async () => {
    const result = await parseWhere({ id: 'doc-123' }, testCollection)
    expect(result.filters).toEqual([
      { kind: 'docColumn', column: 'id', operator: '$eq', value: 'doc-123' },
    ])
  })

  it('emits a docColumn filter with array value for top-level `id: { $in }`', async () => {
    // The headline use case — batch lookup by a list of document ids.
    // Value passes through verbatim (no `String(...)` coercion) so the
    // array survives to the adapter's `$in` SQL builder.
    const ids = ['doc-1', 'doc-2', 'doc-3']
    const result = await parseWhere({ id: { $in: ids } }, testCollection)
    expect(result.filters).toEqual([
      { kind: 'docColumn', column: 'id', operator: '$in', value: ids },
    ])
  })

  it('emits a docColumn filter for `id` inside an $or combinator', async () => {
    const result = await parseWhere({ $or: [{ id: 'doc-a' }, { id: 'doc-b' }] }, testCollection)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toMatchObject({
      kind: 'or',
      children: [
        { kind: 'docColumn', column: 'id', operator: '$eq', value: 'doc-a' },
        { kind: 'docColumn', column: 'id', operator: '$eq', value: 'doc-b' },
      ],
    })
  })

  it('emits a docColumn filter for `id` inside a nested relation sub-where', async () => {
    // Reserved-key precedence — same as `status` / `path`: inside a
    // relation hop, `id` refers to the target version's document_id, not
    // a field of the same name.
    const result = await parseWhere({ category: { id: 'cat-news' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'category',
      targetCollectionId: 'id-test-categories',
      nested: [{ kind: 'docColumn', column: 'id', operator: '$eq', value: 'cat-news' }],
    })
  })

  it('does NOT populate any top-level scalar slot for `id`', async () => {
    // Sanity: unlike status / pathFilter, `id` has no top-level scalar
    // form on `ParsedWhere`. Always lives in `filters[]` as a docColumn.
    const result = await parseWhere({ id: 'doc-x' }, testCollection)
    expect(result.status).toBeUndefined()
    expect(result.pathFilter).toBeUndefined()
    expect(result.query).toBeUndefined()
    expect(result.filters).toHaveLength(1)
  })
})

describe('parsePredicateFilters', () => {
  const idA = '018f4f7c-6a2b-7d91-8f21-111111111111'
  const idB = '018f4f7c-6a2b-7d91-8f21-222222222222'

  it('keeps top-level status and path inside the adapter filter list', async () => {
    const filters = await parsePredicateFilters(
      { status: 'published', path: { $contains: 'docs' }, featured: true },
      testCollection
    )
    expect(filters).toEqual([
      { kind: 'docColumn', column: 'status', operator: '$eq', value: 'published' },
      { kind: 'docColumn', column: 'path', operator: '$contains', value: 'docs' },
      expect.objectContaining({ kind: 'field', fieldName: 'featured' }),
    ])
  })

  it.each([
    [{ typoedTenant: 't-1' }, 'unknown field'],
    [{ query: 'secret' }, 'not supported'],
    [{ $or: [] }, 'non-empty array'],
    [{ $or: [{ typoedTenant: 't-1' }] }, 'unknown field'],
    [{ title: { $wat: 'x' } }, 'supported operator'],
    [{ status: { $contains: 'pub' } }, 'not supported'],
    [{ status: { $in: 'published' } }, 'requires an array'],
    [{ status: { $in: ['published', 1] } }, 'requires string values'],
    [{ path: { $gt: '/private' } }, 'not supported'],
    [{ path: { $in: ['/a', 1] } }, 'requires string values'],
    [{ id: '__none__' }, 'requires UUID values'],
    [{ id: { $eq: [idA] } }, 'requires a string'],
    [{ id: { $in: ['not-a-uuid'] } }, 'requires UUID values'],
  ])('rejects invalid security predicate %o', async (predicate, message) => {
    await expect(
      parsePredicateFilters(predicate as never, testCollection, ctx, { strict: true })
    ).rejects.toThrow(message)
  })

  it('preserves status, path, and id arrays in strict predicates', async () => {
    const filters = await parsePredicateFilters(
      {
        status: { $in: ['draft', 'published'] },
        path: { $nin: ['/private', '/internal'] },
        id: { $in: [idA, idB] },
      },
      testCollection,
      ctx,
      { strict: true }
    )
    expect(filters).toEqual([
      {
        kind: 'docColumn',
        column: 'status',
        operator: '$in',
        value: ['draft', 'published'],
      },
      {
        kind: 'docColumn',
        column: 'path',
        operator: '$nin',
        value: ['/private', '/internal'],
      },
      { kind: 'docColumn', column: 'id', operator: '$in', value: [idA, idB] },
    ])
  })

  it('compiles an empty id set as a safe always-false document filter', async () => {
    await expect(
      parsePredicateFilters({ id: { $in: [] } }, testCollection, ctx, { strict: true })
    ).resolves.toEqual([{ kind: 'docColumn', column: 'id', operator: '$in', value: [] }])
  })

  it('keeps caller-query compilation permissive for unknown fields', async () => {
    await expect(parseWhere({ typoedTenant: 't-1' }, testCollection)).resolves.toEqual({
      filters: [],
    })
  })
})

// ---------------------------------------------------------------------------
// mergePredicates
// ---------------------------------------------------------------------------

describe('mergePredicates', () => {
  it('returns undefined when both sides are absent', () => {
    expect(mergePredicates(undefined, undefined)).toBeUndefined()
    expect(mergePredicates(null, undefined)).toBeUndefined()
  })

  it('returns the user where when no hook predicate', () => {
    const userWhere = { title: 'Hello' }
    expect(mergePredicates(undefined, userWhere)).toBe(userWhere)
    expect(mergePredicates(null, userWhere)).toBe(userWhere)
  })

  it('returns the hook predicate when no user where', () => {
    const hookPredicate = { tenantId: 't-1' }
    expect(mergePredicates(hookPredicate, undefined)).toBe(hookPredicate)
  })

  it('wraps both sides in $and when both present', () => {
    const hookPredicate = { tenantId: 't-1' }
    const userWhere = { status: 'published' }
    const merged = mergePredicates(hookPredicate, userWhere)
    expect(merged).toEqual({ $and: [hookPredicate, userWhere] })
  })

  it('round-trips a merged predicate through parseWhere as implicit AND', async () => {
    const merged = mergePredicates({ featured: true }, { title: 'Hello' })
    const parsed = await parseWhere(merged, testCollection)
    // Top-level $and is flattened by the parser, so we get two field filters.
    expect(parsed.filters).toHaveLength(2)
    expect(parsed.filters[0]).toMatchObject({ kind: 'field', fieldName: 'featured' })
    expect(parsed.filters[1]).toMatchObject({ kind: 'field', fieldName: 'title' })
  })
})

// ---------------------------------------------------------------------------
// parseWhere — relation quantifiers ($some / $every / $none)
// ---------------------------------------------------------------------------

describe('parseWhere — relation quantifiers', () => {
  it('emits a $some RelationFilter with hasMany flag for a hasMany field', async () => {
    const result = await parseWhere({ tags: { $some: { slug: 'news' } } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'tags',
      targetCollectionId: 'id-test-categories',
      hasMany: true,
      nested: [
        {
          kind: 'field',
          fieldName: 'slug',
          storeType: 'text',
          valueColumn: 'value',
          operator: '$eq',
          value: 'news',
          localized: false,
        },
      ],
    })
  })

  it('treats a plain sub-where on a hasMany field as implicit $some', async () => {
    const result = await parseWhere({ tags: { slug: 'news' } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toMatchObject({
      kind: 'relation',
      fieldName: 'tags',
      hasMany: true,
    })
    // Default quantifier is omitted from the wire shape.
    expect(result.filters[0]).not.toHaveProperty('quantifier')
  })

  it('emits an $every RelationFilter', async () => {
    const result = await parseWhere(
      { tags: { $every: { status: 'published' } } },
      testCollection,
      ctx
    )
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'tags',
      targetCollectionId: 'id-test-categories',
      hasMany: true,
      quantifier: 'every',
      nested: [{ kind: 'docColumn', column: 'status', operator: '$eq', value: 'published' }],
    })
  })

  it('emits a $none RelationFilter with empty nested for `$none: {}`', async () => {
    const result = await parseWhere({ tags: { $none: {} } }, testCollection, ctx)
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toEqual({
      kind: 'relation',
      fieldName: 'tags',
      targetCollectionId: 'id-test-categories',
      hasMany: true,
      quantifier: 'none',
      nested: [],
    })
  })

  it('ANDs multiple quantifier keys on one field into separate filters', async () => {
    const result = await parseWhere(
      { tags: { $some: { slug: 'a' }, $none: { slug: 'b' } } },
      testCollection,
      ctx
    )
    expect(result.filters).toHaveLength(2)
    expect(result.filters[0]).toMatchObject({ kind: 'relation', fieldName: 'tags', hasMany: true })
    expect(result.filters[0]).not.toHaveProperty('quantifier')
    expect(result.filters[1]).toMatchObject({
      kind: 'relation',
      fieldName: 'tags',
      quantifier: 'none',
    })
  })

  it('supports quantifiers on single (non-hasMany) relation fields without the hasMany flag', async () => {
    const result = await parseWhere(
      { category: { $none: { slug: 'hidden' } } },
      testCollection,
      ctx
    )
    expect(result.filters).toHaveLength(1)
    expect(result.filters[0]).toMatchObject({
      kind: 'relation',
      fieldName: 'category',
      quantifier: 'none',
    })
    expect(result.filters[0]).not.toHaveProperty('hasMany')
  })

  it('skips quantifier objects when ctx is not provided', async () => {
    const result = await parseWhere({ tags: { $some: { slug: 'news' } } }, testCollection)
    expect(result.filters).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Multi-operator objects
// ---------------------------------------------------------------------------

describe('parseWhere — multi-operator objects', () => {
  const views = (operator: string, value: unknown) => ({
    kind: 'field',
    fieldName: 'views',
    storeType: 'numeric',
    valueColumn: 'value_integer',
    operator,
    value,
    localized: false,
  })

  it('emits one filter per operator in a closed range', async () => {
    const result = await parseWhere({ views: { $gte: 10, $lte: 20 } }, testCollection)
    expect(result.filters).toEqual([views('$gte', 10), views('$lte', 20)])
  })

  it('keeps every operator of the downstream date-range shape', async () => {
    const result = await parseWhere(
      { views: { $gt: 0, $gte: 20200000, $lte: 20201231 } },
      testCollection
    )
    expect(result.filters).toEqual([
      views('$gt', 0),
      views('$gte', 20200000),
      views('$lte', 20201231),
    ])
  })

  it('combines $eq with a range operator', async () => {
    const result = await parseWhere({ views: { $eq: 42, $lt: 100 } }, testCollection)
    expect(result.filters).toEqual([views('$eq', 42), views('$lt', 100)])
  })

  it('skips operators whose value is undefined', async () => {
    const result = await parseWhere({ views: { $gte: undefined, $lte: 20 } }, testCollection)
    expect(result.filters).toEqual([views('$lte', 20)])
  })

  it('keeps the $and workaround shape working', async () => {
    const result = await parseWhere(
      { $and: [{ views: { $gt: 0 } }, { views: { $gte: 10 } }, { views: { $lte: 20 } }] },
      testCollection
    )
    expect(result.filters).toEqual([views('$gt', 0), views('$gte', 10), views('$lte', 20)])
  })

  it('emits every operator on a document column', async () => {
    const result = await parseWhere(
      { $or: [{ status: { $ne: 'archived', $in: ['draft', 'published'] } }] },
      testCollection
    )
    expect(result.filters).toEqual([
      {
        kind: 'or',
        children: [
          {
            kind: 'and',
            children: [
              { kind: 'docColumn', column: 'status', operator: '$ne', value: 'archived' },
              {
                kind: 'docColumn',
                column: 'status',
                operator: '$in',
                value: ['draft', 'published'],
              },
            ],
          },
        ],
      },
    ])
  })

  it('compiles a top-level status operator object instead of dropping it', async () => {
    const scalar = await parseWhere({ status: 'draft' }, testCollection)
    expect(scalar.status).toBe('draft')
    expect(scalar.filters).toEqual([])

    const result = await parseWhere({ status: { $in: ['draft', 'published'] } }, testCollection)
    expect(result.status).toBeUndefined()
    expect(result.filters).toEqual([
      { kind: 'docColumn', column: 'status', operator: '$in', value: ['draft', 'published'] },
    ])
  })

  it('moves a multi-operator top-level path to document-column filters', async () => {
    const single = await parseWhere({ path: { $contains: 'docs' } }, testCollection)
    expect(single.pathFilter).toEqual({ operator: '$contains', value: 'docs' })

    const multi = await parseWhere({ path: { $contains: 'docs', $ne: 'docs/old' } }, testCollection)
    expect(multi.pathFilter).toBeUndefined()
    expect(multi.filters).toEqual([
      { kind: 'docColumn', column: 'path', operator: '$contains', value: 'docs' },
      { kind: 'docColumn', column: 'path', operator: '$ne', value: 'docs/old' },
    ])
  })

  it('emits every operator inside a relation sub-where', async () => {
    const result = await parseWhere(
      { category: { slug: { $contains: 'new', $ne: 'news-old' } } },
      testCollection,
      ctx
    )
    expect(result.filters[0]).toMatchObject({
      kind: 'relation',
      fieldName: 'category',
      nested: [
        expect.objectContaining({ fieldName: 'slug', operator: '$contains', value: 'new' }),
        expect.objectContaining({ fieldName: 'slug', operator: '$ne', value: 'news-old' }),
      ],
    })
  })

  it('emits every operator inside a quantified relation filter', async () => {
    const result = await parseWhere(
      { tags: { $every: { slug: { $contains: 'a', $ne: 'b' } } } },
      testCollection,
      ctx
    )
    expect(result.filters[0]).toMatchObject({
      kind: 'relation',
      quantifier: 'every',
      nested: [
        expect.objectContaining({ operator: '$contains', value: 'a' }),
        expect.objectContaining({ operator: '$ne', value: 'b' }),
      ],
    })
  })

  it.each([
    [{ views: {} }, "operator object for 'views' is empty"],
    [{ views: { $gte: undefined } }, "operator object for 'views' is empty"],
    [{ views: { $gte: 10, $bogus: 1 } }, "unknown operator '$bogus' for 'views'"],
    [{ views: { $gte: 10, $bogus: undefined } }, "unknown operator '$bogus' for 'views'"],
    [{ status: { $wat: 'x' } }, "unknown operator '$wat' for 'status'"],
    [{ id: {} }, "operator object for 'id' is empty"],
    [{ views: [1, 2] }, "invalid value for 'views'"],
    [{ category: {} }, "operator object for 'category' is empty"],
  ])('rejects %o', async (where, message) => {
    await expect(parseWhere(where as never, testCollection, ctx)).rejects.toThrow(message)
  })

  it('accepts multi-operator objects in strict security predicates', async () => {
    const filters = await parsePredicateFilters(
      { views: { $gte: 10, $lte: 20 }, status: { $ne: 'archived', $in: ['published'] } },
      testCollection,
      ctx,
      { strict: true }
    )
    expect(filters).toEqual([
      views('$gte', 10),
      views('$lte', 20),
      { kind: 'docColumn', column: 'status', operator: '$ne', value: 'archived' },
      { kind: 'docColumn', column: 'status', operator: '$in', value: ['published'] },
    ])
  })

  it.each([
    [{ views: { $gte: 10, $wat: 1 } }, 'supported operators'],
    [{ status: { $eq: 'published', $contains: 'pub' } }, "'$contains' is not supported"],
    [{ status: { $ne: 'archived', $in: 'published' } }, 'requires an array'],
  ])('validates every operator of strict predicate %o', async (predicate, message) => {
    await expect(
      parsePredicateFilters(predicate as never, testCollection, ctx, { strict: true })
    ).rejects.toThrow(message)
  })
})

describe('path with a set operator', () => {
  for (const operator of ['$in', '$nin'] as const) {
    it(`keeps the ${operator} operand as an array of paths`, async () => {
      const result = await parseWhere({ path: { [operator]: ['a', 'b'] } } as any, testCollection)
      expect(result.pathFilter).toBeUndefined()
      expect(result.filters).toEqual([
        { kind: 'docColumn', column: 'path', operator, value: ['a', 'b'] },
      ])
    })
  }
})

// ---------------------------------------------------------------------------
// Strict validation
// ---------------------------------------------------------------------------

describe('strict query validation', () => {
  const strict = { strict: true }
  const structured = defineCollection({
    path: 'test-structured',
    labels: { singular: 'Structured', plural: 'Structured' },
    workflow: defineWorkflow({
      draft: { label: 'Draft', verb: 'Revert to Draft' },
      published: { label: 'Published', verb: 'Publish' },
    }),
    fields: [
      { name: 'title', type: 'text', label: 'Title' },
      { name: 'meta', type: 'group', label: 'Meta', fields: [{ name: 'note', type: 'text' }] },
      { name: 'orphan', type: 'relation', label: 'Orphan', targetCollection: 'not-registered' },
    ],
  })

  // Each case is dropped in permissive mode and refused in strict mode.
  const dropped: Array<[string, Record<string, unknown>, RegExp, CollectionDefinition?]> = [
    ['an unknown field', { departmantId: 'finance' }, /unknown field 'departmantId'/],
    ['an unknown field inside $or', { $or: [{ nope: 1 }, { views: 1 }] }, /unknown field 'nope'/],
    [
      'an unknown field inside a relation sub-clause',
      { category: { nope: 1 } },
      /'test-categories': unknown field 'nope'/,
    ],
    ['a structure field', { meta: 'x' }, /field 'meta' cannot be used as a filter/, structured],
    ['a non-string query', { query: 5 }, /`query` must be a string/],
    [
      'query inside a combinator',
      { $or: [{ query: 'a' }, { views: 1 }] },
      /`query` cannot be used inside \$and or \$or/,
    ],
    [
      'query inside a relation sub-clause',
      { category: { query: 'a' } },
      /`query` cannot be used inside a relation sub-clause/,
    ],
    [
      'an unregistered relation target',
      { orphan: { title: 'a' } },
      /target collection 'not-registered' of 'orphan' is not registered/,
      structured,
    ],
    ['an empty $or', { $or: [] }, /\$or must contain at least one predicate/],
    [
      'an empty $or child',
      { $or: [{}, { views: 1 }] },
      /a \$or child predicate contains no clause/,
    ],
  ]

  for (const [name, where, message, definition] of dropped) {
    it(`refuses ${name}, which permissive mode drops`, async () => {
      const target = definition ?? testCollection
      await expect(parseWhere(where as any, target, ctx)).resolves.toBeDefined()
      await expect(parseWhere(where as any, target, ctx, strict)).rejects.toMatchObject({
        code: 'ERR_VALIDATION',
        message: expect.stringMatching(message),
      })
    })
  }

  it('refuses a relation sub-clause when there is no parse context', async () => {
    await expect(
      parseWhere({ category: { name: 'a' } } as any, testCollection, undefined, strict)
    ).rejects.toThrow(/needs a parse context/)
  })

  it('accepts every valid form and compiles it exactly as permissive mode does', async () => {
    const valid: Record<string, unknown>[] = [
      {},
      { title: 'a', views: { $gte: 1, $lt: 9 } },
      { status: 'published', path: { $contains: 'news' }, query: 'hello' },
      { id: { $in: [] } },
      { $or: [{ views: 1 }, { $and: [{ featured: true }, { status: 'draft' }] }] },
      { category: { slug: 'news', status: 'published' } },
      { tags: { $some: { name: 'a' }, $none: { slug: 'b' } } },
      { category: { parent: { slug: 'root' } } },
    ]
    for (const where of valid) {
      expect(await parseWhere(where as any, testCollection, ctx, strict)).toEqual(
        await parseWhere(where as any, testCollection, ctx)
      )
    }
    expect(await parseWhere(undefined, testCollection, ctx, strict)).toEqual({ filters: [] })
  })

  it('never applies to security predicates, which keep their own rules', async () => {
    // `query` is valid for a caller in strict mode and invalid in a security predicate.
    await expect(parseWhere({ query: 'a' }, testCollection, ctx, strict)).resolves.toMatchObject({
      query: 'a',
    })
    await expect(
      parsePredicateFilters({ query: 'a' } as any, testCollection, ctx, { strict: true })
    ).rejects.toThrow(/invalid beforeRead predicate/)
  })

  describe('sort', () => {
    const refused: Array<[string, Record<string, unknown>, RegExp, CollectionDefinition?]> = [
      [
        'an unknown field',
        { nope: 'asc' },
        /invalid sort for 'test-articles': unknown field 'nope'/,
      ],
      ['an inherited property name', { constructor: 'asc' }, /unknown field 'constructor'/],
      ['path', { path: 'asc' }, /documents cannot be sorted by 'path'/],
      ['a structure field', { meta: 'asc' }, /field 'meta' cannot be sorted/, structured],
      [
        'two keys',
        { title: 'asc', views: 'desc' },
        /sort accepts one key; received 'title', 'views'/,
      ],
      ['an invalid direction', { title: 'up' }, /direction for 'title' must be 'asc' or 'desc'/],
    ]
    for (const [name, sort, message, definition] of refused) {
      it(`refuses ${name}, which permissive mode accepts`, () => {
        const target = definition ?? testCollection
        expect(() => parseSort(sort as any, target)).not.toThrow()
        expect(() => parseSort(sort as any, target, strict)).toThrow(message)
      })
    }

    it('accepts fields, document columns and no sort, as permissive mode does', () => {
      for (const sort of [
        undefined,
        {},
        { title: 'asc' },
        { createdAt: 'desc' },
        { updated_at: 'asc' },
        { orderKey: 'asc' },
      ]) {
        expect(parseSort(sort as any, testCollection, strict)).toEqual(
          parseSort(sort as any, testCollection)
        )
      }
    })

    it('reports whether a collection can sort by a name', () => {
      expect(isSortableName(testCollection, 'title')).toBe(true)
      expect(isSortableName(testCollection, 'updatedAt')).toBe(true)
      expect(isSortableName(testCollection, 'order_key')).toBe(true)
      expect(isSortableName(testCollection, 'path')).toBe(false)
      expect(isSortableName(testCollection, 'nope')).toBe(false)
      expect(isSortableName(structured, 'meta')).toBe(false)
    })
  })
})
