import type { CollectionDefinition } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { listAiAssistTargets } from './targets'

const lexical = (...texts: string[]) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: texts.map((text) => ({ type: 'text', text })),
      },
    ],
  },
})

const definition = {
  path: 'pages',
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    {
      name: 'summary',
      label: 'Summary',
      type: 'textArea',
      validation: { maxLength: 300 },
    },
    { name: 'body', label: 'Body', type: 'richText', localized: true },
    {
      name: 'kind',
      type: 'select',
      options: [{ label: 'A', value: 'a' }],
    },
    { name: 'code', type: 'text', readOnly: true },
    {
      name: 'subtitle',
      type: 'text',
      condition: (data: Record<string, any>) => data.kind === 'long',
    },
    {
      name: 'content',
      label: 'Content',
      type: 'blocks',
      blocks: [
        {
          blockType: 'richTextBlock',
          label: 'Rich text',
          fields: [
            { name: 'heading', type: 'text' },
            { name: 'copy', type: 'richText' },
          ],
        },
      ],
    },
  ],
} as unknown as CollectionDefinition

const values = {
  title: 'Hello',
  summary: '',
  body: lexical('Some body'),
  kind: 'a',
  code: 'x',
  subtitle: 'More',
  content: [
    { _id: 'b1', _type: 'richTextBlock', heading: 'First', copy: lexical('One') },
    { _id: 'b2', _type: 'richTextBlock', heading: '', copy: lexical() },
  ],
}

describe('listAiAssistTargets', () => {
  it('lists only text, textArea and richText', () => {
    const targets = listAiAssistTargets(definition, values)
    expect(new Set(targets.map((t) => t.fieldType))).toEqual(
      new Set(['text', 'textArea', 'richText'])
    )
    expect(targets.find((t) => t.path === 'kind')).toBeUndefined()
    const summary = targets.find((t) => t.path === 'summary')
    expect(summary?.maxLength).toBe(300)
    expect(targets.find((t) => t.path === 'body')?.localized).toBe(true)
    expect(targets.map((t) => t.path).slice(0, 3)).toEqual(['title', 'summary', 'body'])
  })

  it('addresses block items by id selector', () => {
    const targets = listAiAssistTargets(definition, values)
    const paths = targets.map((t) => t.path)
    expect(paths).toContain('content[id=b1].copy')
    expect(paths).toContain('content[id=b2].heading')
    const copy = targets.find((t) => t.path === 'content[id=b1].copy')
    expect(copy?.trail).toEqual([{ path: 'content[id=b1]', label: 'Rich text: First' }])
  })

  it('excludes read-only and conditionally hidden fields', () => {
    const paths = listAiAssistTargets(definition, values).map((t) => t.path)
    expect(paths).toContain('title')
    expect(paths).not.toContain('code')
    expect(paths).not.toContain('subtitle')
    const shown = listAiAssistTargets(definition, { ...values, kind: 'long' }).map((t) => t.path)
    expect(shown).toContain('subtitle')
  })

  it('treats a throwing condition as visible and skips read-only ancestors', () => {
    const def = {
      path: 'x',
      fields: [
        {
          name: 'a',
          type: 'text',
          condition: () => {
            throw new Error('boom')
          },
        },
        {
          name: 'locked',
          type: 'group',
          readOnly: true,
          fields: [{ name: 'inner', type: 'text' }],
        },
        { name: 'open', type: 'group', fields: [{ name: 'inner', type: 'text' }] },
      ],
    } as unknown as CollectionDefinition
    const paths = listAiAssistTargets(def, {}).map((t) => t.path)
    expect(paths).toEqual(['a', 'open.inner'])
  })

  it('marks empty rich text as empty', () => {
    const targets = listAiAssistTargets(definition, values)
    const byPath = (p: string) => targets.find((t) => t.path === p)
    expect(byPath('summary')?.empty).toBe(true)
    expect(byPath('title')?.empty).toBe(false)
    expect(byPath('body')?.empty).toBe(false)
    expect(byPath('content[id=b2].copy')?.empty).toBe(true)
    expect(byPath('content[id=b2].heading')?.empty).toBe(true)
    expect(byPath('content[id=b1].copy')?.empty).toBe(false)
  })

  it('returns no targets for a definition with no eligible fields', () => {
    const def = {
      path: 'x',
      fields: [
        { name: 'n', type: 'integer' },
        { name: 'k', type: 'select', options: [] },
      ],
    } as unknown as CollectionDefinition
    expect(listAiAssistTargets(def, { n: 1 })).toEqual([])
  })
})

describe('listAiAssistTargets — editorial block labels', () => {
  const labelled = (label: unknown) => ({
    ...values,
    content: [{ _id: 'b1', _type: 'richTextBlock', _label: label, heading: 'First' }],
  })
  const step = (label: unknown) =>
    listAiAssistTargets(definition, labelled(label)).find(
      (target) => target.path === 'content[id=b1].heading'
    )?.trail[0]

  it("uses the editor's label, with the block type as detail", () => {
    expect(step('Zzyzx-label-probe')).toEqual({
      path: 'content[id=b1]',
      label: 'Zzyzx-label-probe',
      detail: 'Rich text',
    })
  })

  it('keeps an 80-character label and the block type in full', () => {
    expect(step('x'.repeat(80))).toEqual({
      path: 'content[id=b1]',
      label: 'x'.repeat(80),
      detail: 'Rich text',
    })
  })

  it.each([undefined, '   ', 7])('falls back to the block type and first text for %j', (label) => {
    expect(step(label)).toEqual({ path: 'content[id=b1]', label: 'Rich text: First' })
  })
})
