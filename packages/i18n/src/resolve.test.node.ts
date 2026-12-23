/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { resolveAdminLocale } from './resolve.js'

const locales = ['en', 'fr', 'es']
const defaultLocale = 'en'

describe('resolveAdminLocale — tier 1 (preferred)', () => {
  it('wins over every other signal when set and valid', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      preferred: 'fr',
      cookie: 'es',
      acceptLanguage: 'es;q=0.9, en;q=0.8',
    })
    expect(out).toBe('fr')
  })

  it('falls through when preferred is not in the permitted set', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      preferred: 'de',
      cookie: 'es',
    })
    expect(out).toBe('es')
  })

  it('falls through when preferred is null', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      preferred: null,
      cookie: 'fr',
    })
    expect(out).toBe('fr')
  })
})

describe('resolveAdminLocale — tier 2 (cookie)', () => {
  it('wins over Accept-Language', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      cookie: 'es',
      acceptLanguage: 'fr;q=0.9',
    })
    expect(out).toBe('es')
  })

  it('falls through when cookie points at a removed locale', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      cookie: 'de',
      acceptLanguage: 'fr;q=0.9',
    })
    expect(out).toBe('fr')
  })

  it('falls through when cookie is null', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      cookie: null,
      acceptLanguage: 'fr;q=0.9',
    })
    expect(out).toBe('fr')
  })
})

describe('resolveAdminLocale — tier 2 (cookie letter case)', () => {
  const regional = ['en', 'en-GB', 'zh-CN']

  it('matches the cookie without regard to letter case', () => {
    const out = resolveAdminLocale({
      locales: regional,
      defaultLocale,
      cookie: 'EN-gb',
      acceptLanguage: 'zh-CN',
    })
    expect(out).toBe('en-GB')
  })

  it('returns the locale code as configured, not as sent', () => {
    expect(resolveAdminLocale({ locales: regional, defaultLocale, cookie: 'zh-cn' })).toBe('zh-CN')
    expect(resolveAdminLocale({ locales, defaultLocale, cookie: 'FR' })).toBe('fr')
  })

  it('agrees with the header for the same value', () => {
    const value = 'EN-gb'
    const fromCookie = resolveAdminLocale({
      locales: regional,
      defaultLocale: 'zh-CN',
      cookie: value,
    })
    const fromHeader = resolveAdminLocale({
      locales: regional,
      defaultLocale: 'zh-CN',
      acceptLanguage: value,
    })
    expect(fromCookie).toBe('en-GB')
    expect(fromHeader).toBe('en-GB')
  })

  it('still falls through for a cookie that only resembles a locale', () => {
    const out = resolveAdminLocale({
      locales: regional,
      defaultLocale,
      cookie: 'en-G',
      acceptLanguage: 'zh-CN',
    })
    expect(out).toBe('zh-CN')
  })
})

describe('resolveAdminLocale — tier 3 (Accept-Language)', () => {
  it('ignores the wildcard and matches the other tags', () => {
    const out = resolveAdminLocale({ locales, defaultLocale, acceptLanguage: 'fr, *;q=0.1' })
    expect(out).toBe('fr')
  })

  it('resolves a header that is only the wildcard to the default', () => {
    expect(resolveAdminLocale({ locales, defaultLocale, acceptLanguage: '*' })).toBe(defaultLocale)
    expect(resolveAdminLocale({ locales, defaultLocale: 'es', acceptLanguage: '*' })).toBe('es')
  })

  it('drops an invalid tag and matches the rest', () => {
    const out = resolveAdminLocale({
      locales: ['en', 'de'],
      defaultLocale,
      acceptLanguage: 'xx-invalid!!, de',
    })
    expect(out).toBe('de')
  })

  it('drops an invalid tag wherever it sits in the list', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: 'de;q=0.9, not_a_tag;q=0.8, es;q=0.7',
    })
    expect(out).toBe('es')
  })

  it('matches in q order, not header order', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: 'es;q=0.5, fr;q=0.9, en;q=0.1',
    })
    expect(out).toBe('fr')
  })

  it('keeps q order once the wildcard is dropped', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: '*;q=0.9, es;q=0.4, fr;q=0.8',
    })
    expect(out).toBe('fr')
  })

  it('matches the header without regard to letter case', () => {
    expect(resolveAdminLocale({ locales, defaultLocale, acceptLanguage: 'FR-ca, EN;q=0.5' })).toBe(
      'fr'
    )
    expect(
      resolveAdminLocale({
        locales: ['en', 'en-GB'],
        defaultLocale,
        acceptLanguage: 'EN-gb',
      })
    ).toBe('en-GB')
  })

  it('picks the best match from the header', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: 'fr-CA;q=0.9, fr;q=0.8, en;q=0.5',
    })
    expect(out).toBe('fr')
  })

  it('falls back to default when no header language is in the permitted set', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: 'de;q=0.9, ja;q=0.5',
    })
    expect(out).toBe(defaultLocale)
  })

  it('handles malformed headers gracefully', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      acceptLanguage: 'this-is-not-a-valid-header',
    })
    // intl-localematcher returns the default when no match; this is the
    // pure-fallback path.
    expect(out).toBe(defaultLocale)
  })
})

describe('resolveAdminLocale — tier 4 (default)', () => {
  it('returns defaultLocale when every other tier produces nothing', () => {
    const out = resolveAdminLocale({ locales, defaultLocale })
    expect(out).toBe('en')
  })

  it('returns defaultLocale when every signal is empty', () => {
    const out = resolveAdminLocale({
      locales,
      defaultLocale,
      preferred: null,
      cookie: null,
      acceptLanguage: null,
    })
    expect(out).toBe('en')
  })
})
