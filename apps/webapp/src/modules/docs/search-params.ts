/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The docs search URL contract, pure and client-safe:
 *
 *   /fr/docs?q=drizzle&contentLocale=en
 *
 * `q` is the query. `contentLocale` is the language of the text the query is
 * matched against. It is separate from the route locale, which sets the
 * interface language: a reader can keep the French interface and search the
 * English documentation. When `contentLocale` is absent the search uses the
 * route's own content locale, so links shared before the key existed still
 * work.
 */

import {
  type ContentLocale,
  defaultContentLocale,
  isContentLocale,
  type Locale,
  type RoutableLocale,
  toContentLocale,
} from '@/i18n/i18n-config'
import { buildLocalizedPath } from '@/lib/meta'

export interface DocsRouteSearch {
  q?: string
  contentLocale?: ContentLocale
}

/** Unknown keys are ignored and an unknown content locale is dropped. */
export function parseDocsRouteSearch(search: Record<string, unknown>): DocsRouteSearch {
  const contentLocale =
    typeof search.contentLocale === 'string' && isContentLocale(search.contentLocale)
      ? search.contentLocale
      : undefined
  return {
    q: typeof search.q === 'string' ? search.q : undefined,
    ...(contentLocale != null ? { contentLocale } : {}),
  }
}

/** The content locale a search runs against: the explicit choice, else the route's. */
export function docsSearchContentLocale(
  routeLocale: string | null | undefined,
  explicit?: string | null
): ContentLocale {
  return isContentLocale(explicit) ? explicit : toContentLocale(routeLocale)
}

/**
 * The languages offered beside the search box: the route's content locale,
 * the default content locale (the documentation's source language), and the
 * active choice when a shared URL names some other locale. A single entry
 * means there is nothing to choose, and the control is not rendered.
 */
export function docsSearchLocaleOptions(
  routeLocale: string | null | undefined,
  active: ContentLocale
): ContentLocale[] {
  return [...new Set<ContentLocale>([toContentLocale(routeLocale), defaultContentLocale, active])]
}

/**
 * Where to look after an empty result: the default content locale, once.
 * This is one extra query, never a fan-out across every locale.
 */
export function alternateDocsSearchLocale(active: ContentLocale): ContentLocale | undefined {
  return active === defaultContentLocale ? undefined : defaultContentLocale
}

export interface DocsHitEdition {
  /** The locale segment of the hit's link. */
  lng: RoutableLocale
  /** True when the edition differs from the reader's interface language. */
  labelled: boolean
  /** The explicit-edition marker, present on every default-edition hit. */
  search?: { contentLocale: ContentLocale }
}

/**
 * Where a search hit links: the edition whose text produced the snippet, so
 * the reader finds the passage they clicked. A translation in the reader's own
 * language may lack that passage, and the advertised locales
 * (`lib/alternates.ts`) cannot say whether it does: they record editorial
 * selection and completeness, not which text a page will render.
 *
 * The searched edition keeps the reader's own prefix when it is the content
 * language of their interface. Any other edition is labelled. The default
 * edition has no URL prefix, and a bare URL is negotiated to the reader's
 * preferred locale on a full load, so every default-edition link carries
 * `contentLocale`, which `negotiateLocaleRedirect` honours. That holds whatever
 * the interface locale: a copied link may reach a reader who prefers another
 * language.
 */
export function docsHitEdition(searched: ContentLocale, interfaceLocale: Locale): DocsHitEdition {
  const own = searched === toContentLocale(interfaceLocale)
  return {
    lng: own ? interfaceLocale : searched,
    labelled: !own,
    ...(searched === defaultContentLocale ? { search: { contentLocale: searched } } : {}),
  }
}

/**
 * The target of a document's canonical-path redirect (a stale chain after a
 * re-parent, or a bare leaf URL). It keeps the explicit-edition marker, and
 * only that: dropping it would send the next request through locale
 * negotiation, so a reader who prefers another language would lose the English
 * page a search result opened. Other query keys are dropped, as before. The
 * SEO canonical stays query-free; this is only the redirect location.
 */
export function docsCanonicalHref(
  lng: string,
  chainSegments: string[],
  search: Record<string, unknown>
): string {
  const path = buildLocalizedPath(lng, 'docs', ...chainSegments)
  return search.contentLocale === defaultContentLocale
    ? `${path}?contentLocale=${encodeURIComponent(defaultContentLocale)}`
    : path
}

/**
 * Canonical search params for a query. `contentLocale` is omitted when it is
 * what the route would derive anyway, so the common URL stays `?q=…`.
 */
export function buildDocsRouteSearch(
  query: string,
  contentLocale: ContentLocale,
  routeLocale: string | null | undefined
): DocsRouteSearch {
  const q = query.trim()
  if (q.length === 0) return {}
  return contentLocale === toContentLocale(routeLocale) ? { q } : { q, contentLocale }
}
