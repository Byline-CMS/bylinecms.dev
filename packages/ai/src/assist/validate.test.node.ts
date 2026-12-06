import { describe, expect, it } from 'vitest'

import { runAiAssist } from './execute'
import {
  collect,
  definition,
  fakeProvider,
  ITEM_ID,
  makeDeps,
  request,
  values,
} from './test-fixtures'
import {
  checkPlainBatch,
  checkPlainValue,
  readInstanceValue,
  resolveRequestTargets,
} from './validate'

describe('resolveRequestTargets', () => {
  it('refuses the whole request for one invalid target', async () => {
    const ok = resolveRequestTargets(definition, values(), ['summary', 'title'])
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.targets.map((t) => t.path)).toEqual(['summary', 'title'])

    const bad = resolveRequestTargets(definition, values(), ['title', 'content'])
    expect(bad.ok).toBe(false)

    const { provider, calls } = fakeProvider()
    const deps = makeDeps(provider)
    const events = await collect(runAiAssist(request({ targets: ['title', 'nope', 'body'] }), deps))
    expect(events).toHaveLength(1)
    expect(events[0]?.type).toBe('error')
    expect(calls).toHaveLength(0)
  })

  it('resolves item-scoped targets and their values', () => {
    const path = `content[id=${ITEM_ID}].heading`
    const result = resolveRequestTargets(definition, values(), [path])
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.targets[0]?.value).toBe('Block heading text')
    expect(readInstanceValue(values(), `content[id=${ITEM_ID}].copy`)).toEqual(
      values().content[0]?.copy
    )
    expect(readInstanceValue(values(), 'content[id=missing].copy')).toBeUndefined()
  })
})

describe('checkPlainValue', () => {
  it('accepts a string within the limit and rejects empty, non-string and over-long values', () => {
    expect(checkPlainValue('Fine', 10)).toEqual({ ok: true, text: 'Fine' })
    expect(checkPlainValue('', 10)).toMatchObject({ ok: false, code: 'invalid-value' })
    expect(checkPlainValue('   ', undefined)).toMatchObject({ ok: false, code: 'invalid-value' })
    expect(checkPlainValue(42, 10)).toMatchObject({ ok: false, code: 'invalid-value' })
    expect(checkPlainValue('Much too long', 5)).toMatchObject({
      ok: false,
      code: 'too-long',
      length: 13,
    })
  })
})

describe('checkPlainBatch', () => {
  it('rejects a duplicate or unknown alias and maps the rest', () => {
    expect(
      checkPlainBatch(
        ['f1', 'f2'],
        [
          { alias: 'f1', text: 'a' },
          { alias: 'f1', text: 'b' },
        ]
      ).ok
    ).toBe(false)
    expect(checkPlainBatch(['f1'], [{ alias: 'f9', text: 'a' }]).ok).toBe(false)
    const ok = checkPlainBatch(['f1', 'f2'], [{ alias: 'f2', text: 7 }])
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.byAlias.get('f2')).toBe(7)
      expect(ok.byAlias.has('f1')).toBe(false)
    }
  })
})
