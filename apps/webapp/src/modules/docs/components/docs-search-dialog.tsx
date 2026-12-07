'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The docs search modal: an entry point, not a results surface. It holds the
 * query, a "Search in" language choice when there is one, and a Search button
 * for touch readers. Submitting loads the results page (`/<lng>/docs?q=…`) and
 * closes the modal. There are no as-you-type results: the search runs once, on
 * the results page, so the modal does not pretend otherwise.
 *
 * Mounted only in the docs layout, which is what scopes ⌘K / Ctrl+K to
 * `/docs`. Its open state lives in `DocsProvider`, so the app bar can open it.
 */

import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useRouterState, useSearch } from '@tanstack/react-router'

import { Button, Input, InputAdornment, Modal, SearchIcon, Select } from '@byline/ui/react'
import cx from 'clsx'

import { useTranslations } from '@/i18n/client/translations-provider'
import { lngParam, useLocale } from '@/i18n/hooks/use-locale-navigation'
import { type ContentLocale, contentLocaleLabels } from '@/i18n/i18n-config'
import {
  buildDocsRouteSearch,
  docsSearchContentLocale,
  docsSearchLocaleOptions,
  parseDocsRouteSearch,
} from '../search-params'
import { isDocsSearchShortcut } from '../search-shortcut'
import { useDocsMenu } from './docs-provider.js'
import styles from './docs-search-dialog.module.css'

/** The app-bar button, the fallback focus target when the opener is hidden. */
export const DOCS_SEARCH_APP_BAR_OPENER = '[data-docs-search-opener="app-bar"]'

/**
 * Where focus goes when the modal closes without navigating: the button that
 * opened it, unless that button sits in a closed docs drawer. The closed drawer
 * clips its contents (width 0, overflow hidden) without hiding them, so a
 * visibility check would still pass; the drawer state is what says the button
 * is out of sight. Anything else falls back to the app-bar button.
 */
function focusTargetOnClose(opener: HTMLElement | null, drawerOpen: boolean): HTMLElement | null {
  const fallback = document.querySelector<HTMLElement>(DOCS_SEARCH_APP_BAR_OPENER)
  if (opener == null || !opener.isConnected || opener === document.body) return fallback
  if (opener.getClientRects().length === 0) return fallback
  const inClosedDrawer = !drawerOpen && opener.closest('#docs-menu') != null
  return inClosedDrawer ? fallback : opener
}

export function DocsSearchDialog(): React.JSX.Element {
  const navigate = useNavigate()
  const { t } = useTranslations('frontend')
  const { searchOpen, openSearch, closeSearch, searchOpener, drawerOpen } = useDocsMenu()
  const href = useRouterState({ select: (state) => state.location.href })

  // The path locale, not the interface locale: on a content-only route such as
  // `/th-TH/docs` the interface is English, and the search params below are
  // computed relative to the path.
  const routeLocale = useLocale()
  const current = parseDocsRouteSearch(useSearch({ strict: false }) as Record<string, unknown>)
  const urlQuery = current.q?.trim() ?? ''
  const urlLocale = docsSearchContentLocale(routeLocale, current.contentLocale)

  const [query, setQuery] = useState(urlQuery)
  const [locale, setLocale] = useState<ContentLocale>(urlLocale)
  // The language the URL had when this opening began. The options derive from
  // it, not from the draft choice, so picking English and then French again is
  // always possible before submitting.
  const [scope, setScope] = useState<ContentLocale>(urlLocale)
  const inputRef = useRef<HTMLInputElement | null>(null)
  // The page the modal opened on. Closing after the location has changed (a
  // submit, Back, Forward) leaves focus to the new page.
  const openedAt = useRef(href)

  // ⌘K / Ctrl+K. `preventDefault` because Firefox binds Ctrl+K to its own
  // web search. Opening while already open changes nothing.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isDocsSearchShortcut(event)) return
      event.preventDefault()
      if (!searchOpen) openSearch()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [searchOpen, openSearch])

  // Every open starts from the URL: the active query and language on the
  // results page, an empty query and the route's language anywhere else. A
  // search abandoned earlier never resurfaces on a document page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reinitialise on open only
  useEffect(() => {
    if (!searchOpen) return
    openedAt.current = href
    setQuery(urlQuery)
    setLocale(urlLocale)
    setScope(urlLocale)
    const frame = requestAnimationFrame(() => inputRef.current?.select())
    return () => cancelAnimationFrame(frame)
  }, [searchOpen])

  // Return focus on a close that stays on the same page (Escape, the overlay).
  // Runs a frame after close so it lands after Base UI's own focus restoration,
  // which would otherwise pick the opener even when it is clipped.
  const wasOpen = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: act on open/close transitions only
  useEffect(() => {
    if (searchOpen) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    if (href !== openedAt.current) return
    const frame = requestAnimationFrame(() => {
      focusTargetOnClose(searchOpener.current, drawerOpen)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [searchOpen])

  const options = docsSearchLocaleOptions(routeLocale, scope)

  const onSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const search = buildDocsRouteSearch(query, locale, routeLocale)
    if (search.q == null) {
      inputRef.current?.focus()
      return
    }
    closeSearch()
    navigate({ to: '/$lng/docs', params: lngParam(routeLocale), search })
  }

  return (
    <Modal
      isOpen={searchOpen}
      onDismiss={closeSearch}
      closeOnOverlayClick
      ariaLabel={t('docsSearchPlaceholder')}
    >
      <Modal.Container className={cx('byline-docs-search-dialog', styles.dialog)}>
        <search>
          <form className={cx('byline-docs-search-form', styles.form)} onSubmit={onSubmit}>
            <Input
              ref={inputRef}
              id="docs-search-q"
              name="q"
              type="search"
              inputSize="lg"
              placeHolder={t('docsSearchPlaceholder')}
              aria-label={t('docsSearchPlaceholder')}
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              startAdornment={
                <InputAdornment position="start" aria-hidden="true">
                  <SearchIcon width="18px" height="18px" />
                </InputAdornment>
              }
            />
            <div className={cx('byline-docs-search-footer', styles.footer)}>
              {options.length > 1 ? (
                <div
                  className={cx(
                    'byline-docs-search-language text-gray-600 dark:text-gray-300',
                    styles.language
                  )}
                >
                  <span className="whitespace-nowrap">{t('docsSearchIn')}</span>
                  <Select<ContentLocale>
                    ariaLabel={t('docsSearchLanguage')}
                    variant="text"
                    size="sm"
                    value={locale}
                    items={options.map((option) => ({
                      value: option,
                      label: contentLocaleLabels[option],
                    }))}
                    // Changes the field only: nothing runs until the reader submits.
                    onValueChange={(value) => {
                      if (value != null) setLocale(value)
                    }}
                  />
                </div>
              ) : null}
              <Button
                type="submit"
                size="sm"
                className={cx('byline-docs-search-submit', styles.submit)}
              >
                {t('docsSearchSubmit')}
              </Button>
            </div>
          </form>
        </search>
      </Modal.Container>
    </Modal>
  )
}
