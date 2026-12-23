/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { createAnalytics } from './analytics.js'
import { ANALYTICS_MAX_BODY_BYTES } from './config.js'
import type {
  AnalyticsDateRange,
  AnalyticsEvent,
  AnalyticsLimitQuery,
  AnalyticsPruneOptions,
  AnalyticsPruneResult,
  AnalyticsRollupDayOptions,
  AnalyticsStore,
  AnalyticsTopQuery,
} from './types.js'

const TEST_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
  'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

describe('analytics ingest', () => {
  it('accepts an exact beacon payload and stores only normalized, pseudonymous data', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    await expect(
      analytics.ingest({
        method: 'POST',
        body: JSON.stringify({
          v: 1,
          kind: 'page',
          path: '/news//today?preview=1#lead',
          ref: 'https://search.example/results',
        }),
        origin: 'https://example.com',
        userAgent: TEST_BROWSER_USER_AGENT,
        clientIp: '203.0.113.5',
        country: 'th',
      })
    ).resolves.toEqual({ status: 202, accepted: true })

    expect(store.events).toHaveLength(1)
    expect(store.events[0]).toMatchObject({
      path: '/news/today',
      kind: 'page',
      source: 'beacon',
      referrerHost: 'search.example',
      country: 'TH',
    })
    expect(store.events[0]?.visitorHash).toMatch(/^[a-f0-9]{64}$/u)
    expect(JSON.stringify(store.events[0])).not.toContain('203.0.113.5')
  })

  it('never stores the reserved aggregate sentinel as a referrer', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    await expect(
      analytics.ingest({
        ...ingestRequest(),
        body: payload({ ref: 'https://__OTHER__./crafted' }),
      })
    ).resolves.toEqual({ status: 202, accepted: true })

    expect(store.events[0]?.referrerHost).toBeNull()
  })

  it('memoizes the daily salt and rotates it at the next UTC day', async () => {
    const store = new MemoryStore()
    let now = new Date('2026-08-23T23:59:59.999Z')
    const analytics = createAnalytics({
      store,
      publicDomains: ['example.com'],
      now: () => now,
      createSalt: () => new Uint8Array(32).fill(7),
    })

    await analytics.ingest(ingestRequest())
    await analytics.ingest({ ...ingestRequest(), body: payload({ path: '/another' }) })
    expect(store.saltCalls).toBe(1)

    now = new Date('2026-08-24T00:00:00.000Z')
    await analytics.ingest({ ...ingestRequest(), body: payload({ path: '/next-day' }) })
    expect(store.saltCalls).toBe(2)
  })

  it('silently separates origin, admin, bot, prefetch, and replay drops', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)
    const request = ingestRequest()

    await expect(
      analytics.ingest({ ...request, origin: 'https://wrong.example' })
    ).resolves.toEqual({ status: 204, accepted: false, reason: 'origin' })
    await expect(
      analytics.ingest({ ...request, body: payload({ path: '/_byline/users' }) })
    ).resolves.toEqual({ status: 204, accepted: false, reason: 'admin-path' })
    await expect(analytics.ingest({ ...request, userAgent: 'Googlebot/2.1' })).resolves.toEqual({
      status: 204,
      accepted: false,
      reason: 'bot',
    })
    await expect(analytics.ingest({ ...request, secPurpose: 'prefetch' })).resolves.toEqual({
      status: 204,
      accepted: false,
      reason: 'prefetch',
    })
    await expect(analytics.ingest({ ...request, clientIp: null })).resolves.toEqual({
      status: 204,
      accepted: false,
      reason: 'client-ip',
    })
    await expect(analytics.ingest(request)).resolves.toEqual({ status: 202, accepted: true })
    await expect(analytics.ingest(request)).resolves.toEqual({
      status: 204,
      accepted: false,
      reason: 'dedupe',
    })
    expect(store.events).toHaveLength(1)
  })

  it('rejects oversized, malformed, and extended payloads before storage', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    await expect(
      analytics.ingest({ ...ingestRequest(), body: 'x'.repeat(ANALYTICS_MAX_BODY_BYTES + 1) })
    ).resolves.toEqual({ status: 400, accepted: false, reason: 'body-size' })
    await expect(analytics.ingest({ ...ingestRequest(), body: '{' })).resolves.toEqual({
      status: 400,
      accepted: false,
      reason: 'malformed',
    })
    await expect(
      analytics.ingest({
        ...ingestRequest(),
        body: JSON.stringify({
          v: 1,
          kind: 'page',
          path: '/',
          ref: '',
          siteId: 'forged',
        }),
      })
    ).resolves.toEqual({ status: 400, accepted: false, reason: 'malformed' })
    expect(store.saltCalls).toBe(0)
    expect(store.events).toEqual([])
  })

  it('accepts page views for long non-Latin slugs and keeps them distinct', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)
    const thai = `/ข่าว/${'การประชุมวิชาการระดับชาติ'.repeat(6)}`
    const cjk = `/新闻/${'関東地方の天気予報と交通情報'.repeat(10)}`

    for (const path of [`${thai}-หนึ่ง`, `${thai}-สอง`, cjk]) {
      const body = payload({ path: encodeURI(path), ref: 'https://search.example' })
      expect(Buffer.byteLength(body, 'utf8')).toBeGreaterThan(1_024)
      await expect(analytics.ingest({ ...ingestRequest(), body })).resolves.toEqual({
        status: 202,
        accepted: true,
      })
    }

    expect(store.events.map((event) => event.path)).toEqual([`${thai}-หนึ่ง`, `${thai}-สอง`, cjk])
  })

  it('still accepts the complete referrer URL sent by an earlier agent', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)
    const previous = encodeURI(`/${'ก'.repeat(500)}`)

    await expect(
      analytics.ingest({
        ...ingestRequest(),
        body: payload({
          path: encodeURI(`/${'ข'.repeat(500)}`),
          ref: `https://search.example${previous}?q=1#top`,
        }),
      })
    ).resolves.toEqual({ status: 202, accepted: true })

    expect(store.events[0]).toMatchObject({
      path: `/${'ข'.repeat(500)}`,
      referrerHost: 'search.example',
    })
  })

  it('rejects control characters in the path and applies ignored prefixes after decoding', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    await expect(
      analytics.ingest({ ...ingestRequest(), body: payload({ path: '/news%0Atoday' }) })
    ).resolves.toEqual({ status: 400, accepted: false, reason: 'malformed' })
    await expect(
      analytics.ingest({ ...ingestRequest(), body: payload({ path: '/%5Fbyline/users' }) })
    ).resolves.toEqual({ status: 204, accepted: false, reason: 'admin-path' })
    await expect(
      analytics.ingest({ ...ingestRequest(), body: payload({ path: '/news/100%' }) })
    ).resolves.toEqual({ status: 202, accepted: true })
    expect(store.events.map((event) => event.path)).toEqual(['/news/100%'])
  })

  it('does not poison replay dedupe when persistence fails', async () => {
    const store = new MemoryStore()
    store.failNextInsert = true
    const analytics = fixtureAnalytics(store)

    await expect(analytics.ingest(ingestRequest())).rejects.toThrow('insert failed')
    await expect(analytics.ingest(ingestRequest())).resolves.toEqual({
      status: 202,
      accepted: true,
    })
  })
})

