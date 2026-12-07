/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { normalizeBlockLabels } from './normalize-block-labels.js'
import type { FieldSet } from '../@types/index.js'

const note = {
  blockType: 'note',
  fields: [{ name: 'body', type: 'text' as const, optional: true }],
}
const fields: FieldSet = [
  {
    name: 'content',
    type: 'blocks',
    blocks: [
      note,
      {
        blockType: 'section',
        fields: [
          { name: 'inner', type: 'blocks', blocks: [note] },
          {
            name: 'layout',
            type: 'group',
            fields: [
              {
                name: 'rows',
                type: 'array',
                fields: [{ name: 'cells', type: 'blocks', blocks: [note] }],
              },
            ],
          },
        ],
      },
    ],
  },
]

describe('normalizeBlockLabels', () => {
  it('trims labels and removes blank ones, at every depth', () => {
    const data = {
      content: [
        { _type: 'note', _label: '  Intro  ' },
        { _type: 'note', _label: '   ' },
        {
          _type: 'section',
          _label: 'Body ',
          inner: [{ _type: 'note', _label: ' Nested' }],
          layout: { rows: [{ cells: [{ _type: 'note', _label: ' Cell ' }] }] },
        },
      ],
    }

    normalizeBlockLabels(fields, data)

    expect(data.content).toEqual([
      { _type: 'note', _label: 'Intro' },
      { _type: 'note' },
      {
        _type: 'section',
        _label: 'Body',
        inner: [{ _type: 'note', _label: 'Nested' }],
        layout: { rows: [{ cells: [{ _type: 'note', _label: 'Cell' }] }] },
      },
    ])
  })

  it('leaves a label that is not text for validation to report', () => {
    const data = { content: [{ _type: 'note', _label: 7 }] }
    normalizeBlockLabels(fields, data)
    expect(data.content[0]?._label).toBe(7)
  })

  it('ignores values that are not shaped like the schema', () => {
    const data = { content: 'not a list' }
    expect(() => normalizeBlockLabels(fields, data)).not.toThrow()
  })
})
