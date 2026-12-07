/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it, vi } from 'vitest'

import {
  blockLabelIssue,
  cleanBlockLabel,
  decodeBlockMeta,
  encodeBlockMeta,
} from './block-label.js'
import { flattenFieldSetData } from './storage-flatten.js'
import { reconstructStoredFields } from './storage-reconstruct.js'
import { restoreFieldSetData } from './storage-restore.js'
import type { BlocksField, FieldSet, MultiCollectionDefinition } from '../@types/index.js'

const logger = vi.hoisted(() => ({ warn: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ getLogger: () => logger }))

const quote = { blockType: 'quote', fields: [{ name: 'text', type: 'text' as const }] }
const retired = { ...quote, blockType: 'retired' }
const content: BlocksField = { name: 'content', type: 'blocks', blocks: [quote, retired] }
const fields: FieldSet = [
  content,
  {
    name: 'rows',
    type: 'array',
    optional: true,
    fields: [{ name: 'text', type: 'text' }],
  },
]
const definition: MultiCollectionDefinition = {
  path: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  fields: [...fields],
}

const metaOf = (rows: ReturnType<typeof flattenFieldSetData>) =>
  rows.filter((row) => row.field_type === 'meta')

describe('block label helper', () => {
  it('trims a label and treats blank or non-text as no label', () => {
    expect(cleanBlockLabel('  Intro  ')).toBe('Intro')
    expect(cleanBlockLabel('   ')).toBeUndefined()
    expect(cleanBlockLabel(7)).toBeUndefined()
  })

  it('accepts 80 characters after trimming and rejects 81', () => {
    expect(blockLabelIssue('x'.repeat(80))).toBeUndefined()
    expect(blockLabelIssue(`  ${'x'.repeat(80)}  `)).toBeUndefined()
    expect(blockLabelIssue('x'.repeat(81))).toBe('blockLabel.tooLong')
    expect(blockLabelIssue(7)).toBe('blockLabel.invalid')
    expect(blockLabelIssue(undefined)).toBeUndefined()
  })

  it('encodes and decodes the meta payload', () => {
    expect(encodeBlockMeta('Intro')).toEqual({ label: 'Intro' })
    expect(encodeBlockMeta(undefined)).toBeNull()
    expect(decodeBlockMeta({ label: 'Intro', icon: 'x' })).toBe('Intro')
    expect(decodeBlockMeta({ label: '  ' })).toBeUndefined()
    expect(decodeBlockMeta({ label: 7 })).toBeUndefined()
    expect(decodeBlockMeta(null)).toBeUndefined()
  })
})

describe('block label storage', () => {
  it('writes a cleaned label into the block meta row and not as field data', () => {
    const rows = flattenFieldSetData(
      fields,
      { content: [{ _id: 'a', _type: 'quote', _label: ' Intro ', text: 'x' }] },
      'en'
    )
    expect(metaOf(rows)).toEqual([
      expect.objectContaining({ item_id: 'a', meta: { label: 'Intro' } }),
    ])
    expect(rows.some((row) => row.field_path.includes('_label'))).toBe(false)
  })

  it('writes a null payload for a block with no label or a blank one', () => {
    const rows = flattenFieldSetData(
      fields,
      {
        content: [
          { _id: 'a', _type: 'quote', text: 'x' },
          { _id: 'b', _type: 'quote', _label: '   ', text: 'y' },
        ],
      },
      'en'
    )
    expect(metaOf(rows).map((row) => (row as { meta?: unknown }).meta)).toEqual([null, null])
  })

  it('round-trips a label through flatten and restore, leaving unlabelled blocks without the key', () => {
    const original = {
      content: [
        { _id: 'a', _type: 'quote', _label: 'Intro', text: 'x' },
        { _id: 'b', _type: 'quote', text: 'y' },
      ],
    }
    const restored = restoreFieldSetData(fields, flattenFieldSetData(fields, original, 'en'), 'en')
    expect(restored.warnings).toEqual([])
    expect(restored.data).toEqual(original)
    expect('_label' in restored.data.content[1]).toBe(false)
  })

  it('restores a label from a stored meta row', () => {
    const read = (meta: Record<string, unknown> | null) =>
      reconstructStoredFields({
        rows: [],
        definition,
        locale: 'en',
        defaultContentLocale: 'en',
        metaRows: [{ type: 'group', path: 'content.0.quote', item_id: 'a', meta }],
      }).fields.content[0]

    expect(read({ label: 'Intro' })).toEqual({ _id: 'a', _type: 'quote', _label: 'Intro' })
    expect('_label' in read(null)).toBe(false)
    expect('_label' in read({ icon: 'star' })).toBe(false)
  })

  it('ignores a payload on an array item row and never labels array items', () => {
    const result = reconstructStoredFields({
      rows: [],
      definition,
      locale: 'en',
      defaultContentLocale: 'en',
      metaRows: [{ type: 'array_item', path: 'rows.0', item_id: 'r', meta: { label: 'Intro' } }],
    })
    expect(result.fields.rows[0]).toEqual({ _id: 'r' })

    const rows = flattenFieldSetData(fields, { content: [], rows: [{ _id: 'r', text: 'x' }] }, 'en')
    expect((metaOf(rows)[0] as { meta?: unknown }).meta).toBeNull()
  })

  it('reports an unavailable block identically with and without a stored label', () => {
    const after: FieldSet = [{ ...content, blocks: [quote] }]
    const report = (label?: string) =>
      restoreFieldSetData(
        after,
        flattenFieldSetData(
          fields,
          {
            content: [
              { _id: 'a', _type: 'retired', text: 'x', ...(label ? { _label: label } : {}) },
              { _id: 'b', _type: 'quote', text: 'y' },
            ],
          },
          'en'
        ),
        'en'
      )
    expect(report('Intro').unavailableBlocks).toEqual(report().unavailableBlocks)
    expect(report('Intro').data).toEqual(report().data)
  })
})
