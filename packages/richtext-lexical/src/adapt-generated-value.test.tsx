import type { AdaptGeneratedValueTarget, Field } from '@byline/core'
import { describe, expect, it } from 'vitest'

import {
  ADAPT_REFUSED_INVALID,
  ADAPT_REFUSED_UNSUPPORTED,
  createGeneratedValueAdapter,
} from './adapt-generated-value'
import { builtInExtensions } from './field/config/built-in-extension-names'
import { defaultClientEditorConfig } from './field/config/default-extensions'
import { lexicalEditor } from './lexical-editor'
import { RichTextField } from './richtext-field'

const text = (value: string) => ({
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  text: value,
  type: 'text',
  version: 1,
})
const block = (type: string, value: string, extra: Record<string, unknown> = {}) => ({
  children: [text(value)],
  direction: null,
  format: '',
  indent: 0,
  type,
  version: 1,
  ...extra,
})
// biome-ignore lint/suspicious/noExplicitAny: serialized fixtures are structural
const doc = (...children: unknown[]): any => ({
  root: { children, direction: null, format: '', indent: 0, type: 'root', version: 1 },
})
const generated = () =>
  doc(block('heading', 'A generated heading', { tag: 'h2' }), block('paragraph', 'And a body.'))

const imageDoc = () =>
  doc({
    ...block('paragraph', ''),
    children: [
      {
        type: 'inline-image',
        version: 1,
        targetDocumentId: 'doc-1',
        targetCollectionPath: 'media',
        src: '/cat.png',
        position: 'full',
        altText: 'a cat',
        width: 10,
        height: 10,
        showCaption: false,
        caption: { editorState: doc() },
      },
    ],
  })

const target = (name: string): AdaptGeneratedValueTarget => ({
  collectionPath: 'pages',
  fieldPath: name,
  field: { name, label: name, type: 'richText' } as Field,
})

const without = (...names: string[]) => {
  const extensions = defaultClientEditorConfig.extensions?.clone()
  for (const name of names) extensions?.remove(name)
  return { ...defaultClientEditorConfig, extensions }
}

describe('adaptGeneratedValue', () => {
  it('adapts a heading for a field whose effective config has no headings', async () => {
    const adapt = createGeneratedValueAdapter(without(builtInExtensions.Heading))
    const input = generated()
    const result = await adapt(input, target('summary'))

    expect(result.status).toBe('ok')
    const serialized = JSON.stringify(result.status === 'ok' ? result.value : null)
    expect(serialized).not.toContain('"type":"heading"')
    expect(serialized).toContain('A generated heading')
    expect(serialized).toContain('And a body.')
    // The input is not mutated.
    expect(JSON.stringify(input)).toContain('"type":"heading"')
  })

  it('passes a value through unchanged for an editor that accepts all of it', async () => {
    const adapt = createGeneratedValueAdapter(undefined)
    const input = generated()
    const result = await adapt(input, target('body'))
    expect(result).toEqual({ status: 'ok', value: input })
    expect(result.status === 'ok' && result.value).toBe(input)
  })

  it('gives two fields with different editor overrides different results', async () => {
    // Two registrations, as a site-wide editor and a per-field override are.
    const full = lexicalEditor()
    const plain = lexicalEditor((c) => {
      c.extensions.remove(builtInExtensions.Heading)
      return c
    })
    const input = generated()
    const fullResult = await full.adaptGeneratedValue?.(input, target('body'))
    const plainResult = await plain.adaptGeneratedValue?.(input, target('summary'))

    expect(JSON.stringify(fullResult)).toContain('"type":"heading"')
    expect(plainResult?.status).toBe('ok')
    expect(JSON.stringify(plainResult)).not.toContain('"type":"heading"')
    expect(JSON.stringify(plainResult)).toContain('A generated heading')
  })

  it('refuses what normalisation refuses', async () => {
    const adapt = createGeneratedValueAdapter(without(builtInExtensions.InlineImage))
    expect(await adapt(imageDoc(), target('summary'))).toEqual({
      status: 'refused',
      reason: ADAPT_REFUSED_UNSUPPORTED,
    })
  })

  it('refuses a value that is not an editor state', async () => {
    const adapt = createGeneratedValueAdapter(undefined)
    expect(await adapt('plain text', target('body'))).toEqual({
      status: 'refused',
      reason: ADAPT_REFUSED_INVALID,
    })
    expect(await adapt(null, target('body'))).toEqual({
      status: 'refused',
      reason: ADAPT_REFUSED_INVALID,
    })
    const malformed = [
      { root: { type: 'root', children: [null] } },
      { root: { type: 'root', children: 'text' } },
      { root: { type: 'root' } },
      { root: { type: 'paragraph', children: [] } },
      { root: { type: 'root', children: [{ children: [] }] } },
      { root: { type: 'root', children: [{ type: 'paragraph', children: [null] }] } },
      { root: { type: 'root', children: [{ type: 'paragraph', children: {} }] } },
    ]
    for (const value of malformed) {
      expect(await adapt(value, target('body')), JSON.stringify(value)).toEqual({
        status: 'refused',
        reason: ADAPT_REFUSED_INVALID,
      })
    }
  })

  it('the directly registered component and lexicalEditor() both carry the capability', async () => {
    // `richText: { editor: RichTextField }` is the registration a new
    // installation starts with; it adapts with the package defaults.
    expect(lexicalEditor().adaptGeneratedValue).toBeTypeOf('function')
    const adapt = RichTextField.adaptGeneratedValue
    expect(adapt).toBeTypeOf('function')
    expect(await adapt(generated(), target('body'))).toEqual({
      status: 'ok',
      value: generated(),
    })
  })
})
