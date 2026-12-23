/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { ANALYTICS_MAX_BODY_BYTES, ANALYTICS_MAX_PATH_LENGTH } from './config.js'
import { normalizeAnalyticsPath, normalizeReferrerHost } from './normalize.js'

const THAI = 'กขคงจฉชซญดตถทธนบปผฝพฟภมยรลวศษสหอ'
const CJK = '東京都新宿区西新宿二丁目八番一号'

describe('normalizeAnalyticsPath', () => {
  it('stores the decoded form of a percent-encoded path', () => {
    expect(normalizeAnalyticsPath(encodeURI(`/ข่าว/${THAI}`))).toBe(`/ข่าว/${THAI}`)
    expect(normalizeAnalyticsPath(encodeURI(`/${CJK}`))).toBe(`/${CJK}`)
    expect(normalizeAnalyticsPath(`/${CJK}`)).toBe(`/${CJK}`)
    expect(normalizeAnalyticsPath('/caf%C3%A9//menu?x=1#top')).toBe('/café/menu')
    expect(normalizeAnalyticsPath('/%F0%9F%98%80')).toBe('/😀')
  })

  it('keeps two long non-Latin paths distinct when they differ after the old encoded cap', () => {
    // 60 Thai characters are 540 encoded characters, so the earlier cap of 512
    // encoded characters discarded the suffix that distinguishes these paths.
    const shared = THAI.repeat(2).slice(0, 60)
    const first = normalizeAnalyticsPath(encodeURI(`/${shared}-หนึ่ง`))
    const second = normalizeAnalyticsPath(encodeURI(`/${shared}-สอง`))

    expect(first).toBe(`/${shared}-หนึ่ง`)
    expect(second).toBe(`/${shared}-สอง`)
    expect(first).not.toBe(second)
  })

  it('caps the decoded path by code point without splitting a surrogate pair', () => {
    const path = `/${'😀'.repeat(ANALYTICS_MAX_PATH_LENGTH)}`
    const expected = `/${'😀'.repeat(ANALYTICS_MAX_PATH_LENGTH - 1)}`

    expect(normalizeAnalyticsPath(path)).toBe(expected)
    expect(normalizeAnalyticsPath(encodeURI(path))).toBe(expected)
    expect([...expected]).toHaveLength(ANALYTICS_MAX_PATH_LENGTH)
  })

  it('keeps or drops a retained escape whole at the cap', () => {
    for (const lead of [0, 1, 2, 3]) {
      const prefix = `/${'a'.repeat(ANALYTICS_MAX_PATH_LENGTH - 4 + lead)}`
      const normalized = normalizeAnalyticsPath(`${prefix}%2Ftail`) ?? ''

      expect([...normalized].length).toBeLessThanOrEqual(ANALYTICS_MAX_PATH_LENGTH)
      expect(normalized).toBe(lead === 0 ? `${prefix}%2F` : prefix)
      expect(normalized).not.toMatch(/%[0-9A-F]?$/u)
    }
  })

  it('leaves malformed escapes as written instead of throwing', () => {
    expect(normalizeAnalyticsPath('/100%')).toBe('/100%')
    expect(normalizeAnalyticsPath('/a%zz%4')).toBe('/a%zz%4')
    expect(normalizeAnalyticsPath('/a%ff%E0%B8')).toBe('/a%FF%E0%B8')
    expect(normalizeAnalyticsPath('/a%C0%AFb')).toBe('/a%C0%AFb')
    expect(normalizeAnalyticsPath('/a%ED%A0%80b')).toBe('/a%ED%A0%80b')
    expect(normalizeAnalyticsPath('/%E0%B8%81%FF%E0%B8%82')).toBe('/ก%FFข')
  })

  it('keeps escaped delimiters and percent signs encoded', () => {
    expect(normalizeAnalyticsPath('/a%2fb%3Fc%23d%2541')).toBe('/a%2Fb%3Fc%23d%2541')
    expect(normalizeAnalyticsPath('/a%2F%2Fb')).toBe('/a%2F%2Fb')
    expect(normalizeAnalyticsPath('/%41%20b')).toBe('/A b')
  })

  it('rejects literal and escaped control characters', () => {
    expect(normalizeAnalyticsPath('/a\nb')).toBeNull()
    expect(normalizeAnalyticsPath('/a%00b')).toBeNull()
    expect(normalizeAnalyticsPath('/a%0D%0Ab')).toBeNull()
    expect(normalizeAnalyticsPath('/a%7Fb')).toBeNull()
    expect(normalizeAnalyticsPath('/a%C2%85b')).toBeNull()
    expect(normalizeAnalyticsPath('/a?b=%00')).toBe('/a')
  })

  it('still rejects relative paths and unpaired surrogates', () => {
    expect(normalizeAnalyticsPath('news')).toBeNull()
    expect(normalizeAnalyticsPath('/a\ud800b')).toBeNull()
    expect(normalizeAnalyticsPath('//')).toBe('/')
    expect(normalizeAnalyticsPath('/?q=1')).toBe('/')
  })
})

describe('analytics body cap', () => {
  it('admits a maximum-length path in its longest encoding beside a full referrer URL', () => {
    const path = `/${'😀'.repeat(ANALYTICS_MAX_PATH_LENGTH - 1)}`
    const encoded = encodeURI(path)
    const body = JSON.stringify({
      v: 1,
      kind: 'download',
      path: encoded,
      ref: `https://${'a'.repeat(240)}.example:65535${encoded}`,
    })

    expect(Buffer.byteLength(body, 'utf8')).toBeLessThanOrEqual(ANALYTICS_MAX_BODY_BYTES)
  })
})

describe('normalizeReferrerHost', () => {
  const publicDomains = new Set(['example.com'])

  it('reads the same host from an origin and from a complete referrer URL', () => {
    expect(normalizeReferrerHost('https://search.example', publicDomains)).toBe('search.example')
    expect(normalizeReferrerHost('https://search.example/results?q=1#top', publicDomains)).toBe(
      'search.example'
    )
    expect(normalizeReferrerHost('android-app://com.example.reader', publicDomains)).toBe(
      'com.example.reader'
    )
    expect(normalizeReferrerHost('https://example.com', publicDomains)).toBeNull()
    expect(normalizeReferrerHost('', publicDomains)).toBeNull()
  })
})
