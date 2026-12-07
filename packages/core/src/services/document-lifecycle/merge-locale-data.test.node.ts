/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { stripMetaIdsInPlace } from './internals.js'
import { mergeLocaleData } from './merge-locale-data.js'
import type { FieldSet } from '../../@types/index.js'

describe('block labels through copy-to-locale and duplication', () => {
  const fields: FieldSet = [
    {
      name: 'content',
      type: 'blocks',
      blocks: [{ blockType: 'note', fields: [{ name: 'body', type: 'text', localized: true }] }],
    },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: '_label', type: 'text', localized: true },
        { name: 'caption', type: 'text', localized: true },
      ],
    },
  ]

  it("keeps the target block's label when copying from another locale", () => {
    const { data } = mergeLocaleData(
      fields,
      { content: [{ _id: 'a', _type: 'note', _label: 'Source label', body: 'Bonjour' }] },
      { content: [{ _id: 'a', _type: 'note', _label: 'Intro', body: 'Hello' }] },
      true
    )
    expect(data.content).toEqual([{ _id: 'a', _type: 'note', _label: 'Intro', body: 'Bonjour' }])
  })

  it('merges an authored _label field on an array item as ordinary field data', () => {
    const { data } = mergeLocaleData(
      fields,
      { items: [{ _id: 'i', _label: 'Étiquette', caption: 'Légende' }] },
      { items: [{ _id: 'i', _label: 'Label', caption: 'Caption' }] },
      true
    )
    expect(data.items).toEqual([{ _id: 'i', _label: 'Étiquette', caption: 'Légende' }])
  })

  it('duplication strips block ids and keeps labels', () => {
    const tree = { content: [{ _id: 'a', _type: 'note', _label: 'Intro', body: 'Hello' }] }
    stripMetaIdsInPlace(tree)
    expect(tree.content).toEqual([{ _type: 'note', _label: 'Intro', body: 'Hello' }])
  })
})
