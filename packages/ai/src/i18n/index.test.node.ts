/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { AI_TRANSLATION_NAMESPACE, aiBundledLocales, aiTranslations } from './index'

const all = aiTranslations({ locales: aiBundledLocales })
const keysOf = (locale: string) => Object.keys(all[locale]?.[AI_TRANSLATION_NAMESPACE] ?? {})

describe('aiTranslations', () => {
  it('bundles the eight admin locales', () => {
    expect([...aiBundledLocales].sort()).toEqual(
      ['de', 'en', 'es', 'fr', 'it', 'ko', 'th', 'zh-CN'].sort()
    )
  })

  it('defaults to English', () => {
    const bundle = aiTranslations()
    expect(Object.keys(bundle)).toEqual(['en'])
    expect(bundle.en?.[AI_TRANSLATION_NAMESPACE]?.['assistant.title']).toBe('AI assistant')
  })

  it('every locale has the same keys as en', () => {
    const english = keysOf('en')
    expect(english.length).toBeGreaterThan(0)
    for (const locale of aiBundledLocales) {
      expect(new Set(keysOf(locale)), locale).toEqual(new Set(english))
    }
  })

  it('every string is non-empty and keeps the placeholders of the English string', () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort()
    const english = all.en?.[AI_TRANSLATION_NAMESPACE] ?? {}
    for (const locale of aiBundledLocales) {
      const strings = all[locale]?.[AI_TRANSLATION_NAMESPACE] ?? {}
      for (const [key, text] of Object.entries(strings)) {
        expect(text.trim().length, `${locale} ${key}`).toBeGreaterThan(0)
        expect(new Set(placeholders(text)), `${locale} ${key}`).toEqual(
          new Set(placeholders(english[key] ?? ''))
        )
      }
    }
  })

  it('throws for a locale it does not bundle', () => {
    expect(() => aiTranslations({ locales: ['xx'] })).toThrow(/no bundled translation/)
  })
})
