import { describe, expect, it } from 'vitest'

import {
  alternateDocsSearchLocale,
  buildDocsRouteSearch,
  docsCanonicalHref,
  docsHitEdition,
  docsSearchContentLocale,
  docsSearchLocaleOptions,
  parseDocsRouteSearch,
} from './search-params.js'

describe('docs search params', () => {
  it('keeps a configured content locale and drops an unknown one', () => {
    expect(parseDocsRouteSearch({ q: 'drizzle', contentLocale: 'en' })).toEqual({
      q: 'drizzle',
      contentLocale: 'en',
    })
    expect(parseDocsRouteSearch({ q: 'drizzle', contentLocale: 'xx', utm: '1' })).toEqual({
      q: 'drizzle',
    })
    expect(parseDocsRouteSearch({ q: 3 })).toEqual({ q: undefined })
  })

  it('searches the route locale unless a content locale is chosen', () => {
    expect(docsSearchContentLocale('zh-CN')).toBe('zh-CN')
    expect(docsSearchContentLocale('zh-CN', 'en')).toBe('en')
    expect(docsSearchContentLocale('zh-CN', 'xx')).toBe('zh-CN')
    expect(docsSearchContentLocale(undefined)).toBe('en')
  })

  it('offers the route locale, the source language and the active choice', () => {
    expect(docsSearchLocaleOptions('en', 'en')).toEqual(['en'])
    expect(docsSearchLocaleOptions('zh-CN', 'zh-CN')).toEqual(['zh-CN', 'en'])
    expect(docsSearchLocaleOptions('zh-CN', 'fr')).toEqual(['zh-CN', 'en', 'fr'])
  })

  it('retries an empty result in the source language only', () => {
    expect(alternateDocsSearchLocale('zh-CN')).toBe('en')
    expect(alternateDocsSearchLocale('en')).toBeUndefined()
  })

  it('omits the content locale from the URL when the route implies it', () => {
    expect(buildDocsRouteSearch(' drizzle ', 'zh-CN', 'zh-CN')).toEqual({ q: 'drizzle' })
    expect(buildDocsRouteSearch('drizzle', 'en', 'zh-CN')).toEqual({
      q: 'drizzle',
      contentLocale: 'en',
    })
    expect(buildDocsRouteSearch('  ', 'en', 'zh-CN')).toEqual({})
  })

  it('links a hit to the edition that was searched', () => {
    expect(docsHitEdition('fr', 'fr')).toEqual({ lng: 'fr', labelled: false })
    expect(docsHitEdition('en', 'fr')).toEqual({
      lng: 'en',
      labelled: true,
      search: { contentLocale: 'en' },
    })
    expect(docsHitEdition('en', 'en')).toEqual({
      lng: 'en',
      labelled: false,
      search: { contentLocale: 'en' },
    })
    expect(docsHitEdition('th-TH', 'fr')).toEqual({ lng: 'th-TH', labelled: true })
    expect(docsHitEdition('th-TH', 'en')).toEqual({ lng: 'th-TH', labelled: true })
  })

  it('keeps the explicit-edition marker across a canonical redirect', () => {
    expect(docsCanonicalHref('en', ['guides', 'cli'], { contentLocale: 'en' })).toBe(
      '/docs/guides/cli?contentLocale=en'
    )
    expect(docsCanonicalHref('en', ['guides', 'cli'], {})).toBe('/docs/guides/cli')
    expect(docsCanonicalHref('zh-CN', ['guides', 'cli'], { utm: 'x' })).toBe(
      '/zh-CN/docs/guides/cli'
    )
    expect(docsCanonicalHref('en', ['cli'], { contentLocale: 'fr' })).toBe('/docs/cli')
    expect(docsCanonicalHref('en', ['cli'], { contentLocale: 'en', utm: 'x' })).toBe(
      '/docs/cli?contentLocale=en'
    )
  })
})
