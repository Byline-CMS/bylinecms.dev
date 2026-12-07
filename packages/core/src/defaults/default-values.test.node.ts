/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it, vi } from 'vitest'

import {
  buildInitialDataFromFields,
  checkBlocksDefault,
  resolveFieldDefaultValue,
} from './default-values.js'
import type {
  Block,
  BlocksField,
  DefaultValueContext,
  Field,
  IntegerField,
} from '../@types/field-types.js'

const heading: Field = { name: 'heading', label: 'Heading', type: 'text', optional: true }
const limit: IntegerField = { name: 'limit', label: 'Limit', type: 'integer', defaultValue: 5 }

const news: Block = { blockType: 'news', fields: [heading, limit] }
const stories: Block = { blockType: 'stories', fields: [heading] }

const field: BlocksField = {
  name: 'sidebar',
  label: 'Sidebar',
  type: 'blocks',
  optional: true,
  blocks: [news, stories],
}

const ctx: DefaultValueContext = { data: {}, now: () => new Date() }

// Normalisation is internal to the shared resolver, so the tests reach it the
// way every caller does: through `resolveFieldDefaultValue`.
const normalizeBlocksDefault = (
  target: BlocksField,
  value: unknown,
  context: DefaultValueContext
): Promise<Array<Record<string, unknown>>> =>
  resolveFieldDefaultValue({ ...target, defaultValue: value as never }, context) as Promise<
    Array<Record<string, unknown>>
  >

