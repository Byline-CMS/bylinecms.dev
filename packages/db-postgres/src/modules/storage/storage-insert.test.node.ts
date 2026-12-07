/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { type FieldSet, flattenFieldSetData } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { prepareFieldInsertBuckets } from './storage-insert.js'

const fields: FieldSet = [
  {
    name: 'content',
    type: 'blocks',
    blocks: [{ blockType: 'note', fields: [{ name: 'body', type: 'text', optional: true }] }],
  },
]

describe('prepareFieldInsertBuckets — block metadata', () => {
  it('writes a block label into the meta row payload, and null when there is none', () => {
    const flattened = flattenFieldSetData(
      fields,
      {
        content: [
          { _id: 'block-1', _type: 'note', _label: 'Intro', body: 'One' },
          { _id: 'block-2', _type: 'note', body: 'Two' },
        ],
      },
      'en'
    )

    const { meta, text } = prepareFieldInsertBuckets(flattened, 'version-1', 'collection-1')

    expect(meta.map((row) => [row.item_id, row.meta])).toEqual([
      ['block-1', { label: 'Intro' }],
      ['block-2', null],
    ])
    expect(text.map((row) => row.field_name)).toEqual(['body', 'body'])
  })
})