describe('analytics reporting coverage', () => {
  it('reports independent finite-retention boundaries without shortening headline history', async () => {
    const store = new MemoryStore()
    store.earliestReportDay = '2025-01-01'
    const analytics = createAnalytics({
      store,
      publicDomains: ['example.com'],
      pathRetentionDays: 90,
      referrerRetentionDays: 180,
      now: () => new Date('2026-08-24T12:00:00.000Z'),
    })

    await expect(analytics.getReportCoverage()).resolves.toEqual({
      summaryFrom: '2025-01-01',
      pathsFrom: '2026-05-26',
      referrersFrom: '2026-02-25',
    })
  })

  it('reports no coverage before any raw or aggregate day exists', async () => {
    await expect(fixtureAnalytics(new MemoryStore()).getReportCoverage()).resolves.toEqual({
      summaryFrom: null,
      pathsFrom: null,
      referrersFrom: null,
    })
  })
})

describe('analytics rebuildDay', () => {
  it('rebuilds a day whose raw events are still retained', async () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    // The fixture clock is 2026-08-23, so raw events are retained from 2026-05-25.
    await analytics.rebuildDay('2026-05-25')
    await analytics.rebuildDay('2026-08-22')

    expect(store.rebuilds).toEqual([
      {
        day: '2026-05-25',
        pathCardinalityCap: 1_000,
        referrerCardinalityCap: 1_000,
        advanceCursor: false,
      },
      {
        day: '2026-08-22',
        pathCardinalityCap: 1_000,
        referrerCardinalityCap: 1_000,
        advanceCursor: false,
      },
    ])
  })

  it('refuses a day older than raw-event retention without touching the store', () => {
    const store = new MemoryStore()
    const analytics = fixtureAnalytics(store)

    expect(() => analytics.rebuildDay('2026-05-24')).toThrow(
      'Analytics day 2026-05-24 cannot be rebuilt: raw events before 2026-05-25 are ' +
        'outside the 90-day retention window'
    )
    expect(() => analytics.rebuildDay('2025-01-01')).toThrow('cannot be rebuilt')
    expect(store.rebuilds).toEqual([])
  })
})

