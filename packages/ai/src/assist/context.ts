/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  type CollectionDefinition,
  documentToMarkdown,
  type RichTextToMarkdownFn,
} from '@byline/core'

import { extractTextNodes } from './text-nodes'

/** Server-only: the text the assistant sends to a model besides the instruction. */

export const CONTEXT_TRUNCATED_LINE = '[Document context truncated]'
export const FIELD_TRUNCATED_LINE = '[Field content truncated]'

const cap = (text: string, limit: number, marker: string): { text: string; truncated: boolean } =>
  text.length <= limit
    ? { text, truncated: false }
    : { text: `${text.slice(0, Math.max(0, limit)).trimEnd()}\n\n${marker}`, truncated: true }

/**
 * Renders the submitted values as the document's Markdown projection, the
 * same one the Markdown export uses. Rich text is included only when a
 * serialiser is configured. Output over `budgetChars` is cut and ends with
 * the line `[Document context truncated]`.
 */
export function buildAiAssistContext(input: {
  definition: CollectionDefinition
  values: Record<string, unknown>
  locale: string
  richTextToMarkdown?: RichTextToMarkdownFn
  budgetChars: number
}): { markdown: string; richTextIncluded: boolean; truncated: boolean } {
  const full = documentToMarkdown({ fields: input.values }, input.definition, {
    locale: input.locale,
    richTextToMarkdown: input.richTextToMarkdown,
  }).trim()
  const { text, truncated } = cap(full, input.budgetChars, CONTEXT_TRUNCATED_LINE)
  return { markdown: text, richTextIncluded: input.richTextToMarkdown != null, truncated }
}

/**
 * An id-free plain-text rendering of a rich-text value for rich-text Create:
 * node texts joined within a paragraph, paragraphs separated by a blank line,
 * capped at `capChars` with the line `[Field content truncated]` when cut.
 * Holds no node ids, item ids or editor JSON. Returns '' for a value that is
 * not editor state.
 */
export function renderRichTextForPrompt(value: unknown, capChars: number): string {
  let nodes: ReturnType<typeof extractTextNodes>
  try {
    nodes = extractTextNodes(value)
  } catch {
    return ''
  }
  const paragraphs = new Map<number, string>()
  for (const node of nodes) paragraphs.set(node.p, (paragraphs.get(node.p) ?? '') + node.text)
  const text = [...paragraphs.values()]
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .join('\n\n')
  return cap(text, capChars, FIELD_TRUNCATED_LINE).text
}
