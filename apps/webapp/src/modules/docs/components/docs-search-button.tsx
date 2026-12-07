'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Buttons that open the docs search modal (`DocsSearchDialog`).
 *
 *   - `field`: full width in the drawer header, drawn like the search input it
 *     replaces and showing the active query. Its height keeps the breadcrumb,
 *     the drawer and the "On this Page" rail aligned (see `docs/route.tsx`).
 *   - `icon`: in the app bar on docs paths, so search is reachable with the
 *     drawer closed and on phones.
 */

import type React from 'react'
import { useEffect, useState } from 'react'
import { useSearch } from '@tanstack/react-router'

import { IconButton, SearchIcon, Tooltip } from '@byline/ui/react'
import cx from 'clsx'

import { useTranslations } from '@/i18n/client/translations-provider'
import { parseDocsRouteSearch } from '../search-params'
import { docsSearchShortcutLabel } from '../search-shortcut'
import { useDocsMenu } from './docs-provider.js'
import styles from './docs-search-button.module.css'

/** Both modifiers work on every platform; see `search-shortcut.ts`. */
const KEY_SHORTCUTS = 'Meta+K Control+K'

/**
 * The platform's shortcut, or null until mounted: the platform is unknown
 * during server rendering, and guessing would mismatch on hydration.
 */
function useShortcutLabel(): string | null {
  const [label, setLabel] = useState<string | null>(null)
  useEffect(() => setLabel(docsSearchShortcutLabel(navigator.platform)), [])
  return label
}

export function DocsSearchButton({ variant }: { variant: 'field' | 'icon' }): React.JSX.Element {
  const { t } = useTranslations('frontend')
  const { openSearch, searchOpen } = useDocsMenu()
  const shortcut = useShortcutLabel()
  const query =
    parseDocsRouteSearch(useSearch({ strict: false }) as Record<string, unknown>).q?.trim() ?? ''
  const label = t('docsSearchPlaceholder')

  if (variant === 'icon') {
    return (
      <Tooltip
        text={shortcut != null ? `${label} (${shortcut})` : label}
        side="bottom"
        sideOffset={8}
      >
        <IconButton
          type="button"
          className={cx('byline-docs-search-icon-button', styles.iconButton)}
          variant="text"
          intent="noeffect"
          square={true}
          size="sm"
          onClick={(event) => openSearch(event.currentTarget)}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={searchOpen}
          aria-keyshortcuts={KEY_SHORTCUTS}
          data-docs-search-opener="app-bar"
        >
          <SearchIcon width="20px" height="20px" />
        </IconButton>
      </Tooltip>
    )
  }

  return (
    <button
      type="button"
      className={cx('byline-docs-search-field', styles.field)}
      onClick={(event) => openSearch(event.currentTarget)}
      aria-label={query.length > 0 ? `${label}: ${query}` : label}
      aria-haspopup="dialog"
      aria-expanded={searchOpen}
      aria-keyshortcuts={KEY_SHORTCUTS}
    >
      <span className={cx('byline-docs-search-field-icon', styles.fieldIcon)} aria-hidden="true">
        <SearchIcon width="16px" height="16px" />
      </span>
      <span
        className={cx('byline-docs-search-field-text', styles.fieldText, {
          [styles.fieldPlaceholder]: query.length === 0,
        })}
      >
        {query.length > 0 ? query : label}
      </span>
      {shortcut != null && (
        <kbd className={cx('byline-docs-search-field-kbd', styles.kbd)}>{shortcut}</kbd>
      )}
    </button>
  )
}
