/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Docs landing page and search results (`/<lng>/docs`, optionally `?q=…`).
 *
 * Search results live on this route rather than a `docs/search` child on
 * purpose: any static segment under `docs/` shadows the `docs/$` splat, so a
 * document slugged with that segment becomes unreachable. The Search section's
 * own index is slugged `search`, which is exactly that collision. Keeping the
 * query on the index route means every `docs/<slug>` URL is always a document.
 *
 * With no `q` the route renders the table of contents; with a `q` it runs the
 * ranked query server-side via `searchDocsFn` and renders the hits. The search
 * box re-submits by navigating with a new `q` (no client-side fetch).
 *
 * `contentLocale` optionally names the language of the text to match, apart
 * from the route locale that sets the interface — see
 * `modules/docs/search-params`. Each result links to the edition that was
 * searched; see `docsHitEdition`. Navigation back to this page keeps the path
 * locale, which is what `buildDocsRouteSearch` is computed against.
 */

import type React from 'react'
import { createFileRoute, Link, useLoaderData } from '@tanstack/react-router'

import { Container, Section } from '@byline/ui/react'

import { useTranslations } from '@/i18n/client/translations-provider'
import { lngParam, useInterfaceLocale, useLocale } from '@/i18n/hooks/use-locale-navigation'
import {
  type ContentLocale,
  contentLocaleLabels,
  type Locale,
  toInterfaceLocale,
} from '@/i18n/i18n-config'
import { createTranslator } from '@/i18n/translations'
import { buildLocalizedPath, getMeta } from '@/lib/meta'
import { DocsList } from '@/modules/docs/components/list'
import { type DocSearchHit, searchDocsFn } from '@/modules/docs/search'
import {
  buildDocsRouteSearch,
  type DocsRouteSearch,
  docsHitEdition,
  docsSearchLocaleOptions,
  parseDocsRouteSearch,
} from '@/modules/docs/search-params'
import { BreadcrumbsClient } from '@/ui/components/breadcrumbs/breadcrumbs-client'
import { RouteError, RouteNotFound } from '@/ui/components/route-error'

export const Route = createFileRoute('/$lng/_frontend/docs/')({
  validateSearch: (search: Record<string, unknown>): DocsRouteSearch =>
    parseDocsRouteSearch(search),
  loaderDeps: ({ search: { q, contentLocale } }) => ({ q, contentLocale }),
  // Resolve the localized <title> server-side: head() is synchronous and
  // runs outside the React TranslationsProvider, so the title is computed
  // here (context.locale is available) and read back via loaderData.
  loader: async ({ context, deps: { q, contentLocale } }) => {
    const lng = context.locale
    const query = q ?? ''
    const [{ t }, result] = await Promise.all([
      createTranslator(toInterfaceLocale(lng), 'frontend'),
      query.trim().length > 0 ? searchDocsFn({ data: { query, lng, contentLocale } }) : undefined,
    ])
    return {
      title: query.trim().length > 0 ? t('docsSearchHeading') : t('docsTitle'),
      q: query,
      routeLocale: lng,
      result,
    }
  },
  head: ({ loaderData, params }) =>
    getMeta({
      title: loaderData?.title ?? 'Documentation',
      path: buildLocalizedPath(params.lng, 'docs'),
    }),
  component: RouteComponent,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
})

function RouteComponent() {
  // Read the parent docs layout's loader data directly — single source of
  // truth, no re-fetch, no own loader needed for the nav. The nav is the
  // document tree; the card grid shows every doc in tree (pre-order) order.
  const { nodes } = useLoaderData({ from: '/$lng/_frontend/docs' })
  const { q, routeLocale, result } = Route.useLoaderData()
  const { t } = useTranslations('frontend')
  const interfaceLocale = useInterfaceLocale()

  // In search mode the query gets its own trailing crumb (rendered as the
  // current page, not a link), which leaves "Documentation" as a plain `/docs`
  // link — clicking it drops `q` and returns to the table of contents. Hrefs
  // must stay distinct: the renderer keys crumbs by href.
  //
  // The crumb is labelled "Query", not "Search": the Search docs section is
  // itself a document titled "Search", so reusing that word here reads as a
  // link to that page rather than as the active query.
  const breadcrumbs =
    result != null
      ? [
          { label: t('docsTitle'), href: '/docs' },
          { label: t('docsSearchBreadcrumb'), href: `/docs?q=${encodeURIComponent(q)}` },
        ]
      : [{ label: t('docsTitle'), href: '/docs' }]

  return (
    <>
      <BreadcrumbsClient breadcrumbs={breadcrumbs} />
      <Section className="pb-12">
        {result != null ? (
          <Container className="max-w-[960px] mx-auto overflow-x-auto">
            <SearchResults
              q={q}
              result={result}
              interfaceLocale={interfaceLocale}
              routeLocale={routeLocale}
            />
          </Container>
        ) : nodes.length > 0 ? (
          <Container>
            <DocsList nodes={nodes} lng={interfaceLocale} />
          </Container>
        ) : (
          <Container>
            <div className="prose mb-8">
              <h1 className="mb-2">{t('docsTitle')}</h1>
              <p className="muted">{t('docsEmpty')}</p>
            </div>
          </Container>
        )}
      </Section>
    </>
  )
}

