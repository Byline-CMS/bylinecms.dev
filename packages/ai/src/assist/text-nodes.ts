/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Pure, browser-safe text-node engine for serialised Lexical editor state.
 * Works on plain JSON: no Lexical, provider or server imports.
 */

export interface TextNodeRef {
  id: number
  /** Paragraph number: nodes sharing it are one passage. */
  p: number
  text: string
  path: (string | number)[]
}

export interface TextNodeChunk {
  nodes: TextNodeRef[]
}

export type TextEditErrorCode = 'duplicate' | 'missing' | 'unknown' | 'write' | 'too-large'

export class TextEditError extends Error {
  code: TextEditErrorCode
  constructor(code: TextEditErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'TextEditError'
    this.code = code
  }
}

type Path = (string | number)[]

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Element types that sit inside a run of prose rather than start a new
 * paragraph. Text inside one shares the paragraph of the surrounding text.
 */
const INLINE_ELEMENT_TYPES = new Set(['link', 'autolink', 'mark'])

/**
 * Paragraph rule: a text node belongs to its nearest ancestor element (an
 * object with a `children` array) whose type is not an inline element type.
 * A link is inline, so its text shares the surrounding paragraph; each list
 * item, table cell and heading is its own paragraph. A nested editor state
 * (for example an inline-image caption) has its own root and block elements,
 * which are distinct blocks, so its nodes never share a number with body
 * text. Numbers are assigned in order of first use during the walk.
 */
export function extractTextNodes(state: unknown): TextNodeRef[] {
  const nodes: TextNodeRef[] = []
  const blockNumbers = new Map<string, number>()

  const numberFor = (blockKey: string): number => {
    let n = blockNumbers.get(blockKey)
    if (n === undefined) {
      n = blockNumbers.size
      blockNumbers.set(blockKey, n)
    }
    return n
  }

  const walk = (value: unknown, path: Path, blockKey: string) => {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        walk(value[index], [...path, index], blockKey)
      }
      return
    }
    if (!isPlainObject(value)) return

    let currentBlock = blockKey
    if (
      Array.isArray(value.children) &&
      !(typeof value.type === 'string' && INLINE_ELEMENT_TYPES.has(value.type))
    ) {
      currentBlock = JSON.stringify(path)
    }

    if (value.type === 'text' && typeof value.text === 'string') {
      nodes.push({
        id: nodes.length,
        p: numberFor(currentBlock),
        text: value.text,
        path: [...path, 'text'],
      })
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === 'text') continue
      walk(child, [...path, key], currentBlock)
    }
  }

  walk(state, [], JSON.stringify([]))
  return nodes
}

/**
 * Groups nodes by paragraph and packs whole paragraphs into chunks. A
 * paragraph is never split. A paragraph over `maxNodes` or `maxChars` is its
 * own chunk; one over `hardMaxChars` throws `too-large`.
 */
export function chunkTextNodes(
  nodes: TextNodeRef[],
  budget: { maxNodes: number; maxChars: number; hardMaxChars: number }
): TextNodeChunk[] {
  const paragraphs = new Map<number, TextNodeRef[]>()
  for (const node of nodes) {
    const group = paragraphs.get(node.p)
    if (group) group.push(node)
    else paragraphs.set(node.p, [node])
  }

  const chunks: TextNodeChunk[] = []
  let current: TextNodeRef[] = []
  let currentChars = 0

  const flush = () => {
    if (current.length > 0) chunks.push({ nodes: current })
    current = []
    currentChars = 0
  }

  for (const group of paragraphs.values()) {
    const chars = group.reduce((sum, node) => sum + node.text.length, 0)
    if (chars > budget.hardMaxChars) {
      throw new TextEditError('too-large', `Paragraph of ${chars} characters exceeds the hard cap`)
    }
    if (group.length > budget.maxNodes || chars > budget.maxChars) {
      flush()
      chunks.push({ nodes: group })
      continue
    }
    if (current.length + group.length > budget.maxNodes || currentChars + chars > budget.maxChars) {
      flush()
    }
    current.push(...group)
    currentChars += chars
  }
  flush()
  return chunks
}

/** The edited id set must equal the chunk's id set exactly. */
export function assertExactCoverage(
  chunk: TextNodeChunk,
  edits: Array<{ id: number; text: string }>
): void {
  const expected = new Set(chunk.nodes.map((node) => node.id))
  const seen = new Set<number>()
  for (const edit of edits) {
    if (seen.has(edit.id)) {
      throw new TextEditError('duplicate', `Duplicate edit for id ${edit.id}`)
    }
    seen.add(edit.id)
  }
  for (const id of seen) {
    if (!expected.has(id)) throw new TextEditError('unknown', `Unknown id ${id}`)
  }
  for (const id of expected) {
    if (!seen.has(id)) throw new TextEditError('missing', `Missing edit for id ${id}`)
  }
}

/** Applies edits to a deep copy; the input state is never mutated. */
export function applyTextEdits(
  state: unknown,
  nodes: TextNodeRef[],
  edits: Array<{ id: number; text: string }>
): unknown {
  const byId = new Map<number, TextNodeRef>(nodes.map((node) => [node.id, node]))
  const copy: unknown = structuredClone(state)

  for (const edit of edits) {
    const ref = byId.get(edit.id)
    if (!ref) throw new TextEditError('unknown', `Unknown id ${edit.id}`)

    let cursor: unknown = copy
    for (const key of ref.path.slice(0, -1)) {
      cursor = (cursor as Record<string | number, unknown> | null | undefined)?.[key]
    }
    const last = ref.path[ref.path.length - 1]
    if (
      !isPlainObject(cursor) ||
      last !== 'text' ||
      cursor.type !== 'text' ||
      typeof cursor.text !== 'string'
    ) {
      throw new TextEditError('write', `Path for id ${edit.id} does not resolve to a text node`)
    }
    cursor.text = edit.text
  }
  return copy
}
