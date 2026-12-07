/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { IDbAdapter, MultiCollectionDefinition } from '@byline/core'
import { beforeAll, describe, expect, it } from 'vitest'

import type { ConformanceHooks } from '../index.js'

/**
 * A block's editorial label is stored in the payload of the block's
 * `byline_store_meta` row. These cases cover storage only, through the
 * adapter's own commands and queries: the label round-trips, follows the
 * block's `_id` through a reorder, and stays on an earlier version.
 */
export function blockLabelStorageSuite(hooks: ConformanceHooks) {
  describe('Block label storage', () => {
    const definition: MultiCollectionDefinition = {
      path: 'block-label-storage',
      labels: { singular: 'Page', plural: 'Pages' },
      fields: [
        {
          name: 'content',
          type: 'blocks',
          blocks: [{ blockType: 'note', fields: [{ name: 'body', type: 'text' }] }],
        },
      ],
    }
    let adapter: IDbAdapter
    let collectionId: string
    let documentId: string
    let firstVersionId: string

    const read = async () => {
      const doc = await adapter.queries.documents.getDocumentById({
        collection_id: collectionId,
        document_id: documentId,
        locale: 'all',
        reconstruct: true,
      })
      return doc?.fields.content as Record<string, unknown>[]
    }

    beforeAll(async () => {
      await hooks.truncate()
      adapter = await hooks.createAdapter([definition])
      collectionId = (await adapter.commands.collections.create(definition.path, definition))[0]!.id
      const saved = await adapter.commands.documents.createDocumentVersion({
        collectionId,
        collectionVersion: 1,
        collectionConfig: definition,
        action: 'create',
        documentData: {
          content: [
            { _type: 'note', _label: 'Intro', body: 'One' },
            { _type: 'note', body: 'Two' },
          ],
        },
        locale: 'all',
        status: 'draft',
      })
      documentId = saved.document.document_id
      firstVersionId = saved.document.id
    })

    it('returns the label on the labelled block and no _label key on the other', async () => {
      const content = await read()

      expect(content.map((item) => item.body)).toEqual(['One', 'Two'])
      expect(content[0]?._label).toBe('Intro')
      expect(Object.hasOwn(content[1] ?? {}, '_label')).toBe(false)
    })

    it('keeps the label on the same _id after a reorder, and on the earlier version', async () => {
      const before = await read()
      const labelledId = before[0]?._id

      await adapter.commands.documents.createDocumentVersion({
        documentId,
        collectionId,
        collectionVersion: 1,
        collectionConfig: definition,
        action: 'update',
        documentData: { content: [before[1], before[0]] },
        locale: 'all',
        status: 'draft',
      })

      const after = await read()
      expect(after.map((item) => item.body)).toEqual(['Two', 'One'])
      expect(after[1]?._id).toBe(labelledId)
      expect(after[1]?._label).toBe('Intro')
      expect(Object.hasOwn(after[0] ?? {}, '_label')).toBe(false)

      const first = await adapter.queries.documents.getDocumentByVersion({
        document_version_id: firstVersionId,
        locale: 'all',
      })
      const firstContent = first?.fields.content as Record<string, unknown>[]
      expect(firstContent.map((item) => item.body)).toEqual(['One', 'Two'])
      expect(firstContent[0]?._label).toBe('Intro')
    })
  })
}
