/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { ANALYTICS_MAX_PATH_LENGTH, ANALYTICS_OVERFLOW_KEY } from './config.js'
import type { AnalyticsEventKind } from './types.js'

interface BeaconPayload {
  v: 1
  kind: AnalyticsEventKind
  path: string
  ref: string
}

const PAYLOAD_KEYS = ['kind', 'path', 'ref', 'v'] as const

export function parseBeaconPayload(body: string): BeaconPayload | null {
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return null
  }
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return null

  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  if (
    keys.length !== PAYLOAD_KEYS.length ||
    keys.some((key, index) => key !== PAYLOAD_KEYS[index])
  ) {
    return null
  }
  if (record.v !== 1 || (record.kind !== 'page' && record.kind !== 'download')) return null
  if (typeof record.path !== 'string' || typeof record.ref !== 'string') return null

  return { v: 1, kind: record.kind, path: record.path, ref: record.ref }
}

/**
 * Reduce a beacon path to the stored form: a decoded, root-relative pathname.
 *
 * Browsers send the percent-encoded pathname, in which one non-Latin character
 * occupies up to twelve characters. The storage cap therefore applies to the
 * decoded text, so that distinct long slugs do not collapse into one row.
 */
export function normalizeAnalyticsPath(value: string): string | null {
  if (!value.startsWith('/') || hasUnpairedSurrogate(value)) return null
  const withoutQuery = value.split(/[?#]/u, 1)[0] ?? ''
  const decoded = decodePathEscapes(withoutQuery)
  if (/\p{Cc}/u.test(decoded)) return null
  const capped = capPath(decoded.replace(/\/{2,}/gu, '/'))
  return capped.length === 0 ? '/' : capped
}

/**
 * Decode every escape sequence that is well-formed UTF-8 and leave the rest as
 * written, so a malformed escape never throws. Escapes of URI delimiters
 * (`%2F`, `%3F`, `%23` and the other `decodeURI` reserved characters) and of
 * `%` itself stay encoded, because decoding them would change what the path
 * means. Retained escapes use uppercase hexadecimal so that `%2f` and `%2F`
 * aggregate together.
 */
function decodePathEscapes(value: string): string {
  return value.replace(/(?:%[0-9a-f]{2})+/giu, (run) => {
    let decoded = ''
    let index = 0
    while (index < run.length) {
      const lead = Number.parseInt(run.slice(index + 1, index + 3), 16)
      const sequence = run.slice(index, index + utf8SequenceLength(lead) * 3)
      const character = lead === 0x25 ? null : decodeSequence(sequence)
      if (character == null) {
        decoded += run.slice(index, index + 3).toUpperCase()
        index += 3
      } else {
        decoded += character
        index += sequence.length
      }
    }
    return decoded
  })
}

function utf8SequenceLength(lead: number): number {
  if (lead < 0x80) return 1
  if (lead >= 0xc2 && lead <= 0xdf) return 2
  if (lead >= 0xe0 && lead <= 0xef) return 3
  if (lead >= 0xf0 && lead <= 0xf4) return 4
  return 0
}

function decodeSequence(sequence: string): string | null {
  if (sequence.length === 0) return null
  try {
    const character = decodeURI(sequence)
    // `decodeURI` returns a reserved character's escape unchanged.
    return character === sequence ? null : character
  } catch {
    return null
  }
}

/**
 * Keep at most `ANALYTICS_MAX_PATH_LENGTH` Unicode code points, the unit both
 * SQL drivers use for the `path` column limit. A retained escape counts as its
 * three characters and is kept or dropped whole, and iterating by code point
 * keeps surrogate pairs together.
 */
function capPath(value: string): string {
  let capped = ''
  let length = 0
  for (const token of value.match(/%[0-9A-F]{2}|[\s\S]/gu) ?? []) {
    // A code point is at most two UTF-16 units, so three units is an escape.
    length += token.length === 3 ? 3 : 1
    if (length > ANALYTICS_MAX_PATH_LENGTH) break
    capped += token
  }
  return capped
}

export function isIgnoredAnalyticsPath(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => {
    if (prefix === '/') return true
    return path === prefix || path.startsWith(`${prefix}/`)
  })
}

export function requestHost(
  origin: string | null | undefined,
  referer: string | null | undefined
): string | null {
  const source = origin?.trim() || referer?.trim()
  if (!source || source === 'null') return null
  try {
    return new URL(source).host.toLowerCase().replace(/\.$/, '')
  } catch {
    return null
  }
}

export function normalizeReferrerHost(
  referrer: string,
  publicDomains: ReadonlySet<string>
): string | null {
  if (referrer.trim().length === 0) return null
  try {
    const host = new URL(referrer).host.toLowerCase().replace(/\.$/, '')
    if (host.length === 0 || host === ANALYTICS_OVERFLOW_KEY || publicDomains.has(host)) return null
    return [...host].slice(0, 255).join('')
  } catch {
    return null
  }
}

export function normalizeCountry(value: string | null | undefined): string | null {
  const country = value?.trim().toUpperCase()
  return country != null && /^[A-Z]{2}$/u.test(country) ? country : null
}

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index)
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      if (next < 0xdc00 || next > 0xdfff) return true
      index += 1
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true
    }
  }
  return false
}
