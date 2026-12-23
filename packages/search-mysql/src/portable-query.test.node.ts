/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  createPortableSearchAnalyzer,
  encodeSqlToken,
  type SearchTokenExpander,
} from '@byline/search-analysis'
import { describe, expect, it } from 'vitest'

import { buildPortableMySqlQuery } from './portable-query.js'

const expander: SearchTokenExpander = {
  fingerprint: 'english-test1',
  supports: (locale) => locale.startsWith('en'),
  expand: (token) => (token.value === 'running' ? [{ kind: 'stem', value: 'run' }] : []),
}

describe('buildPortableMySqlQuery', () => {
  it('keeps alternatives grouped by source concept', () => {
    const analyzer = createPortableSearchAnalyzer({ expanders: [expander] })
    const translated = buildPortableMySqlQuery(
      analyzer.analyzeQuery({ query: 'running restoration', locale: 'en' })
    )

    expect(translated.conceptQueries).toHaveLength(2)
    expect(translated.conceptQueries[0]).toContain(
      encodeSqlToken({ kind: 'exact', value: 'running' })
    )
    expect(translated.conceptQueries[0]).toContain(encodeSqlToken({ kind: 'stem', value: 'run' }))
    expect(translated.operator).toBe('all')
  })

  it('preserves phrase order and minimum-should-match intent', () => {
    const translated = buildPortableMySqlQuery(
      createPortableSearchAnalyzer().analyzeQuery({
        query: '"forest restoration" database',
        matching: { operator: 'any', minimumShouldMatch: 2 },
      })
    )

    expect(translated.conceptQueries).toHaveLength(3)
    expect(translated.phraseQueries[0]?.[0]).toMatch(/^"[a-z0-9]+ [a-z0-9]+"$/)
    expect(translated.minimumShouldMatch).toBe(2)
  })

  it('emits only phrase variants that mirror physical index streams', () => {
    const phraseExpander: SearchTokenExpander = {
      fingerprint: 'phrase-test1',
      supports: (locale) => locale.startsWith('en'),
      expand: (token) =>
        token.value === 'running'
          ? [{ kind: 'stem', value: 'run' }]
          : token.value === 'restoration'
            ? [{ kind: 'stem', value: 'restore' }]
            : [],
    }
    const translated = buildPortableMySqlQuery(
      createPortableSearchAnalyzer({ expanders: [phraseExpander] }).analyzeQuery({
        query: '"running restoration"',
        locale: 'en',
      })
    )

    expect(translated.phraseQueries[0]).toEqual([
      `"${encodeSqlToken({ kind: 'exact', value: 'running' })} ${encodeSqlToken({
        kind: 'exact',
        value: 'restoration',
      })}"`,
      `"${encodeSqlToken({ kind: 'stem', value: 'run' })} ${encodeSqlToken({
        kind: 'stem',
        value: 'restore',
      })}"`,
    ])
  })

  it('returns an empty ranking query for punctuation-only input', () => {
    const translated = buildPortableMySqlQuery(
      createPortableSearchAnalyzer().analyzeQuery({ query: '— -- !!!' })
    )

    expect(translated).toMatchObject({
      conceptQueries: [],
      phraseQueries: [],
      conceptGroups: [],
      rankingQuery: '',
    })
  })

  it('scopes the Han-gram fallback to the concepts it spans in a mixed-script query', () => {
    const translated = buildPortableMySqlQuery(
      createPortableSearchAnalyzer().analyzeQuery({ query: '据库搜 guide', locale: 'zh' })
    )
    const withGram = translated.conceptGroups.filter((group) => group.gramQuery != null)
    const guide = translated.conceptQueries.findIndex((concept) =>
      concept.includes(encodeSqlToken({ kind: 'exact', value: 'guide' }))
    )

    expect(guide).toBeGreaterThanOrEqual(0)
    expect(withGram).toHaveLength(1)
    expect(withGram[0]?.conceptIndexes.length).toBeGreaterThan(1)
    // The Latin term stands alone, outside the group the fallback can satisfy.
    expect(withGram[0]?.conceptIndexes).not.toContain(guide)
    expect(translated.conceptGroups).toContainEqual({ conceptIndexes: [guide] })
    // Every concept appears in exactly one group, in order.
    expect(translated.conceptGroups.flatMap((group) => group.conceptIndexes)).toEqual(
      translated.conceptQueries.map((_, index) => index)
    )
  })
})
