/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { Block, BlocksField } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { defaultScalarForField, placeholderForField } from './field-helpers'

// The blocks and array widgets fill a newly added item's fields through
// `defaultScalarForField`. A blocks field nested in that item must arrive as
// complete block items, never as the raw block definitions it was declared with.
describe('defaultScalarForField — blocks field defaults', () => {
  const stories: Block = {
    blockType: 'stories',
    fields: [{ name: 'heading', label: 'Heading', type: 'text', optional: true }],
  }
  const sidebar: BlocksField = {
    name: 'sidebar',
    label: 'Sidebar',
    type: 'blocks',
    optional: true,
    blocks: [stories],
  }

  it('returns normalised blocks for a defaulted blocks field', async () => {
    const value = await defaultScalarForField({ ...sidebar, defaultValue: [stories] }, () => ({}))
    expect(value).toEqual([{ _id: expect.any(String), _type: 'stories' }])
  })

  it('returns the placeholder for a blocks field with no default', async () => {
    expect(await defaultScalarForField(sidebar, () => ({}))).toEqual(placeholderForField(sidebar))
  })
})
