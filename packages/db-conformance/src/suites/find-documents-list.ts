/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Integration tests for `findDocuments` list results and totals — the
 * contract a list-query optimisation must preserve.
 *
 *   - `total` is the full match count for plain, filtered, sorted, and
 *     filtered-and-sorted lists, independent of the page returned.
 *   - A page past the end returns no documents and still reports the total.
 *   - A list returns exactly one row per live document of its own collection,
 *     at that document's current version (or, in published mode, its latest
 *     published version), while other collections, version history,
 *     soft-deleted documents and newer drafts exist alongside it.
 *
 * Two collections share the database so a query that forgets the collection
 * boundary, or that numbers versions across collections, cannot pass.
 */

import type { CollectionDefinition, IDbAdapter } from '@byline/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ConformanceHooks } from '../index.js'

const timestamp = Date.now()

const ListCollectionConfig: CollectionDefinition = {
  path: `find-list-${timestamp}`,
  labels: { singular: 'FindListTest', plural: 'FindListTests' },
  fields: [
    { name: 'title', type: 'text' },
    { name: 'rank', type: 'integer' },
  ],
}

const OtherCollectionConfig: CollectionDefinition = {
  path: `find-list-other-${timestamp}`,
  labels: { singular: 'FindListOther', plural: 'FindListOthers' },
  fields: [
    { name: 'title', type: 'text' },
    { name: 'rank', type: 'integer' },
  ],
}

const TieCollectionConfig: CollectionDefinition = {
  path: `find-list-ties-${timestamp}`,
  labels: { singular: 'FindListTie', plural: 'FindListTies' },
  fields: [
    { name: 'title', type: 'text' },
    { name: 'rank', type: 'integer' },
  ],
}

const LiteralCollectionConfig: CollectionDefinition = {
  path: `find-list-literal-${timestamp}`,
  labels: { singular: 'FindListLiteral', plural: 'FindListLiterals' },
  fields: [
    { name: 'title', type: 'text' },
    { name: 'rank', type: 'integer' },
  ],
}

const storageFilter = {
  kind: 'field',
  fieldName: 'title',
  storeType: 'text',
  valueColumn: 'value',
  operator: '$contains',
  value: 'storage',
} as const

const rankDesc = {
  fieldName: 'rank',
  storeType: 'numeric',
  valueColumn: 'value_integer',
  direction: 'desc',
} as const