function fixtureAnalytics(store: MemoryStore) {
  return createAnalytics({
    store,
    publicDomains: ['example.com'],
    now: () => new Date('2026-08-23T08:00:00.000Z'),
    createSalt: () => new Uint8Array(32).fill(7),
  })
}

function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ v: 1, kind: 'page', path: '/news', ref: '', ...overrides })
}

function ingestRequest() {
  return {
    method: 'POST',
    body: payload(),
    origin: 'https://example.com',
    userAgent: TEST_BROWSER_USER_AGENT,
    clientIp: '203.0.113.5',
  }
}

class MemoryStore implements AnalyticsStore {
  events: AnalyticsEvent[] = []
  saltCalls = 0
  failNextInsert = false
  earliestReportDay: string | null = null
  rebuilds: AnalyticsRollupDayOptions[] = []

  async getOrCreateDailySalt(): Promise<Uint8Array> {
    this.saltCalls += 1
    return new Uint8Array(32).fill(7)
  }

  async insertEvent(event: AnalyticsEvent): Promise<void> {
    if (this.failNextInsert) {
      this.failNextInsert = false
      throw new Error('insert failed')
    }
    this.events.push(event)
  }

  async getRollupCursor(): Promise<string | null> {
    return null
  }

  async getEarliestEventDay(): Promise<string | null> {
    return null
  }

  async getEarliestReportDay(): Promise<string | null> {
    return this.earliestReportDay
  }

  async rebuildDay(options: AnalyticsRollupDayOptions): Promise<void> {
    this.rebuilds.push(options)
  }

  async prune(_options: AnalyticsPruneOptions): Promise<AnalyticsPruneResult> {
    return { events: 0, salts: 0, pathAggregates: 0, referrerAggregates: 0 }
  }

  async getSummary(_range: AnalyticsDateRange): Promise<[]> {
    return []
  }

  async getTopPaths(_query: Required<AnalyticsTopQuery>): Promise<{ rows: []; total: 0 }> {
    return { rows: [], total: 0 }
  }

  async getReferrers(_query: Required<AnalyticsLimitQuery>): Promise<{ rows: []; total: 0 }> {
    return { rows: [], total: 0 }
  }

  async getCountries(_range: AnalyticsDateRange): Promise<[]> {
    return []
  }

  async deleteEvents(): Promise<number> {
    return 0
  }
}
