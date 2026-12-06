import type { RichTextToMarkdownFn } from '@byline/core'
import { describe, expect, it } from 'vitest'

import { buildAiAssistContext, renderRichTextForPrompt } from './context'
import { runAiAssist } from './execute'
import {
  collect,
  definition,
  fakeProvider,
  lexical,
  makeDeps,
  ofType,
  request,
  values,
} from './test-fixtures'

const toMarkdown: RichTextToMarkdownFn = ({ value }) =>
  JSON.stringify(value).includes('Body first') ? 'Body first sentence.' : 'Other rich text'

const limits = (contextChars: number, targetChars: number) => ({
  concurrency: 3,
  contextChars,
  targetChars,
  chunk: { maxNodes: 150, maxChars: 6000, hardMaxChars: 24000 },
})

describe('buildAiAssistContext', () => {
  it('reports missing rich-text serialiser', () => {
    const without = buildAiAssistContext({
      definition,
      values: values(),
      locale: 'en',
      budgetChars: 60000,
    })
    expect(without.richTextIncluded).toBe(false)
    expect(without.truncated).toBe(false)
    expect(without.markdown).toContain('# Original title text')
    expect(without.markdown).not.toContain('Body first')

    const withSerialiser = buildAiAssistContext({
      definition,
      values: values(),
      locale: 'en',
      richTextToMarkdown: toMarkdown,
      budgetChars: 60000,
    })
    expect(withSerialiser.richTextIncluded).toBe(true)
    expect(withSerialiser.markdown).toContain('Body first sentence.')
  })

  it('truncates the Markdown context with its marker and still sends a plain target value whole', async () => {
    const longTitle = `Opening words ${'lorem ipsum '.repeat(40)}closing words`
    const built = buildAiAssistContext({
      definition,
      values: { ...values(), title: longTitle },
      locale: 'en',
      budgetChars: 80,
    })
    expect(built.truncated).toBe(true)
    expect(built.markdown.endsWith('[Document context truncated]')).toBe(true)
    expect(built.markdown).not.toContain('closing words')

    const { provider, calls } = fakeProvider()
    const events = await collect(
      runAiAssist(
        request({ targets: ['title'], values: { ...values(), title: longTitle } }),
        makeDeps(provider, { limits: limits(80, 12000) })
      )
    )
    expect(events[0]).toEqual({ type: 'context', richTextIncluded: false, truncated: true })
    const plain = calls.find((c) => c.op === 'writePlainFields')
    expect(plain?.input.context.endsWith('[Document context truncated]')).toBe(true)
    expect(plain?.input.fields[0].current).toBe(longTitle)
  })

  it('the rich-text create target cap is applied independently of the context budget', async () => {
    const bodyText = `Target start ${'body words '.repeat(30)}target end`
    const input = {
      ...values(),
      body: lexical([bodyText]),
      title: `Title start ${'title words '.repeat(30)}title end`,
    }

    // A small context budget does not shorten the target rendering.
    const first = fakeProvider()
    await collect(
      runAiAssist(
        request({ mode: 'create', targets: ['body'], values: input }),
        makeDeps(first.provider, { limits: limits(60, 12000) })
      )
    )
    const small = first.calls.find((c) => c.op === 'createRichText')
    expect(small?.input.context).toContain('[Document context truncated]')
    expect(small?.input.current).toBe(bodyText)

    // A small target cap does not shorten the context.
    const second = fakeProvider()
    const events = await collect(
      runAiAssist(
        request({ mode: 'create', targets: ['body'], values: input }),
        makeDeps(second.provider, { limits: limits(60000, 40) })
      )
    )
    expect(ofType(events, 'context')[0]?.truncated).toBe(false)
    const capped = second.calls.find((c) => c.op === 'createRichText')
    expect(capped?.input.context).toContain('title end')
    expect(capped?.input.context).not.toContain('[Document context truncated]')
    expect(capped?.input.current).toContain('[Field content truncated]')
    expect(capped?.input.current).not.toContain('target end')
  })
})

describe('renderRichTextForPrompt', () => {
  it('joins nodes within a paragraph and separates paragraphs with a blank line', () => {
    expect(renderRichTextForPrompt(lexical(['One ', 'two.'], ['Three.']), 1000)).toBe(
      'One two.\n\nThree.'
    )
  })
})