export function findDocumentsListSuite(hooks: ConformanceHooks): void {
  let adapter: IDbAdapter
  let listId = ''
  let otherId = ''
  let tieId = ''

  /** Version ids the list must surface, keyed by document id. */
  const currentVersion = new Map<string, string>()
  const publishedVersion = new Map<string, string>()
  let deletedDocumentId = ''

  async function create(
    collectionId: string,
    config: CollectionDefinition,
    data: { title: string; rank: number },
    status: 'draft' | 'published'
  ) {
    const result = await adapter.commands.documents.createDocumentVersion({
      collectionId,
      collectionVersion: 1,
      collectionConfig: config,
      action: 'create',
      documentData: data,
      locale: 'en',
      status,
    })
    return {
      documentId: result.document.document_id as string,
      versionId: result.document.id as string,
    }
  }

  async function update(
    collectionId: string,
    config: CollectionDefinition,
    previous: { documentId: string; versionId: string },
    data: { title: string; rank: number },
    status: 'draft' | 'published'
  ): Promise<{ documentId: string; versionId: string }> {
    const result = await adapter.commands.documents.createDocumentVersion({
      documentId: previous.documentId,
      previousVersionId: previous.versionId,
      collectionId,
      collectionVersion: 1,
      collectionConfig: config,
      action: 'update',
      documentData: data,
      locale: 'en',
      status,
    })
    return { documentId: previous.documentId, versionId: result.document.id as string }
  }

  function list(options: Record<string, unknown> = {}) {
    return adapter.queries.documents.findDocuments({
      collection_id: listId,
      locale: 'en',
      page: 1,
      pageSize: 50,
      ...options,
    })
  }

  describe('findDocuments list results and totals', () => {
    beforeAll(async () => {
      await hooks.truncate()
      adapter = await hooks.createAdapter([
        ListCollectionConfig,
        OtherCollectionConfig,
        TieCollectionConfig,
        LiteralCollectionConfig,
      ])

      const [list] = await adapter.commands.collections.create(
        ListCollectionConfig.path,
        ListCollectionConfig
      )
      const [other] = await adapter.commands.collections.create(
        OtherCollectionConfig.path,
        OtherCollectionConfig
      )
      if (list == null || other == null) throw new Error('Failed to create test collections')
      listId = list.id
      otherId = other.id

      // Six published, single-version documents; three titles contain "Storage".
      const singles = [
        { title: 'Alpha Storage', rank: 1 },
        { title: 'Bravo', rank: 2 },
        { title: 'Charlie Storage', rank: 3 },
        { title: 'Delta', rank: 4 },
        { title: 'Echo Storage', rank: 5 },
        { title: 'Foxtrot', rank: 6 },
      ]
      for (const data of singles) {
        const { documentId, versionId } = await create(
          listId,
          ListCollectionConfig,
          data,
          'published'
        )
        currentVersion.set(documentId, versionId)
        publishedVersion.set(documentId, versionId)
      }

      // A newer draft over a published version: the current list shows the
      // draft, the published list keeps the published version.
      const golf = await create(
        listId,
        ListCollectionConfig,
        { title: 'Golf Storage', rank: 7 },
        'published'
      )
      const golfDraft = await update(
        listId,
        ListCollectionConfig,
        golf,
        { title: 'Golf Storage Draft', rank: 7 },
        'draft'
      )
      currentVersion.set(golf.documentId, golfDraft.versionId)
      publishedVersion.set(golf.documentId, golf.versionId)

      // Three draft versions and no published one: current list only.
      const hotel = await create(
        listId,
        ListCollectionConfig,
        { title: 'Hotel v1', rank: 8 },
        'draft'
      )
      const hotelV2 = await update(
        listId,
        ListCollectionConfig,
        hotel,
        { title: 'Hotel v2', rank: 8 },
        'draft'
      )
      const hotelLatest = await update(
        listId,
        ListCollectionConfig,
        hotelV2,
        { title: 'Hotel v3', rank: 8 },
        'draft'
      )
      currentVersion.set(hotel.documentId, hotelLatest.versionId)

      // A soft-deleted document, published before deletion: in no list.
      const india = await create(
        listId,
        ListCollectionConfig,
        { title: 'India Storage', rank: 9 },
        'published'
      )
      await adapter.commands.documents.softDeleteDocument({ document_id: india.documentId })
      deletedDocumentId = india.documentId

      // The other collection: matching titles, history, and higher ranks, so
      // any leak across the collection boundary changes counts and order.
      const other1 = await create(
        otherId,
        OtherCollectionConfig,
        { title: 'Other Storage One', rank: 100 },
        'published'
      )
      await update(
        otherId,
        OtherCollectionConfig,
        other1,
        { title: 'Other Storage One v2', rank: 101 },
        'published'
      )
      await create(
        otherId,
        OtherCollectionConfig,
        { title: 'Other Storage Two', rank: 102 },
        'draft'
      )
    })

    afterAll(async () => {
      for (const id of [listId, otherId, tieId]) {
        try {
          if (id) await adapter.commands.collections.delete(id)
        } catch (error) {
          console.error('Failed to cleanup test collection:', error)
        }
      }
    })

    describe('totals (current versions)', () => {
      it('counts every live document for a plain list', async () => {
        const result = await list()
        expect(result.total).toBe(8)
        expect(result.documents).toHaveLength(8)
      })

      it('counts only matches for a filtered list', async () => {
        const result = await list({ filters: [storageFilter] })
        // Alpha, Charlie, Echo, and Golf's current draft.
        expect(result.total).toBe(4)
        expect(result.documents.map((d: any) => d.fields.title).sort()).toEqual([
          'Alpha Storage',
          'Charlie Storage',
          'Echo Storage',
          'Golf Storage Draft',
        ])
      })

      it('counts every live document for a sorted list', async () => {
        const result = await list({ sort: rankDesc })
        expect(result.total).toBe(8)
        expect(result.documents.map((d: any) => d.fields.rank)).toEqual([8, 7, 6, 5, 4, 3, 2, 1])
      })

      it('counts only matches for a filtered and sorted list', async () => {
        const result = await list({ filters: [storageFilter], sort: rankDesc })
        expect(result.total).toBe(4)
        expect(result.documents.map((d: any) => d.fields.rank)).toEqual([7, 5, 3, 1])
      })

      it('reports the full total on a partial page', async () => {
        const result = await list({ sort: rankDesc, page: 2, pageSize: 3 })
        expect(result.total).toBe(8)
        expect(result.documents.map((d: any) => d.fields.rank)).toEqual([5, 4, 3])
      })
    })

    if (hooks.setVersionCreatedAt) {
      describe('document-order ties', () => {
        // Three documents in their own collection, forced to one `created_at`,
        // so the document-level order can only be decided by its tiebreaker.
        const tied: string[] = []
        beforeAll(async () => {
          const [tie] = await adapter.commands.collections.create(
            TieCollectionConfig.path,
            TieCollectionConfig
          )
          if (tie == null) throw new Error('Failed to create tie collection')
          tieId = tie.id
          const versions: string[] = []
          for (const title of ['Tie One', 'Tie Two', 'Tie Three']) {
            const { documentId, versionId } = await create(
              tieId,
              TieCollectionConfig,
              { title, rank: 1 },
              'draft'
            )
            tied.push(documentId)
            versions.push(versionId)
          }
          await hooks.setVersionCreatedAt?.(versions, new Date('2030-01-01T00:00:00.000Z'))
        })

        function listOther(options: Record<string, unknown>) {
          return adapter.queries.documents.findDocuments({
            collection_id: tieId,
            locale: 'en',
            page: 1,
            pageSize: 50,
            ...options,
          })
        }

        it('orders tied rows by document id in the requested direction', async () => {
          const desc = await listOther({ orderBy: 'created_at', orderDirection: 'desc' })
          const asc = await listOther({ orderBy: 'created_at', orderDirection: 'asc' })
          expect(desc.documents.map((d: any) => d.document_id)).toEqual([...tied].sort().reverse())
          expect(asc.documents.map((d: any) => d.document_id)).toEqual([...tied].sort())
        })

        it('pages through tied rows without repeating or skipping any', async () => {
          const full = await listOther({ orderBy: 'created_at', orderDirection: 'desc' })
          const paged: string[] = []
          for (let page = 1; page <= full.total; page++) {
            const one = await listOther({
              orderBy: 'created_at',
              orderDirection: 'desc',
              page,
              pageSize: 1,
            })
            paged.push(...one.documents.map((d: any) => d.document_id as string))
          }
          expect(paged).toEqual(full.documents.map((d: any) => d.document_id as string))
        })
      })
    }

    describe('text matching treats the search text literally', () => {
      // `%`, `_` and the adapters' own escape character are ordinary text in a
      // title, so a search for them must not behave as a pattern.
      let literalId = ''

      beforeAll(async () => {
        const [created] = await adapter.commands.collections.create(
          LiteralCollectionConfig.path,
          LiteralCollectionConfig
        )
        if (created == null) throw new Error('Failed to create literal collection')
        literalId = created.id
        const titles = ['100% cotton', '1000 threads', 'snake_case', 'snakeXcase', 'Sale! now']
        for (const [rank, title] of titles.entries()) {
          await create(literalId, LiteralCollectionConfig, { title, rank }, 'draft')
        }
      })

      afterAll(async () => {
        try {
          if (literalId) await adapter.commands.collections.delete(literalId)
        } catch (error) {
          console.error('Failed to cleanup test collection:', error)
        }
      })

      async function titles(options: Record<string, unknown>): Promise<string[]> {
        const result = await adapter.queries.documents.findDocuments({
          collection_id: literalId,
          locale: 'en',
          page: 1,
          pageSize: 50,
          ...options,
        })
        expect(result.total).toBe(result.documents.length)
        return result.documents.map((d: any) => d.fields.title).sort()
      }

      it.each([
        ['100%', ['100% cotton']],
        ['_', ['snake_case']],
        ['e_c', ['snake_case']],
        ['!', ['Sale! now']],
        ['%', ['100% cotton']],
      ])('a field filter for %j', async (value, expected) => {
        expect(await titles({ filters: [{ ...storageFilter, value }] })).toEqual(expected)
      })

      it.each([
        ['100%', ['100% cotton']],
        ['e_c', ['snake_case']],
        ['!', ['Sale! now']],
      ])('the list quick search for %j', async (query, expected) => {
        expect(await titles({ query })).toEqual(expected)
      })
    })

    describe('no matches', () => {
      it('returns no documents and a zero total on the first page', async () => {
        const result = await list({ filters: [{ ...storageFilter, value: 'no-such-title' }] })
        expect(result).toEqual({ documents: [], total: 0 })
      })

      it('returns no documents and a zero total past the first page', async () => {
        const result = await list({
          filters: [{ ...storageFilter, value: 'no-such-title' }],
          page: 2,
          pageSize: 5,
        })
        expect(result).toEqual({ documents: [], total: 0 })
      })
    })

    describe('a zero-size page', () => {
      it('returns no documents and the full total', async () => {
        const result = await list({ pageSize: 0 })
        expect(result).toEqual({ documents: [], total: 8 })
      })

      it('returns no documents and the filtered total', async () => {
        const result = await list({ filters: [storageFilter], sort: rankDesc, pageSize: 0 })
        expect(result).toEqual({ documents: [], total: 4 })
      })
    })

    describe('a page past the end', () => {
      it('returns no documents and the full total', async () => {
        const result = await list({ page: 3, pageSize: 5 })
        expect(result.documents).toEqual([])
        expect(result.total).toBe(8)
      })

      it('returns no documents and the filtered total', async () => {
        const result = await list({
          filters: [storageFilter],
          sort: rankDesc,
          page: 2,
          pageSize: 4,
        })
        expect(result.documents).toEqual([])
        expect(result.total).toBe(4)
      })
    })

    describe('skipTotal (page without its count)', () => {
      // `total` is unspecified under the hint (an adapter may still count), so
      // these cases assert the page only.
      it('returns the same page as a counted read', async () => {
        const counted = await list({ filters: [storageFilter], sort: rankDesc, pageSize: 2 })
        const uncounted = await list({
          filters: [storageFilter],
          sort: rankDesc,
          pageSize: 2,
          skipTotal: true,
        })
        expect(uncounted.documents.map((d: any) => d.document_version_id)).toEqual(
          counted.documents.map((d: any) => d.document_version_id)
        )
        expect(counted.total).toBe(4)
      })

      it('returns the first match for a one-row page in each read mode', async () => {
        const current = await list({
          filters: [storageFilter],
          sort: rankDesc,
          pageSize: 1,
          skipTotal: true,
        })
        const published = await list({
          filters: [storageFilter],
          sort: rankDesc,
          pageSize: 1,
          skipTotal: true,
          readMode: 'published',
        })
        expect(current.documents.map((d: any) => d.fields.title)).toEqual(['Golf Storage Draft'])
        expect(published.documents.map((d: any) => d.fields.title)).toEqual(['Golf Storage'])
      })

      it('returns no documents when nothing matches', async () => {
        const result = await list({
          filters: [{ ...storageFilter, value: 'no-such-title' }],
          skipTotal: true,
        })
        expect(result.documents).toEqual([])
      })

      it('returns no documents for a page past the end', async () => {
        const result = await list({ page: 3, pageSize: 5, skipTotal: true })
        expect(result.documents).toEqual([])
      })
    })

    describe('one row per live document of the listed collection', () => {
      it('returns each document once, at its current version', async () => {
        const result = await list()
        const seen = new Map(
          result.documents.map((d: any) => [
            d.document_id as string,
            d.document_version_id as string,
          ])
        )
        expect(seen.size).toBe(result.documents.length)
        expect(seen).toEqual(currentVersion)
        expect(seen.has(deletedDocumentId)).toBe(false)
      })

      it('returns each published document once, at its latest published version', async () => {
        const result = await list({ readMode: 'published' })
        const seen = new Map(
          result.documents.map((d: any) => [
            d.document_id as string,
            d.document_version_id as string,
          ])
        )
        expect(result.total).toBe(7)
        expect(seen.size).toBe(result.documents.length)
        expect(seen).toEqual(publishedVersion)
        expect(seen.has(deletedDocumentId)).toBe(false)
      })

      it('matches filters against the version the read mode selects', async () => {
        const current = await list({ filters: [storageFilter], sort: rankDesc })
        const published = await list({
          filters: [storageFilter],
          sort: rankDesc,
          readMode: 'published',
        })
        expect(current.documents[0].fields.title).toBe('Golf Storage Draft')
        expect(published.total).toBe(4)
        expect(published.documents[0].fields.title).toBe('Golf Storage')
      })

      it('keeps the other collection out of the list and its counts', async () => {
        const result = await list({ filters: [storageFilter], sort: rankDesc })
        expect(result.documents.some((d: any) => String(d.fields.title).startsWith('Other'))).toBe(
          false
        )
        const other = await adapter.queries.documents.findDocuments({
          collection_id: otherId,
          locale: 'en',
          page: 1,
          pageSize: 50,
          filters: [storageFilter],
          sort: rankDesc,
        })
        expect(other.total).toBe(2)
        expect(other.documents.map((d: any) => d.fields.title)).toEqual([
          'Other Storage Two',
          'Other Storage One v2',
        ])
      })
    })

    describe('agreement with the current-version views', () => {
      // `getDocumentsByDocumentIds` reads the current-version views filtered by
      // document id, so it is an oracle for what each view selects. A list read
      // must return exactly those rows for its collection.
      async function viewRows(readMode?: 'published') {
        const ids = [...currentVersion.keys(), deletedDocumentId]
        const rows = await adapter.queries.documents.getDocumentsByDocumentIds({
          collection_id: listId,
          document_ids: ids,
          locale: 'en',
          ...(readMode ? { readMode } : {}),
        })
        return new Map(
          rows.map((d: any) => [d.document_id as string, d.document_version_id as string])
        )
      }

      async function listRows(readMode?: 'published') {
        const result = await list(readMode ? { readMode } : {})
        return new Map(
          result.documents.map((d: any) => [
            d.document_id as string,
            d.document_version_id as string,
          ])
        )
      }

      it('lists the rows the current-documents view selects', async () => {
        expect(await listRows()).toEqual(await viewRows())
      })

      it('lists the rows the current-published-documents view selects', async () => {
        expect(await listRows('published')).toEqual(await viewRows('published'))
      })
    })

    describe('status counts', () => {
      function counts(filters?: any[]) {
        return adapter.queries.documents
          .getDocumentCountsByStatus({
            collection_id: listId,
            ...(filters ? { filters } : {}),
          })
          .then((rows) => Object.fromEntries(rows.map((r) => [r.status, r.count]).sort()))
      }

      it('counts each live document once, at its current version', async () => {
        // Six published singles; Golf's current version and Hotel are drafts;
        // India is soft-deleted; the other collection is excluded.
        expect(await counts()).toEqual({ draft: 2, published: 6 })
      })

      it('applies a field filter to the current version', async () => {
        expect(await counts([storageFilter])).toEqual({ draft: 1, published: 3 })
      })

      it('applies a document-column filter', async () => {
        expect(
          await counts([{ kind: 'docColumn', column: 'status', operator: '$eq', value: 'draft' }])
        ).toEqual({ draft: 2 })
      })
    })
  })
}
