/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { Field, RichTextEditorComponent } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { resolveRichTextEditorAt } from './resolve-rich-text-editor'

const siteEditor = (() => null) as unknown as RichTextEditorComponent
const fieldEditor = (() => null) as unknown as RichTextEditorComponent
const blockEditor = (() => null) as unknown as RichTextEditorComponent

const definitions: Field[] = [
  { name: 'title', label: 'Title', type: 'text' },
  { name: 'body', label: 'Body', type: 'richText' },
  { name: 'intro', label: 'Intro', type: 'richText' },
  {
    name: 'details',
    label: 'Details',
    type: 'group',
    fields: [{ name: 'note', label: 'Note', type: 'richText' }],
  },
  {
    name: 'content',
    label: 'Content',
    type: 'blocks',
    blocks: [
      {
        blockType: 'quote',
        labels: { singular: 'Quote', plural: 'Quotes' },
        fields: [{ name: 'text', label: 'Text', type: 'richText' }],
      },
      {
        blockType: 'callout',
        labels: { singular: 'Callout', plural: 'Callouts' },
        fields: [{ name: 'text', label: 'Text', type: 'richText' }],
      },
    ],
  },
] as Field[]

const values = {
  content: [
    { _id: 'a1', _type: 'callout', text: null },
    { _id: 'b2', _type: 'quote', text: null },
  ],
}

const resolve = (path: string, overrides: Record<string, unknown> = {}) =>
  resolveRichTextEditorAt({
    definitions,
    values,
    path,
    fieldAdmin: { intro: { editor: fieldEditor }, 'details.note': { editor: fieldEditor } },
    blockAdmin: [{ blockType: 'quote', fields: { text: { editor: blockEditor } } }] as any,
    siteEditor,
    ...overrides,
  })

describe('resolveRichTextEditor', () => {
  it('uses the site-wide editor when the field has no override', () => {
    const resolved = resolve('body')
    expect(resolved?.editor).toBe(siteEditor)
    expect(resolved?.field.name).toBe('body')
    expect(resolved?.fieldAdmin).toBeUndefined()
  })

  it('prefers the per-field override', () => {
    expect(resolve('intro')?.editor).toBe(fieldEditor)
    expect(resolve('intro')?.fieldAdmin?.editor).toBe(fieldEditor)
    expect(resolve('details.note')?.editor).toBe(fieldEditor)
  })

  it('takes a block field override from that block type, chosen by the live item', () => {
    expect(resolve('content[1].text')?.editor).toBe(blockEditor)
    expect(resolve('content[id=b2].text')?.editor).toBe(blockEditor)
    // The same field name in another block type has no override.
    expect(resolve('content[0].text')?.editor).toBe(siteEditor)
  })

  it('returns undefined for a non-rich-text path, a missing path or no editor', () => {
    expect(resolve('title')).toBeUndefined()
    expect(resolve('missing')).toBeUndefined()
    expect(resolve('content[5].text')).toBeUndefined()
    expect(resolve('body', { siteEditor: undefined })).toBeUndefined()
  })
})
