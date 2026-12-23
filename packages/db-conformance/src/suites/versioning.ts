/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { CollectionDefinition, IDbAdapter } from '@byline/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ConformanceHooks } from '../index.js'

const timestamp = Date.now()

const VersionsCollectionConfig: CollectionDefinition = {
  path: `versioning-${timestamp}`,
  labels: {
    singular: 'Version',
    plural: 'Versions',
  },
  fields: [
    { name: 'sku', type: 'text' /* unique: true */ },
    { name: 'name', type: 'text', localized: true },
    { name: 'description', type: 'richText', localized: true },
    { name: 'price', type: 'decimal' },
    { name: 'inStock', type: 'boolean' },
    { name: 'releaseDate', type: 'datetime', optional: true },
    { name: 'category', type: 'relation', targetCollection: 'categories', optional: true },
    {
      name: 'images',
      type: 'array',
      fields: [
        {
          name: 'imageItem',
          type: 'array',
          fields: [
            { name: 'image', type: 'file' },
            { name: 'alt', type: 'text', localized: true },
            { name: 'caption', type: 'text', optional: true, localized: true },
          ],
        },
      ],
    },
    {
      name: 'specifications',
      type: 'array',
      fields: [
        {
          name: 'specificationItem',
          type: 'array',
          fields: [
            { name: 'key', type: 'text', localized: true },
            { name: 'value', type: 'text', localized: true },
            { name: 'unit', type: 'text', optional: true },
          ],
        },
      ],
    },
    {
      name: 'reviews',
      type: 'array',
      fields: [
        {
          name: 'reviewItem',
          type: 'array',
          fields: [
            { name: 'rating', type: 'integer' },
            { name: 'comment', type: 'richText', localized: false },
          ],
        },
      ],
    },
  ],
}

// Complex test document with many fields and arrays
const complexProductDocument = {
  sku: 'FOO-12345',
  name: {
    en: 'Premium Wireless Headphones',
    es: 'Auriculares Inalámbricos Premium',
    fr: 'Casque Sans Fil Premium',
  },
  description: {
    en: {
      type: 'paragraph',
      content: [{ type: 'text', text: 'High-quality wireless headphones with noise cancellation' }],
    },
    es: {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Auriculares inalámbricos de alta calidad con cancelación de ruido' },
      ],
    },
    fr: {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Casque sans fil de haute qualité avec suppression du bruit' },
      ],
    },
  },
  price: '299.99',
  inStock: true,
  releaseDate: new Date('2024-01-15T10:00:00Z'),
  images: [
    {
      imageItem: {
        image: {
          fileId: '018dd0b2-9a2a-7f01-b8b2-a0c719d0f5b3',
          filename: 'headphones-main.jpg',
          originalFilename: 'wireless-headphones.jpg',
          mimeType: 'image/jpeg',
          fileSize: 2048000,
          storageProvider: 's3',
          storagePath: '/products/img-001.jpg',
        },
        alt: {
          en: 'Premium wireless headphones front view',
          es: 'Vista frontal de auriculares inalámbricos premium',
          fr: 'Vue de face du casque sans fil premium',
        },
        caption: {
          en: 'Sleek design with premium materials',
          es: 'Diseño elegante con materiales premium',
          fr: 'Design élégant avec des matériaux premium',
        },
      },
    },
    {
      imageItem: {
        image: {
          fileId: '018dd0b2-9a2a-7f02-8e73-f4c5a9e3d6b8',
          filename: 'headphones-side.jpg',
          originalFilename: 'side-view.jpg',
          mimeType: 'image/jpeg',
          fileSize: 1536000,
          storageProvider: 's3',
          storagePath: '/products/img-002.jpg',
        },
        alt: {
          en: 'Side view showing comfort padding',
          es: 'Vista lateral mostrando acolchado cómodo',
          fr: 'Vue de côté montrant le rembourrage confortable',
        },
        caption: {
          en: 'Side view showing comfort padding',
          es: 'Vista lateral mostrando acolchado cómodo',
          fr: 'Vue de côté montrant le rembourrage confortable',
        },
      },
    },
  ],
  specifications: [
    {
      specificationItem: {
        key: {
          en: 'Battery Life',
          es: 'Duración de la Batería',
          fr: 'Autonomie de la Batterie',
        },
        value: {
          en: '30 hours',
          es: '30 horas',
          fr: '30 heures',
        },
        unit: 'hours',
      },
    },
    {
      specificationItem: {
        key: {
          en: 'Weight',
          es: 'Peso',
          fr: 'Poids',
        },
        value: {
          en: '250g',
          es: '250g',
          fr: '250g',
        },
        unit: 'grams',
      },
    },
    {
      specificationItem: {
        key: {
          en: 'Driver Size',
          es: 'Tamaño del Driver',
          fr: 'Taille du Haut-parleur',
        },
        value: {
          en: '40mm',
          es: '40mm',
          fr: '40mm',
        },
        unit: 'mm',
      },
    },
  ],
  reviews: [
    {
      reviewItem: { rating: 5, comment: { root: { paragraph: 'Some review text here...' } } },
    },
    {
      reviewItem: {
        rating: 6,
        comment: { root: { paragraph: 'Some more reviews here...' } },
      },
    },
  ],
}

/**
 * Ported from `packages/db-postgres/src/modules/storage/tests/storage-versioning.test.ts`.
 * Adapter construction now goes through `hooks` instead of `setupTestDB` —
 * test bodies are otherwise verbatim.
 */
