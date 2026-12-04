/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Pins the complete result of every single-document read entry point —
 * `getDocumentById` (strict and lenient), `getDocumentByPath` and
 * `getDocumentByVersion` — across locales, read modes, missing-locale
 * policies, visibility, version history and array items.
 *
 * Ids and timestamps are replaced with stable placeholders, then the whole
 * result set is compared with a stored snapshot. A refactor of the read path
 * must reproduce it exactly on each adapter.
 */

import type { CollectionDefinition, IDbAdapter } from '@byline/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ConformanceHooks } from '../index.js'

const ParityCollectionConfig: CollectionDefinition = {
  path: 'single-read-parity',
  labels: { singular: 'ParityTest', plural: 'ParityTests' },
  fields: [
    { name: 'title', type: 'text', localized: true, optional: true },
    { name: 'body', type: 'textArea', localized: true, optional: true },
    { name: 'sku', type: 'text', optional: true },
    {
      name: 'links',
      type: 'array',
      optional: true,
      fields: [
        { name: 'label', type: 'text', localized: true, optional: true },
        { name: 'code', type: 'text', optional: true },
      ],
    },
  ],
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Replace ids with first-seen placeholders and dates with a marker. */
function normalise(value: unknown, ids: Map<string, string>): unknown {
  if (value instanceof Date) return '<date>'
  if (typeof value === 'string' && UUID.test(value)) {
    if (!ids.has(value)) ids.set(value, `<id${ids.size + 1}>`)
    return ids.get(value)
  }
  if (Array.isArray(value)) return value.map((v) => normalise(v, ids))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, normalise(v, ids)])
    )
  }
  return value
}

export function singleReadParitySuite(hooks: ConformanceHooks): void {
  let adapter: IDbAdapter
  let collectionId = ''
  const docA = { documentId: '', v1: '', v2: '' }
  let docB = ''

  describe('single-document read parity', () => {
    beforeAll(async () => {
      await hooks.truncate()
      adapter = await hooks.createAdapter([ParityCollectionConfig])
      const [collection] = await adapter.commands.collections.create(
        ParityCollectionConfig.path,
        ParityCollectionConfig
      )
      if (collection == null) throw new Error('Failed to create test collection')
      collectionId = collection.id

      const create = (documentData: Record<string, unknown>, path: string) =>
        adapter.commands.documents.createDocumentVersion({
          collectionId,
          collectionVersion: 1,
          collectionConfig: ParityCollectionConfig,
          action: 'create',
          documentData,
          path,
          locale: 'all',
          status: 'published',
        })

      // A: published v1 with a partial German translation and two array items,
      // then a newer draft v2 complete in both locales.
      const a1 = await create(
        {
          title: { en: 'A one', de: 'A eins' },
          body: { en: 'A body' },
          sku: 'sku-a',
          links: [
            { label: { en: 'first', de: 'erste' }, code: 'c1' },
            { label: { en: 'second' }, code: 'c2' },
          ],
        },
        'parity-a'
      )
      docA.documentId = a1.document.document_id
      docA.v1 = a1.document.id
      const a2 = await adapter.commands.documents.createDocumentVersion({
        documentId: docA.documentId,
        previousVersionId: docA.v1,
        collectionId,
        collectionVersion: 1,
        collectionConfig: ParityCollectionConfig,
        action: 'update',
        documentData: {
          title: { en: 'A two', de: 'A zwei' },
          body: { en: 'A body two', de: 'A Text zwei' },
          sku: 'sku-a',
          links: [{ label: { en: 'only', de: 'einzig' }, code: 'c3' }],
        },
        path: 'parity-a',
        locale: 'all',
        status: 'draft',
      })
      docA.v2 = a2.document.id
      await adapter.commands.documents.setDocumentAvailableLocales({
        documentId: docA.documentId,
        collectionId,
        availableLocales: ['en', 'de'],
      })

      // B: published, English only.
      const b = await create({ title: { en: 'B one' }, sku: 'sku-b' }, 'parity-b')
      docB = b.document.document_id
    })

    afterAll(async () => {
      try {
        if (collectionId) await adapter.commands.collections.delete(collectionId)
      } catch (error) {
        console.error('Failed to cleanup test collection:', error)
      }
    })

    it('reproduces every single-read result', async () => {
      const q = adapter.queries.documents
      const byId = (document_id: string, options: Record<string, unknown>) =>
        q.getDocumentById({ collection_id: collectionId, document_id, ...options })
      const byPath = (path: string, options: Record<string, unknown>) =>
        q.getDocumentByPath({ collection_id: collectionId, path, reconstruct: true, ...options })

      const results = {
        'byId A en': await byId(docA.documentId, { locale: 'en' }),
        'byId A de': await byId(docA.documentId, { locale: 'de' }),
        'byId A de published': await byId(docA.documentId, { locale: 'de', readMode: 'published' }),
        'byId A de published fallback public': await byId(docA.documentId, {
          locale: 'de',
          readMode: 'published',
          onMissingLocale: 'fallback',
          localeVisibility: 'public',
        }),
        'byId A fr fallback': await byId(docA.documentId, {
          locale: 'fr',
          onMissingLocale: 'fallback',
        }),
        'byId A fr empty': await byId(docA.documentId, { locale: 'fr', onMissingLocale: 'empty' }),
        'byId A all': await byId(docA.documentId, { locale: 'all' }),
        'byId A en lenient': await byId(docA.documentId, { locale: 'en', lenient: true }),
        'byId A en raw': await byId(docA.documentId, { locale: 'en', reconstruct: false }),
        'byId B de fallback': await byId(docB, { locale: 'de', onMissingLocale: 'fallback' }),
        'byId B de omit': await byId(docB, { locale: 'de', onMissingLocale: 'omit' }),
        'byPath A en': await byPath('parity-a', { locale: 'en' }),
        'byPath A de published fallback': await byPath('parity-a', {
          locale: 'de',
          readMode: 'published',
          onMissingLocale: 'fallback',
        }),
        'byPath A en raw': await byPath('parity-a', { locale: 'en', reconstruct: false }),
        'byVersion A v1 all': await q.getDocumentByVersion({ document_version_id: docA.v1 }),
        'byVersion A v1 de': await q.getDocumentByVersion({
          document_version_id: docA.v1,
          locale: 'de',
        }),
        'byVersion A v2 en': await q.getDocumentByVersion({
          document_version_id: docA.v2,
          locale: 'en',
          collection_id: collectionId,
        }),
      }

      expect(normalise(results, new Map())).toMatchSnapshot()
    })
  })
}
