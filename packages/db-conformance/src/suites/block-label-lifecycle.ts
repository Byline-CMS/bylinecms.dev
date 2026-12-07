/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { createSuperAdminContext } from '@byline/auth'
import type { BylineLogger, IDbAdapter, MultiCollectionDefinition } from '@byline/core'
import { defineLogger } from '@byline/core/logger'
import {
  copyToLocale,
  createDocument,
  type DocumentLifecycleContext,
  duplicateDocument,
  updateDocument,
  updateDocumentWithPatches,
} from '@byline/core/services'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ConformanceHooks } from '../index.js'

/**
 * A block's editorial label through the document lifecycle. Every write goes
 * through the lifecycle services, so these cases cover what the storage suite
 * cannot: the single-locale structural save, a full write that omits a label,
 * write normalisation and validation, patches, copy-to-locale and duplication.
 *
 * The cases share one document and run in order.
 */
export function blockLabelLifecycleSuite(hooks: ConformanceHooks) {
  describe('Block label lifecycle', () => {
    const definition: MultiCollectionDefinition = {
      path: 'block-label-lifecycle',
      labels: { singular: 'Page', plural: 'Pages' },
      fields: [
        {
          name: 'content',
          type: 'blocks',
          blocks: [
            {
              blockType: 'note',
              fields: [{ name: 'body', type: 'text', localized: true, optional: true }],
            },
          ],
        },
      ],
    }
    const logger = Object.fromEntries(
      ['log', 'fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].map((key) => [
        key,
        vi.fn(),
      ])
    ) as unknown as BylineLogger
    const loggerKey = Symbol.for('__byline_logger__')
    const globals = globalThis as Record<symbol, unknown>
    let previousLogger: unknown
    let adapter: IDbAdapter
    let collectionId: string
    let documentId: string
    let idA: string
    let idB: string
    let introVersionId: string
    let leadVersionId: string

    type Item = Record<string, any>
    const context = (): DocumentLifecycleContext => ({
      db: adapter,
      definition,
      collectionPath: definition.path,
      collectionId,
      collectionVersion: 1,
      defaultLocale: 'en',
      logger,
      requestContext: createSuperAdminContext(),
    })
    const read = async (locale: string, id = documentId) => {
      const doc = await adapter.queries.documents.getDocumentById({
        collection_id: collectionId,
        document_id: id,
        locale,
        reconstruct: true,
      })
      return { versionId: doc.document_version_id as string, content: doc.fields.content as Item[] }
    }
    const readVersion = async (versionId: string) => {
      const doc = await adapter.queries.documents.getDocumentByVersion({
        document_version_id: versionId,
        locale: 'all',
      })
      return doc.fields.content as Item[]
    }
    const revision = (id = documentId) =>
      adapter.queries.documents.getDocumentRevision({
        collection_id: collectionId,
        document_id: id,
      })
    const save = async (locale: string, content: Item[]) =>
      updateDocument(context(), {
        documentId,
        expectedRevision: (await revision())!,
        locale,
        data: { content },
      })
    const block = (content: Item[], id: string) => content.find((item) => item._id === id) as Item

    beforeAll(async () => {
      await hooks.truncate()
      previousLogger = globals[loggerKey]
      defineLogger(logger)
      adapter = await hooks.createAdapter([definition])
      collectionId = (await adapter.commands.collections.create(definition.path, definition))[0]!.id
    })
    afterAll(() => {
      if (previousLogger === undefined) delete globals[loggerKey]
      else globals[loggerKey] = previousLogger
    })

    it('stores a label added by a default-locale update', async () => {
      const created = await createDocument(context(), {
        locale: 'en',
        data: {
          content: [
            { _type: 'note', body: 'A' },
            { _type: 'note', body: 'B' },
          ],
        },
      })
      documentId = created.documentId
      const { content } = await read('en')
      idA = content[0]?._id
      idB = content[1]?._id

      await save('en', [{ ...content[0], _label: 'Intro' }, content[1] as Item])

      const saved = await read('en')
      introVersionId = saved.versionId
      expect(saved.content[0]?._label).toBe('Intro')
      expect(Object.hasOwn(saved.content[1] ?? {}, '_label')).toBe(false)
    })

    it('keeps labels by identity through a reorder and rename saved in a second locale', async () => {
      await save('fr', [
        { _id: idB, _type: 'note', body: 'B-fr' },
        { _id: idA, _type: 'note', _label: 'Lead', body: 'A-fr' },
      ])

      for (const locale of ['fr', 'en']) {
        const { content } = await read(locale)
        expect(content.map((item) => item._id)).toEqual([idB, idA])
        expect(content[1]?._label).toBe('Lead')
        expect(Object.hasOwn(content[0] ?? {}, '_label')).toBe(false)
      }
      const all = await read('all')
      leadVersionId = all.versionId
      expect(block(all.content, idA).body).toEqual({ en: 'A', fr: 'A-fr' })
      expect(block(all.content, idB).body).toEqual({ en: 'B', fr: 'B-fr' })

      const earlier = await readVersion(introVersionId)
      expect(earlier.map((item) => item._id)).toEqual([idA, idB])
      expect(earlier[0]?._label).toBe('Intro')
    })

    it('clears a label that a full write omits, and leaves the earlier version alone', async () => {
      const { content } = await read('en')
      await save(
        'en',
        content.map(({ _label, ...item }) => item)
      )

      const saved = await read('en')
      expect(Object.hasOwn(block(saved.content, idA), '_label')).toBe(false)
      expect(block(await readVersion(leadVersionId), idA)._label).toBe('Lead')
    })

    it('trims a label, treats a blank one as no label and rejects one over 80 characters', async () => {
      const { content } = await read('en')
      const withLabel = (_label: string) =>
        content.map((item) => (item._id === idA ? { ...item, _label } : item))

      await save('en', withLabel('  Trimmed  '))
      expect(block((await read('en')).content, idA)._label).toBe('Trimmed')

      await save('en', withLabel('   '))
      expect(Object.hasOwn(block((await read('en')).content, idA), '_label')).toBe(false)

      const before = await read('all')
      await expect(save('en', withLabel('x'.repeat(81)))).rejects.toMatchObject({
        code: 'ERR_VALIDATION',
        details: {
          reason: 'invalid_document_fields',
          issues: [{ field: `content[id=${idA}]`, kind: 'invalid', message: 'blockLabel.tooLong' }],
        },
      })
      expect((await read('all')).versionId).toBe(before.versionId)
    })

    it('labels a block inserted in the same patch save, then renames and clears it', async () => {
      const patch = async (patches: Parameters<typeof updateDocumentWithPatches>[1]['patches']) =>
        updateDocumentWithPatches(context(), {
          documentId,
          expectedRevision: (await revision())!,
          locale: 'en',
          patches,
        })
      const idC = '0198c0de-0000-7000-8000-00000000000c'

      await patch([
        { kind: 'array.insert', path: 'content', item: { _id: idC, _type: 'note', body: 'C' } },
        { kind: 'block.setLabel', path: 'content', blockId: idC, label: ' Fresh ' },
      ])
      const inserted = await read('all')
      expect(block(inserted.content, idC)._label).toBe('Fresh')
      expect(block(inserted.content, idA).body).toEqual({ en: 'A', fr: 'A-fr' })

      await patch([{ kind: 'block.setLabel', path: 'content', blockId: idC, label: 'Renamed' }])
      expect(block((await read('fr')).content, idC)._label).toBe('Renamed')

      await patch([{ kind: 'block.setLabel', path: 'content', blockId: idC, label: null }])
      expect(Object.hasOwn(block((await read('en')).content, idC), '_label')).toBe(false)

      await patch([{ kind: 'block.setLabel', path: 'content', blockId: idC, label: 'Closing' }])

      const before = await read('all')
      await expect(
        patch([{ kind: 'block.setLabel', path: 'content', blockId: idC, label: 'x'.repeat(81) }])
      ).rejects.toMatchObject({
        code: 'ERR_VALIDATION',
        details: {
          reason: 'invalid_document_fields',
          issues: [{ field: `content[id=${idC}]`, kind: 'invalid', message: 'blockLabel.tooLong' }],
        },
      })
      await expect(
        patch([
          { kind: 'block.setLabel', path: 'content', blockId: idC, label: 7 as unknown as string },
        ])
      ).rejects.toMatchObject({ code: 'ERR_PATCH_FAILED' })
      const after = await read('all')
      expect(after.versionId).toBe(before.versionId)
      expect(block(after.content, idC)._label).toBe('Closing')
    })

    it('keeps labels through copy-to-locale and gives a duplicate the labels with fresh ids', async () => {
      await copyToLocale(context(), {
        documentId,
        expectedRevision: (await revision())!,
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: true,
      })
      const copied = await read('all')
      const labelled = copied.content.filter((item) => item._label !== undefined)
      expect(labelled.map((item) => item._label)).toEqual(['Closing'])
      expect(labelled[0]?.body).toEqual({ en: 'C', fr: 'C' })

      const duplicate = await duplicateDocument(context(), {
        sourceDocumentId: documentId,
        expectedRevision: (await revision())!,
      })
      const { content } = await read('all', duplicate.documentId)
      expect(content.map((item) => item._label)).toEqual(copied.content.map((item) => item._label))
      const sourceIds = new Set(copied.content.map((item) => item._id))
      expect(content.every((item) => item._id && !sourceIds.has(item._id))).toBe(true)
    })
  })
}
