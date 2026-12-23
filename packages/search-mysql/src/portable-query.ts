/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  encodeSqlToken,
  type LogicalToken,
  type PortableQueryPlan,
  type QueryConcept,
} from '@byline/search-analysis'

export interface PortableMySqlQuery {
  /** Boolean-mode query per source concept; terms inside one query are ORs. */
  conceptQueries: string[]
  /** Alternative quoted Boolean-mode queries for each required phrase. */
  phraseQueries: string[][]
  /**
   * The concepts in query order, grouped where a Han-gram fallback applies.
   * A group with a `gramQuery` matches when its concepts match under the
   * query's operator, or when the ordered gram phrase does. The fallback is
   * scoped to the concepts the gram sequence overlaps, so it cannot satisfy
   * the rest of the query on their behalf.
   */
  conceptGroups: PortableMySqlConceptGroup[]
  /** Flat optional-term query used only for weighted relevance scoring. */
  rankingQuery: string
  operator: 'all' | 'any'
  minimumShouldMatch?: number
}

interface PortableMySqlConceptGroup {
  /** Indexes into `conceptQueries`, contiguous and in query order. */
  conceptIndexes: number[]
  /** Ordered Han-gram fallback phrase for these concepts, when one applies. */
  gramQuery?: string
}

/** Translate a portable plan into parser-safe MySQL Boolean-mode inputs. */
export function buildPortableMySqlQuery(plan: PortableQueryPlan): PortableMySqlQuery {
  const conceptTerms = plan.concepts.map(conceptAlternatives)
  if (conceptTerms.some((terms) => terms.length === 0)) {
    throw new TypeError('Portable query plan contains a concept with no searchable terms')
  }

  const phraseQueries = plan.phrases.map((phrase) => {
    const concepts = phrase.conceptIndexes.map((index) => plan.concepts[index])
    if (concepts.some((concept) => concept == null)) {
      throw new RangeError('Portable query phrase references an unknown concept')
    }
    return phraseStreamVariants(concepts as QueryConcept[])
  })

  const rankingQuery = [
    ...conceptTerms.flat(),
    ...plan.gramSequences.flatMap((sequence) => orderedTerms(sequence)),
  ]
    .filter((term, index, terms) => terms.indexOf(term) === index)
    .join(' ')

  return {
    conceptQueries: conceptTerms.map((terms) => terms.join(' ')),
    phraseQueries,
    conceptGroups: groupCrossConceptGrams(plan),
    rankingQuery,
    operator: plan.matching.operator,
    ...(plan.matching.minimumShouldMatch != null
      ? { minimumShouldMatch: plan.matching.minimumShouldMatch }
      : {}),
  }
}

/**
 * Group the concepts a gram sequence spans, so its fallback phrase stands in
 * for those concepts only. This follows the PostgreSQL translation: a sequence
 * that overlaps fewer than two concepts, or concepts that are not contiguous,
 * adds no group, because each concept already carries its own gram phrase.
 */
function groupCrossConceptGrams(plan: PortableQueryPlan): PortableMySqlConceptGroup[] {
  const replacements = new Map<number, { gramQuery: string; through: number }>()

  for (const sequence of plan.gramSequences) {
    if (sequence.length === 0) continue
    const start = Math.min(...sequence.map((token) => token.normalizedStart))
    const end = Math.max(...sequence.map((token) => token.normalizedEnd))
    const indexes = plan.concepts
      .filter((concept) => conceptOverlaps(concept, start, end))
      .map((concept) => concept.index)

    if (indexes.length < 2) continue
    const first = indexes[0]
    const last = indexes.at(-1)
    if (first == null || last == null || last - first + 1 !== indexes.length) continue

    const gramQuery = quotedPhrase(orderedTerms(sequence))
    if (gramQuery.length === 0) continue
    replacements.set(first, { gramQuery, through: last })
  }

  const groups: PortableMySqlConceptGroup[] = []
  for (let index = 0; index < plan.concepts.length; index++) {
    const replacement = replacements.get(index)
    if (replacement != null) {
      const conceptIndexes: number[] = []
      for (let member = index; member <= replacement.through; member++) conceptIndexes.push(member)
      groups.push({ conceptIndexes, gramQuery: replacement.gramQuery })
      index = replacement.through
      continue
    }
    if (
      [...replacements.entries()].some(([start, entry]) => index > start && index <= entry.through)
    ) {
      continue
    }
    groups.push({ conceptIndexes: [index] })
  }
  return groups
}

function conceptOverlaps(concept: QueryConcept, start: number, end: number): boolean {
  const source = [...concept.exactTokens, ...concept.identifierTokens]
  return source.some((token) => token.normalizedStart < end && token.normalizedEnd > start)
}

function conceptAlternatives(concept: QueryConcept): string[] {
  const terms = [
    ...concept.exactTokens,
    ...concept.stemTokens,
    ...concept.lemmaTokens,
    ...concept.normalizedTokens,
    ...concept.identifierTokens,
  ].map((token) => encodeSqlToken(token))

  const gramPhrase = quotedPhrase(orderedTerms(concept.gramTokens))
  if (gramPhrase.length > 0) terms.push(gramPhrase)
  return [...new Set(terms)]
}

/**
 * Mirror the index's phrase-capable source and expansion-kind streams. Mixed
 * expansion kinds never coexist in one indexed stream, so their Cartesian
 * product would only produce impossible phrases.
 */
function phraseStreamVariants(concepts: readonly QueryConcept[]): string[] {
  const source = concepts.map(sourceToken)
  const variants: LogicalToken[][] = [source]

  for (const kind of ['stemTokens', 'lemmaTokens', 'normalizedTokens'] as const) {
    if (!concepts.some((concept) => concept[kind].length > 0)) continue
    variants.push(concepts.map((concept, index) => concept[kind][0] ?? source[index]!))
  }

  return [
    ...new Set(
      variants
        .map((tokens) => quotedPhrase(tokens.map((token) => encodeSqlToken(token))))
        .filter((query) => query.length > 0)
    ),
  ]
}

function sourceToken(concept: QueryConcept): LogicalToken {
  const token = concept.identifierTokens[0] ?? concept.exactTokens[0]
  if (token == null) throw new TypeError('Portable query concept has no source token')
  return token
}

function orderedTerms(tokens: readonly LogicalToken[]): string[] {
  return tokens
    .toSorted(
      (left, right) =>
        left.normalizedStart - right.normalizedStart || left.normalizedEnd - right.normalizedEnd
    )
    .map((token) => encodeSqlToken(token))
}

function quotedPhrase(terms: readonly string[]): string {
  return terms.length > 0 ? `"${terms.join(' ')}"` : ''
}
