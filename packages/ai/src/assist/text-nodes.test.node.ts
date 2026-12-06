/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { buildModifySystemPrompt } from '../prompts'
import {
  applyTextEdits,
  assertExactCoverage,
  chunkTextNodes,
  extractTextNodes,
  TextEditError,
  type TextNodeRef,
} from './text-nodes'

const text = (value: string, format = 0) => ({ type: 'text', version: 1, text: value, format })
const para = (...children: unknown[]) => ({ type: 'paragraph', version: 1, children })
const root = (...children: unknown[]) => ({ root: { type: 'root', version: 1, children } })

const imageWithCaption = {
  type: 'inline-image',
  version: 1,
  src: '/a.png',
  altText: 'alt words',
  showCaption: true,
  caption: { editorState: root(para(text('caption words'))) },
}
const admonition = {
  type: 'admonition',
  version: 1,
  admonitionType: 'note',
  title: 'Note title',
  children: [para(text('body copy'))],
}

const ref = (id: number, p: number, t: string): TextNodeRef => ({ id, p, text: t, path: [id] })

const catchCode = (fn: () => void): string | undefined => {
  try {
    fn()
  } catch (e) {
    return e instanceof TextEditError ? e.code : 'other'
  }
  return undefined
}

describe('text nodes', () => {
  it('walks nested caption editor state', () => {
    const nodes = extractTextNodes(root(para(text('before'), imageWithCaption, text('after'))))
    expect(nodes.map((n) => n.text)).toEqual(['before', 'caption words', 'after'])
    expect(nodes.map((n) => n.id)).toEqual([0, 1, 2])
    expect(nodes[1].p).not.toBe(nodes[0].p)
    expect(nodes[2].p).toBe(nodes[0].p)
  })

  it('leaves admonition title and image alt text untouched', () => {
    const state = root(admonition, para(imageWithCaption))
    const before = structuredClone(state)
    const nodes = extractTextNodes(state)
    const edited = applyTextEdits(
      state,
      nodes,
      nodes.map((n) => ({ id: n.id, text: `${n.text}!` }))
    ) as any
    expect(edited.root.children[0].title).toBe('Note title')
    expect(edited.root.children[1].children[0].altText).toBe('alt words')
    // Reverting every text value must restore the original exactly.
    const reverted = applyTextEdits(
      edited,
      nodes,
      nodes.map((n) => ({ id: n.id, text: n.text }))
    )
    expect(reverted).toEqual(before)
  })

  it('numbers paragraphs so split formatting shares one', () => {
    const link = { type: 'link', version: 1, url: '/x', children: [text('linked', 1)] }
    const state = root(
      para(text('Hello '), text('bold', 1), link, text(' tail')),
      para(text('second'))
    )
    const nodes = extractTextNodes(state)
    expect(nodes.map((n) => n.p)).toEqual([0, 0, 0, 0, 1])
    const list = root({
      type: 'list',
      children: [
        { type: 'listitem', children: [text('a')] },
        { type: 'listitem', children: [text('b')] },
      ],
    })
    expect(extractTextNodes(list).map((n) => n.p)).toEqual([0, 1])
  })

  it('never splits a paragraph across chunks', () => {
    const nodes = [ref(0, 0, 'aa'), ref(1, 0, 'aa'), ref(2, 1, 'aa'), ref(3, 1, 'aa')]
    const chunks = chunkTextNodes(nodes, { maxNodes: 3, maxChars: 100, hardMaxChars: 100 })
    expect(chunks.map((c) => c.nodes.map((n) => n.id))).toEqual([
      [0, 1],
      [2, 3],
    ])
  })

  it('gives an oversized paragraph its own chunk', () => {
    const nodes = [ref(0, 0, 'a'), ref(1, 1, 'bbbbbb'), ref(2, 2, 'c')]
    const chunks = chunkTextNodes(nodes, { maxNodes: 10, maxChars: 4, hardMaxChars: 100 })
    expect(chunks.map((c) => c.nodes.map((n) => n.id))).toEqual([[0], [1], [2]])
  })

  it('throws too-large above the hard cap', () => {
    const nodes = [ref(0, 0, 'bbbbbb')]
    expect(
      catchCode(() => chunkTextNodes(nodes, { maxNodes: 10, maxChars: 4, hardMaxChars: 5 }))
    ).toBe('too-large')
  })

  it('rejects a duplicate id that masks a missing one', () => {
    const chunk = { nodes: [ref(0, 0, 'a'), ref(1, 0, 'b')] }
    expect(
      catchCode(() =>
        assertExactCoverage(chunk, [
          { id: 0, text: 'x' },
          { id: 0, text: 'y' },
        ])
      )
    ).toBe('duplicate')
  })

  it('rejects unknown and missing ids', () => {
    const chunk = { nodes: [ref(0, 0, 'a'), ref(1, 0, 'b')] }
    expect(
      catchCode(() =>
        assertExactCoverage(chunk, [
          { id: 0, text: 'x' },
          { id: 5, text: 'y' },
        ])
      )
    ).toBe('unknown')
    expect(catchCode(() => assertExactCoverage(chunk, [{ id: 0, text: 'x' }]))).toBe('missing')
  })

  it('accepts a later chunk with non-zero ids', () => {
    const chunk = { nodes: [ref(7, 3, 'a'), ref(8, 3, 'b')] }
    expect(
      catchCode(() =>
        assertExactCoverage(chunk, [
          { id: 8, text: 'x' },
          { id: 7, text: 'y' },
        ])
      )
    ).toBeUndefined()
  })

  it('does not mutate the input state', () => {
    const state = root(para(text('one'), text('two')))
    const before = structuredClone(state)
    const nodes = extractTextNodes(state)
    const out = applyTextEdits(state, nodes, [{ id: 1, text: 'TWO' }]) as any
    expect(state).toEqual(before)
    expect(out.root.children[0].children[1].text).toBe('TWO')
  })

  it('throws on an unresolvable path', () => {
    const state = root(para(text('one')))
    const bad: TextNodeRef = { id: 0, p: 0, text: 'one', path: ['root', 'nope', 0, 'text'] }
    expect(catchCode(() => applyTextEdits(state, [bad], [{ id: 0, text: 'x' }]))).toBe('write')
  })
})

describe('buildModifySystemPrompt', () => {
  it('describes paragraph grouping and one edit per id', () => {
    const prompt = buildModifySystemPrompt()
    expect(prompt).not.toContain('independently')
    expect(prompt).toContain('paragraph number')
    expect(prompt).toContain('exactly one edit per input id')
  })
})