function SearchResults({
  q,
  result,
  interfaceLocale,
  routeLocale,
}: {
  q: string
  result: NonNullable<Awaited<ReturnType<typeof searchDocsFn>>>
  interfaceLocale: Locale
  routeLocale: string
}): React.JSX.Element {
  const { t } = useTranslations('frontend')
  // The path locale, not the interface locale: on a content-only route such as
  // `/th-TH/docs` the interface is English, and navigating there would change
  // which language the search params are relative to.
  const pathLocale = useLocale()
  const { fallback } = result

  // The language is named only when the reader has more than one to choose
  // from; an English reader of English docs sees the plain summary.
  const scoped = docsSearchLocaleOptions(routeLocale, result.contentLocale).length > 1
  const language = contentLocaleLabels[result.contentLocale]

  return (
    <>
      <div className="prose mb-0">
        <h1 className="mb-4">{t('docsSearchHeading')}</h1>
      </div>

      {result.hits.length === 0 ? (
        <p className="muted" role="status">
          {scoped
            ? t('docsSearchNoResultsIn', { query: q, language })
            : `${t('docsSearchNoResults')} “${q}”.`}
        </p>
      ) : (
        <>
          <p className="muted mb-4" role="status">
            {scoped
              ? t('docsSearchResultsIn', { count: result.total, query: q, language })
              : `${result.total} ${t('docsSearchResultsFor')} “${q}”`}
          </p>
          <HitList
            hits={result.hits}
            interfaceLocale={interfaceLocale}
            contentLocale={result.contentLocale}
          />
        </>
      )}

      {fallback != null && (
        <section className="mt-8 border-t border-gray-200 pt-6 dark:border-gray-700">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="m-0 text-[1.1rem] font-semibold">
              {t('docsSearchFallbackHeading', {
                count: fallback.total,
                language: contentLocaleLabels[fallback.contentLocale],
              })}
            </h2>
            <Link
              to="/$lng/docs"
              params={lngParam(pathLocale)}
              search={buildDocsRouteSearch(q, fallback.contentLocale, routeLocale)}
              className="text-sm underline"
            >
              {t('docsSearchSwitchLanguage', {
                language: contentLocaleLabels[fallback.contentLocale],
              })}
            </Link>
          </div>
          <HitList
            hits={fallback.hits}
            interfaceLocale={interfaceLocale}
            contentLocale={fallback.contentLocale}
          />
        </section>
      )}
    </>
  )
}

function HitList({
  hits,
  interfaceLocale,
  contentLocale,
}: {
  hits: DocSearchHit[]
  interfaceLocale: Locale
  contentLocale: ContentLocale
}): React.JSX.Element {
  const { t } = useTranslations('frontend')
  const edition = docsHitEdition(contentLocale, interfaceLocale)
  return (
    <ul className="not-prose flex flex-col gap-6">
      {hits.map((hit) => (
        <li key={hit.id}>
          {hit.trail.length > 0 && (
            <p className="mb-0.5 text-sm text-gray-500 dark:text-gray-400">
              {hit.trail.join(' › ')}
            </p>
          )}
          {/* Titles and snippets are in the searched language, which can differ
              from the page's, and the link opens that same edition. */}
          <Link
            to="/$lng/docs/$"
            params={{ ...lngParam(edition.lng), _splat: hit.chain.join('/') }}
            search={edition.search}
            className="text-[1.3rem] hover:underline"
            lang={contentLocale}
            hrefLang={contentLocale}
          >
            {hit.title}
          </Link>
          {edition.labelled && (
            <p className="mb-0 mt-0.5 text-sm text-gray-500 dark:text-gray-400">
              {t('docsSearchOpenEdition', { language: contentLocaleLabels[contentLocale] })}
            </p>
          )}
          {hit.snippet != null && (
            <p className="muted mt-1 text-gray-500 dark:text-gray-300" lang={contentLocale}>
              <Highlighted snippet={hit.snippet} />
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Render a provider snippet safely: split on the portable `<mark>…</mark>`
 * markers and render React `<mark>` elements, so the surrounding snippet text
 * is escaped by React (never injected as raw HTML).
 */
function Highlighted({ snippet }: { snippet: string }): React.JSX.Element {
  const parts = snippet.split(/(<mark>.*?<\/mark>)/g)
  return (
    <>
      {parts.map((part, i) => {
        const match = /^<mark>(.*?)<\/mark>$/.exec(part)
        if (match != null) {
          // biome-ignore lint/suspicious/noArrayIndexKey: positional split, stable per render
          return <mark key={i}>{match[1]}</mark>
        }
        // biome-ignore lint/suspicious/noArrayIndexKey: positional split, stable per render
        return <span key={i}>{part}</span>
      })}
    </>
  )
}