export function versioningSuite(hooks: ConformanceHooks): void {
  let adapter: IDbAdapter
  let testCollection: { id: string; name: string } = {} as any

  describe('03 Document Creation and Versioning', () => {
    beforeAll(async () => {
      await hooks.truncate()
      adapter = await hooks.createAdapter([VersionsCollectionConfig])

      const result = await adapter.commands.collections.create(
        VersionsCollectionConfig.path,
        VersionsCollectionConfig
      )

      const collection = result[0]

      if (collection == null) {
        throw new Error('Failed to create test collection')
      }

      testCollection = { id: collection.id, name: collection.path }
    })

    afterAll(async () => {
      try {
        await adapter.commands.collections.delete(testCollection.id)
      } catch (error) {
        console.error('Failed to cleanup test collection:', error)
      }
    })

    describe('Should create documents and document versions', () => {
      it('should create a document', async () => {
        const timestamp = Date.now()

        const docData = structuredClone(complexProductDocument)
        docData.sku = `PROD-${timestamp}`
        docData.name.en = `Product ${timestamp}`

        const result = await adapter.commands.documents.createDocumentVersion({
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'create',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })

        expect(result.document.document_id, 'Document creation failed').not.toBe(null)
      })

      it('should create a document and document version with the same path', async () => {
        const timestamp = Date.now()

        const docData = structuredClone(complexProductDocument)
        docData.sku = `PROD-${timestamp}`
        docData.name.en = `Product ${timestamp}`

        const firstVersion = await adapter.commands.documents.createDocumentVersion({
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'create',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })

        expect(firstVersion.document.document_id, 'Document creation failed').not.toBe(null)

        await adapter.commands.documents.createDocumentVersion({
          documentId: firstVersion.document.document_id,
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'update',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })
      })

      it('should create multiple versions of a document and return a version history', async () => {
        const timestamp = Date.now()

        const docData = structuredClone(complexProductDocument)
        docData.sku = `PROD-${timestamp}`
        docData.name.en = `Product ${timestamp}`

        const firstVersion = await adapter.commands.documents.createDocumentVersion({
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'create',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })

        expect(firstVersion.document.document_id, 'Document creation failed').not.toBe(null)

        const secondVersion = await adapter.commands.documents.createDocumentVersion({
          documentId: firstVersion.document.document_id,
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'update',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })

        expect(secondVersion.document.document_id, 'Document creation failed').not.toBe(null)

        const thirdVersion = await adapter.commands.documents.createDocumentVersion({
          documentId: firstVersion.document.document_id,
          collectionId: testCollection.id,
          collectionVersion: 1,
          collectionConfig: VersionsCollectionConfig,
          action: 'update',
          documentData: docData,
          path: docData.sku,
          locale: 'all',
          status: 'draft',
        })

        expect(thirdVersion.document.document_id, 'Document creation failed').not.toBe(null)

        await adapter.queries.documents.getDocumentHistory({
          collection_id: testCollection.id,
          document_id: firstVersion.document.document_id,
        })
      })
    })

    describe('History order', () => {
      async function createVersions(count: number) {
        const docData = structuredClone(complexProductDocument)
        docData.sku = `HIST-${Date.now()}-${Math.round(Math.random() * 1e6)}`
        let documentId: string | undefined
        const versionIds: string[] = []
        for (let index = 0; index < count; index++) {
          const created = await adapter.commands.documents.createDocumentVersion({
            documentId,
            collectionId: testCollection.id,
            collectionVersion: 1,
            collectionConfig: VersionsCollectionConfig,
            action: documentId == null ? 'create' : 'update',
            documentData: docData,
            path: docData.sku,
            locale: 'all',
            status: 'draft',
          })
          documentId = created.document.document_id
          versionIds.push(created.document.id as string)
        }
        return { documentId: documentId as string, versionIds }
      }

      async function pageThrough(documentId: string, desc: boolean, pages: number) {
        const seen: string[] = []
        for (let page = 1; page <= pages; page++) {
          const result = await adapter.queries.documents.getDocumentHistory({
            collection_id: testCollection.id,
            document_id: documentId,
            page,
            page_size: 1,
            desc,
          })
          expect(result.meta.total).toBe(pages)
          expect(result.meta.total_pages).toBe(pages)
          expect(result.documents).toHaveLength(1)
          seen.push(result.documents[0].document_version_id)
        }
        return seen
      }

      it('reports the order the query applied, whatever order was asked for', async () => {
        const { documentId } = await createVersions(1)
        const result = await adapter.queries.documents.getDocumentHistory({
          collection_id: testCollection.id,
          document_id: documentId,
          order: 'updated_at',
        })
        expect(result.meta.order).toBe('created_at')
        expect(result.meta.desc).toBe(true)
      })

      it('returns the total and no pages for a count-only read', async () => {
        const { documentId } = await createVersions(2)
        const result = await adapter.queries.documents.getDocumentHistory({
          collection_id: testCollection.id,
          document_id: documentId,
          page_size: 0,
        })
        expect(result.documents).toEqual([])
        expect(result.meta.total).toBe(2)
        expect(result.meta.total_pages).toBe(0)
      })

      if (hooks.setVersionCreatedAt) {
        it('pages through versions created at one instant without repeating or skipping one', async () => {
          const { documentId, versionIds } = await createVersions(4)
          await hooks.setVersionCreatedAt?.(versionIds, new Date('2031-01-01T00:00:00.000Z'))
          const byId = [...versionIds].sort()

          const ascending = await pageThrough(documentId, false, 4)
          expect(ascending).toEqual(byId)

          const descending = await pageThrough(documentId, true, 4)
          expect(descending).toEqual([...byId].reverse())
        })
      }
    })
  })
}
