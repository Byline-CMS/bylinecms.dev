/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { reconstructStoredFields } from './storage-reconstruct.js'
import type { CollectionDefinition } from '../@types/collection-types.js'

const definition: CollectionDefinition = {
  path: 'reconstruct-test',
  labels: { singular: 'Item', plural: 'Items' },
  fields: [{ name: 'title', type: 'text' }],
}

describe('reconstructStoredFields', () => {
  it('reconstructs a version with no stored rows', () => {
    const result = reconstructStoredFields({
      rows: [],
      definition,
      locale: 'en',
      defaultContentLocale: 'en',
    })
    expect(result.warnings).toEqual([])
    expect(result.unavailableBlocks).toEqual([])
    expect(result.fields).toEqual({})
  })
})
