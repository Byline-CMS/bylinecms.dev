/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Server-only implementation of the Docs search read. Loaded via a dynamic
 * `import()` from `./search` so the Byline viewer SDK never enters the client
 * bundle — see the boundary note in `./nav.server`.
 *
 * Runs a ranked full-text query through the *viewer* client
 * (`collection('docs').search`), which delegates to the registered
 * `SearchProvider`. Published-only (the index holds nothing else). Each hit's
 * own slug is resolved to its canonical hierarchical URL by joining against the
 * (cached) docs nav tree, so result links point straight at the canonical URL
 * with no 301 hop.
 *
 * The query is matched against one content locale: the reader's explicit
 * choice, or the route's own. When that returns nothing and the locale is not
 * the documentation's source language, the same query runs once more against
 * the source language and its matches are returned separately as `fallback`.
 */

import { getViewerBylineClient } from '@byline/client/server'

import { getDocsNav } from './nav.server'
import { alternateDocsSearchLocale, docsSearchContentLocale } from './search-params'
import type { ContentLocale } from '@/i18n/i18n-config'
import type { DocNavNode } from './nav'
import type { DocSearchHit, DocsSearchInput, DocsSearchResult } from './search'

/** Max results returned for a single query. */
const SEARCH_LIMIT = 30

interface NavPlace {
  chain: string[]
  trail: string[]
}

/** Index every nav node by its leaf slug, with its URL chain and ancestor titles. */
function indexNav(
  nodes: DocNavNode[],
  trail: string[] = [],
  out = new Map<string, NavPlace>()
): Map<string, NavPlace> {
  for (const node of nodes) {
    out.set(node.path, { chain: node.chain, trail })
    indexNav(node.children, [...trail, node.title], out)
  }
  return out
}

export async function searchDocs({
  query,
  lng,
  contentLocale,
}: DocsSearchInput): Promise<DocsSearchResult> {
  const trimmed = query.trim()
  const locale = docsSearchContentLocale(lng, contentLocale)
  if (trimmed.length === 0) return { query: trimmed, contentLocale: locale, total: 0, hits: [] }

  const docs = getViewerBylineClient().collection('docs')

  // Resolve each hit's leaf slug to its canonical URL chain from the live tree
  // (reuses the cached nav read), so links avoid the leaf-resolve 301 hop. URL
  // chains are the same in every locale (slugs are not localized); the tree is
  // read in the route locale so section titles follow the reader's language.
  // Which edition a hit opens is decided at render time (`docsHitEdition`).
  const nav = await getDocsNav({ lng })
  const places = indexNav(nav.nodes)

  const run = async (
    searchLocale: ContentLocale
  ): Promise<{ total: number; hits: DocSearchHit[] }> => {
    const results = await docs.search({ query: trimmed, locale: searchLocale, limit: SEARCH_LIMIT })
    return {
      total: results.total,
      hits: results.hits.map((hit) => {
        const path = hit.path ?? ''
        const place = places.get(path)
        return {
          id: hit.documentId,
          title: hit.title,
          chain: place?.chain ?? (path.length > 0 ? [path] : []),
          trail: place?.trail ?? [],
          snippet: hit.highlights?.body?.[0],
          score: hit.score,
        }
      }),
    }
  }

  const primary = await run(locale)
  const result: DocsSearchResult = { query: trimmed, contentLocale: locale, ...primary }

  const alternate = primary.hits.length === 0 ? alternateDocsSearchLocale(locale) : undefined
  if (alternate != null) {
    try {
      const matches = await run(alternate)
      if (matches.hits.length > 0) result.fallback = { contentLocale: alternate, ...matches }
    } catch {
      // The retry is a convenience. If it fails, the empty result still stands.
    }
  }

  return result
}
