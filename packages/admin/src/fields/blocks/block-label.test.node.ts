/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { renameBlock } from './block-label'

describe('renameBlock', () => {
  it('sets a trimmed label on the live item, keeping its other values', () => {
    expect(renameBlock('content', { _id: 'a', _type: 'q', text: 'kept' }, ' Intro ')).toEqual({
      kind: 'renamed',
      item: { _id: 'a', _type: 'q', text: 'kept', _label: 'Intro' },
      patch: { kind: 'block.setLabel', path: 'content', blockId: 'a', label: 'Intro' },
    })
  })

  it('clears the label for a blank input', () => {
    expect(renameBlock('content', { _id: 'a', _type: 'q', _label: 'Intro' }, '  ')).toEqual({
      kind: 'renamed',
      item: { _id: 'a', _type: 'q' },
      patch: { kind: 'block.setLabel', path: 'content', blockId: 'a', label: null },
    })
  })

  it('does nothing when the label would not change', () => {
    const unchanged = { kind: 'unchanged' }
    expect(renameBlock('content', { _id: 'a', _type: 'q', _label: 'Intro' }, 'Intro')).toEqual(
      unchanged
    )
    expect(renameBlock('content', { _id: 'a', _type: 'q', _label: 'Intro' }, ' Intro ')).toEqual(
      unchanged
    )
    expect(renameBlock('content', { _id: 'a', _type: 'q' }, '')).toEqual(unchanged)
  })

  it('applies the 80-character rule after trimming', () => {
    expect(renameBlock('content', { _id: 'a', _type: 'q' }, `  ${'x'.repeat(80)}  `).kind).toBe(
      'renamed'
    )
    expect(renameBlock('content', { _id: 'a', _type: 'q' }, 'x'.repeat(81))).toEqual({
      kind: 'invalid',
      code: 'blockLabel.tooLong',
    })
  })
})
