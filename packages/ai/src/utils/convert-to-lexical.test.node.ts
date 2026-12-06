/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { convertToLexical, type GeneratedDoc, type Inline } from './convert-to-lexical'

const marks = { bold: false, italic: false, underline: false, code: false }

const paragraphOf = (...inlines: Inline[]): GeneratedDoc => ({
  title: null,
  blocks: [{ kind: 'paragraph', align: 'start', inlines }],
})

// biome-ignore lint/suspicious/noExplicitAny: serialized nodes are structural
const firstParagraphChildren = (doc: GeneratedDoc): any[] =>
  // biome-ignore lint/suspicious/noExplicitAny: serialized nodes are structural
  (convertToLexical(doc).root.children[0] as any).children

describe('convertToLexical links', () => {
  it("writes a link in the editor's link node shape, with its target in attributes", () => {
    const [link] = firstParagraphChildren(
      paragraphOf({ kind: 'link', url: ' https://example.com/bread ', text: 'bread', marks })
    )
    expect(link).toMatchObject({
      type: 'link',
      version: 2,
      attributes: { linkType: 'custom', url: 'https://example.com/bread', newTab: false },
    })
    expect(link).not.toHaveProperty('url')
    expect(link.children).toHaveLength(1)
    expect(link.children[0]).toMatchObject({ type: 'text', text: 'bread' })
  })

  it('keeps web, mail, telephone and same-site path targets', () => {
    for (const url of [
      'https://example.com/bread?x=1#crust',
      'HTTP://example.com',
      'mailto:a@example.com',
      'tel:+15550100',
      '/about#team',
    ]) {
      const [node] = firstParagraphChildren(paragraphOf({ kind: 'link', url, text: 'x', marks }))
      expect(node.type, url).toBe('link')
      expect(node.attributes.url, url).toBe(url)
      // The editor's link node renders a target only if it starts with a
      // slash or parses as an absolute URL (`sanitizeUrl` in
      // `@byline/richtext-lexical`); anything else becomes an empty address.
      expect(url.startsWith('/') || URL.canParse(url), url).toBe(true)
    }
  })

  it('keeps the words of a link with an unusable target as plain text', () => {
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,x',
      '//example.com',
      '',
      'example.com',
      // A fragment alone and a scheme with no host do not survive the
      // editor's link node, so they are not written as links.
      '#top',
      'https://',
      'mailto:',
      'tel:',
    ]) {
      const children = firstParagraphChildren(
        paragraphOf({ kind: 'link', url, text: 'words', marks: { ...marks, bold: true } })
      )
      expect(children, url).toHaveLength(1)
      expect(children[0], url).toMatchObject({ type: 'text', text: 'words', format: 1 })
    }
  })
})