describe('blocks field defaults', () => {
  it('converts block definitions to items with fresh ids', async () => {
    const out = await resolveFieldDefaultValue({ ...field, defaultValue: [stories, news] })
    expect(out).toEqual([
      { _id: expect.any(String), _type: 'stories' },
      { _id: expect.any(String), _type: 'news', limit: 5 },
    ])
  })

  it('gives two entries of the same definition different ids', async () => {
    const [a, b] = await normalizeBlocksDefault(field, [news, news], ctx)
    expect(a?._id).not.toBe(b?._id)
  })

  it('uses ctx.uuid when supplied and replaces a declared _id', async () => {
    const out = await normalizeBlocksDefault(field, [{ _type: 'news', _id: 'static' }], {
      ...ctx,
      uuid: () => 'fresh',
    })
    expect(out[0]?._id).toBe('fresh')
  })

  it('keeps explicit values and does not run the default for a field the item sets', async () => {
    const spy = vi.fn(() => 9)
    const counted: Block = { ...news, fields: [heading, { ...limit, defaultValue: spy }] }
    const out = await normalizeBlocksDefault(
      { ...field, blocks: [counted] },
      [{ _type: 'news', limit: 2, heading: 'Latest' }],
      ctx
    )
    expect(out[0]).toMatchObject({ limit: 2, heading: 'Latest' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('treats an object with _type as an explicit item even when it has blockType and fields keys', async () => {
    const odd: Block = {
      blockType: 'odd',
      fields: [
        { name: 'blockType', label: 'Block type', type: 'text', optional: true },
        {
          name: 'fields',
          label: 'Fields',
          type: 'array',
          optional: true,
          fields: [{ name: 'x', label: 'X', type: 'text' }],
        },
      ],
    }
    const out = await normalizeBlocksDefault(
      { ...field, blocks: [odd] },
      [{ _type: 'odd', blockType: 'x', fields: [] }],
      ctx
    )
    expect(out[0]).toMatchObject({ _type: 'odd', blockType: 'x', fields: [] })
  })

  it('lets the default for an omitted field read the explicit values', async () => {
    const reads: Block = {
      ...news,
      fields: [heading, { ...limit, defaultValue: (c) => (c.data.heading === 'Latest' ? 3 : 5) }],
    }
    const out = await normalizeBlocksDefault(
      { ...field, blocks: [reads] },
      [{ _type: 'news', heading: 'Latest' }],
      ctx
    )
    expect(out[0]?.limit).toBe(3)
  })

  it('resolves an empty default to an empty list', async () => {
    expect(await resolveFieldDefaultValue({ ...field, defaultValue: [] })).toEqual([])
  })

  it('normalises the result of a function default', async () => {
    const out = await resolveFieldDefaultValue({ ...field, defaultValue: () => [stories] })
    expect(out).toEqual([{ _id: expect.any(String), _type: 'stories' }])
  })

  it('throws naming the field when a function default returns a non-array', async () => {
    await expect(
      resolveFieldDefaultValue({ ...field, defaultValue: () => 'news' as never })
    ).rejects.toThrow('Blocks field "sidebar": default must be an array of blocks.')
  })

  it('rejects a block type the field does not allow', async () => {
    await expect(normalizeBlocksDefault(field, [{ _type: 'gallery' }], ctx)).rejects.toThrow(
      'default item 1 names block type "gallery", which is not in the field\'s blocks list.'
    )
  })

  it('rejects a key the block does not declare', () => {
    expect(checkBlocksDefault(field, [{ _type: 'news', headng: 'x' }], 'P:')).toEqual([
      'P: default item 1 sets "headng", which block "news" does not declare.',
    ])
  })

  it('rejects an item that is neither a definition nor an explicit item', () => {
    expect(checkBlocksDefault(field, ['news'], 'P:')).toEqual([
      'P: default item 1 must be a block definition or an object with _type.',
    ])
  })

  it('normalises a defaulted blocks field nested in a seeded block', async () => {
    const inner: BlocksField = { ...field, name: 'inner', defaultValue: [stories] }
    const outer: Block = { blockType: 'outer', fields: [inner] }
    const out = await normalizeBlocksDefault({ ...field, blocks: [outer] }, [outer], ctx)
    expect(out[0]?.inner).toEqual([{ _id: expect.any(String), _type: 'stories' }])
  })

  describe('explicit nested content', () => {
    const child: Block = { blockType: 'child', fields: [heading, limit] }
    const inside: BlocksField = {
      name: 'inside',
      label: 'Inside',
      type: 'blocks',
      optional: true,
      blocks: [child],
    }
    const parent: Block = {
      blockType: 'parent',
      fields: [
        inside,
        {
          name: 'wrapper',
          label: 'Wrapper',
          type: 'group',
          optional: true,
          fields: [{ ...inside, name: 'grouped' }],
        },
        {
          name: 'rows',
          label: 'Rows',
          type: 'array',
          optional: true,
          fields: [heading, { ...inside, name: 'nested' }],
        },
        { name: 'body', label: 'Body', type: 'richText', optional: true },
      ],
    }
    const outer: BlocksField = { ...field, blocks: [parent] }

    it('gives an explicitly supplied nested block a fresh id and its field defaults', async () => {
      const out = await normalizeBlocksDefault(
        outer,
        [{ _type: 'parent', inside: [{ _type: 'child', _id: 'static', heading: 'Kept' }] }],
        ctx
      )
      const nested = out[0]?.inside as Array<Record<string, unknown>>
      expect(nested).toEqual([
        { _id: expect.any(String), _type: 'child', heading: 'Kept', limit: 5 },
      ])
      expect(nested[0]?._id).not.toBe('static')
      expect(nested[0]?._id).not.toBe(out[0]?._id)
    })

    it('accepts a block definition as a supplied nested block', async () => {
      const out = await normalizeBlocksDefault(outer, [{ _type: 'parent', inside: [child] }], ctx)
      expect(out[0]?.inside).toEqual([{ _id: expect.any(String), _type: 'child', limit: 5 }])
    })

    it('reaches supplied blocks through groups and array items, giving array items ids', async () => {
      const out = await normalizeBlocksDefault(
        outer,
        [
          {
            _type: 'parent',
            wrapper: { grouped: [{ _type: 'child' }] },
            rows: [{ _id: 'static', heading: 'Row', nested: [{ _type: 'child', limit: 1 }] }],
          },
        ],
        ctx
      )
      const item = out[0] as Record<string, any>
      expect(item.wrapper.grouped).toEqual([{ _id: expect.any(String), _type: 'child', limit: 5 }])
      expect(item.rows).toEqual([
        {
          _id: expect.any(String),
          heading: 'Row',
          nested: [{ _id: expect.any(String), _type: 'child', limit: 1 }],
        },
      ])
      expect(item.rows[0]._id).not.toBe('static')
    })

    it('does not run the default of a nested field the item sets', async () => {
      const spy = vi.fn(() => 9)
      const counted: Block = { ...child, fields: [heading, { ...limit, defaultValue: spy }] }
      const counting: Block = { ...parent, fields: [{ ...inside, blocks: [counted] }] }
      await normalizeBlocksDefault(
        { ...field, blocks: [counting] },
        [{ _type: 'parent', inside: [{ _type: 'child', limit: 2 }] }],
        ctx
      )
      expect(spy).not.toHaveBeenCalled()
    })

    it('leaves opaque JSON values untouched', async () => {
      const body = { root: { children: [{ _type: 'child', _id: 'keep', fields: [] }] } }
      const out = await normalizeBlocksDefault(outer, [{ _type: 'parent', body }], ctx)
      expect(out[0]?.body).toEqual(body)
    })

    it('reports an invalid supplied nested block with its position', () => {
      expect(
        checkBlocksDefault(outer, [{ _type: 'parent', inside: [{ _type: 'gallery' }] }], 'P:')
      ).toEqual([
        'P: default item 1 field "inside": default item 1 names block type "gallery", which is not in the field\'s blocks list.',
      ])
    })
  })

  it('throws when a declared function default returns undefined', async () => {
    await expect(
      resolveFieldDefaultValue({ ...field, defaultValue: () => undefined as never })
    ).rejects.toThrow('Blocks field "sidebar": default must be an array of blocks.')
  })

  it('leaves a blocks field with no declared default absent', async () => {
    expect(await resolveFieldDefaultValue(field)).toBeUndefined()
    expect(await buildInitialDataFromFields([field])).toEqual({})
  })

  it('does not treat an inherited property name as an explicit value', async () => {
    const odd: Block = {
      blockType: 'odd',
      fields: [{ name: 'toString', label: 'To string', type: 'text', defaultValue: 'filled' }],
    }
    const out = await normalizeBlocksDefault({ ...field, blocks: [odd] }, [{ _type: 'odd' }], ctx)
    expect(out[0]?.toString).toBe('filled')
  })

  it('produces JSON-serialisable output', async () => {
    const out = await normalizeBlocksDefault(field, [stories, { _type: 'news' }], ctx)
    expect(JSON.parse(JSON.stringify(out))).toEqual(out)
  })

  it('seeds a top-level blocks default through buildInitialDataFromFields', async () => {
    const data = await buildInitialDataFromFields([{ ...field, defaultValue: [stories] }])
    expect(data.sidebar).toEqual([{ _id: expect.any(String), _type: 'stories' }])
  })
})

describe('block labels in blocks defaults', () => {
  const labelled: BlocksField = {
    name: 'sidebar',
    type: 'blocks',
    blocks: [{ blockType: 'news', fields: [{ name: 'heading', type: 'text', optional: true }] }],
  }

  it('keeps a trimmed label from an explicit default item', async () => {
    const field: BlocksField = { ...labelled, defaultValue: [{ _type: 'news', _label: ' Lead ' }] }
    const data = await buildInitialDataFromFields([field], { uuid: () => 'fresh' })
    expect(data.sidebar).toEqual([{ _id: 'fresh', _type: 'news', _label: 'Lead' }])
  })

  it('leaves the label off when the default item has a blank one', async () => {
    const field: BlocksField = { ...labelled, defaultValue: [{ _type: 'news', _label: '  ' }] }
    const data = await buildInitialDataFromFields([field], { uuid: () => 'fresh' })
    expect(data.sidebar).toEqual([{ _id: 'fresh', _type: 'news' }])
  })

  it('accepts a label and reports an over-long or non-text one with its position', () => {
    expect(checkBlocksDefault(labelled, [{ _type: 'news', _label: 'Lead' }], 'P:')).toEqual([])
    expect(
      checkBlocksDefault(
        labelled,
        [
          { _type: 'news' },
          { _type: 'news', _label: 'x'.repeat(81) },
          { _type: 'news', _label: 7 },
        ],
        'P:'
      )
    ).toEqual([
      'P: default item 2: block label must be 80 characters or fewer.',
      'P: default item 3: block label must be text.',
    ])
  })
})
