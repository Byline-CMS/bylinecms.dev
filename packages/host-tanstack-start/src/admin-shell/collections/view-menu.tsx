/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'

import {
  beginActionRestore,
  documentActionMarker,
  FormAssistantOpener,
  noteActionLaunch,
  useEditorViewState,
} from '@byline/admin/react'
import type { CollectionAdminConfig, PreviewDocument } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import { Button, HistoryIcon, IconButton, Label, Select, Tooltip } from '@byline/ui/react'
import cx from 'clsx'

import { getAdminRoutePath } from '../../routes/admin-path.js'
import { useNavigate } from '../chrome/loose-router.js'
import { PreviewLink } from './preview-link.js'
import styles from './view-menu.module.css'

export type ViewMenuPaths = 'edit' | 'history' | 'api'

export interface ContentLocaleOption {
  code: string
  label: string
}

/**
 * Shared mini-navigation bar for document-level views (Edit, History, API).
 * Renders a locale selector, the History icon button, Edit button, and API
 * button with appropriate variant styling based on the currently active view.
 * Changing the locale triggers a navigate to the current view's route so the
 * loader re-fetches with the new locale — all three views react automatically.
 *
 * On the API route, an additional Depth selector appears — it drives the
 * `populateDocuments` call inside the api loader and lets editors see
 * what a client library `find({ populate: true, depth: N })` call would
 * return. Capped at 3 in the UI to avoid runaway fan-out.
 *
 * `contentLocales` and `defaultContentLocale` are passed in from the host
 * route shell (which reads them from the host's i18n config) so this
 * component stays free of host-specific imports.
 */
export const ViewMenu = ({
  collection,
  documentId,
  activeView,
  locale,
  depth,
  contentLocales,
  defaultContentLocale,
  adminConfig,
  doc,
  dataActions,
}: {
  /** Collection path (e.g. "docs", "news"). */
  collection: string
  /** The document ID to navigate to. */
  documentId: string
  /** Which view is currently active — used to style the active button. */
  activeView?: ViewMenuPaths
  /** Current content locale. undefined means "All" (full multi-locale shape). */
  locale?: string
  /** Populate depth (api route only). undefined → 0 (no populate). */
  depth?: number
  /** Content locales the host advertises in language switchers. */
  contentLocales: ReadonlyArray<ContentLocaleOption>
  /** Fallback content locale used when the URL has none. */
  defaultContentLocale: string
  /**
   * Admin config for the collection. When present and `adminConfig.preview`
   * is configured (or the default URL convention applies), a `<PreviewLink>`
   * external-link icon is rendered next to the History button.
   */
  adminConfig?: CollectionAdminConfig
  /**
   * The currently-loaded document. Required for the preview link's
   * URL resolution; omit this prop to suppress the preview affordance
   * entirely (e.g. on the create route, where no doc exists yet).
   */
  doc?: PreviewDocument
  /**
   * Controls that act on the data selected by the locale and depth controls
   * (the API view's Copy / Download JSON). Rendered first, in the same group
   * as those controls, so they wrap together ahead of the view navigation.
   */
  dataActions?: ReactNode
}) => {
  const navigate = useNavigate()
  const { t } = useTranslation('byline-admin')
  // The edit form's visit store; `null` on the history and API views.
  const viewState = useEditorViewState()
  const localeRef = useRef<HTMLSpanElement>(null)

  // Edit view must never use 'all' locale — strip it from the URL and fall
  // back to the default locale if it somehow arrives via navigation.
  useEffect(() => {
    if (activeView === 'edit' && locale === 'all') {
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection, id: documentId },
        search: (prev: Record<string, unknown>) => ({
          ...prev,
          locale: defaultContentLocale,
        }),
      })
    }
  }, [activeView, locale, collection, documentId, defaultContentLocale, navigate])

  const handleLocaleChange = (value: string | null) => {
    if (value == null) return
    // Always put locale explicitly in the URL — 'all' is stored as 'all',
    // never as undefined, so the loader knows the intent unambiguously.
    const search = (prev: Record<string, unknown>) => ({ ...prev, locale: value })
    if (activeView === 'api') {
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id', 'api'),
        params: { collection, id: documentId },
        search: search as never,
      })
    } else if (activeView === 'history') {
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id', 'history'),
        params: { collection, id: documentId },
        search: search as never,
      })
    } else {
      // Recorded before navigating, without clearing anything: the new
      // locale's form consumes it, and Stay on the unsaved-changes prompt
      // discards it.
      // The listbox hands focus back to the selector's trigger as it closes.
      const trigger = localeRef.current?.querySelector('[aria-haspopup], button, select')
      if (viewState && trigger) noteActionLaunch(viewState, trigger)
      beginActionRestore(viewState, {
        role: 'action:locale',
        fromLocale: locale ?? defaultContentLocale,
      }).record({ toLocale: value })
      navigate({
        to: getAdminRoutePath('collections', '$collection', '$id'),
        params: { collection, id: documentId },
        search: search as never,
        resetScroll: false,
      })
    }
  }

  const handleDepthChange = (value: string | null) => {
    if (value == null || activeView !== 'api') return
    const n = Number.parseInt(value, 10)
    const nextDepth = Number.isFinite(n) ? Math.max(0, Math.min(3, n)) : 0
    navigate({
      to: getAdminRoutePath('collections', '$collection', '$id', 'api'),
      params: { collection, id: documentId },
      // Store 0 as undefined so the URL stays clean when the user picks
      // "no populate" — avoids `?depth=0` in bookmarks / share links.
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        depth: nextDepth === 0 ? undefined : nextDepth,
      })) as never,
    })
  }

  return (
    <div className={cx('byline-view-menu', styles.root)}>
      <div className={cx('byline-view-menu-data', styles.group)}>
        {dataActions}
        <Label
          className={cx('muted byline-view-menu-label', styles.label)}
          id="contentLocaleLabel"
          htmlFor="contentLocale"
          label={t('collections.viewMenu.contentLocaleLabel')}
        />
        {/* `display: contents` keeps the select a direct item of the flex group. */}
        <span
          ref={localeRef}
          style={{ display: 'contents' }}
          {...documentActionMarker('action:locale')}
        >
          <Select<string>
            name="contentLocale"
            id="contentLocale"
            className={cx('byline-view-menu-locale-select', styles.localeSelect)}
            size="xs"
            variant="outlined"
            value={locale ?? defaultContentLocale}
            items={[
              ...(activeView !== 'edit'
                ? [{ value: 'all', label: t('collections.viewMenu.localeAll') }]
                : []),
              ...contentLocales.map((loc) => ({ value: loc.code, label: loc.label })),
            ]}
            onValueChange={handleLocaleChange}
          />
        </span>
        {activeView === 'api' && (
          <>
            <Label
              className={cx('muted byline-view-menu-label', styles.label)}
              id="populateDepthLabel"
              htmlFor="populateDepth"
              label={t('collections.viewMenu.depthLabel')}
            />
            <Select<string>
              name="populateDepth"
              id="populateDepth"
              className={cx('byline-view-menu-depth-select', styles.depthSelect)}
              size="xs"
              variant="outlined"
              value={String(depth ?? 0)}
              items={[
                { value: '0', label: '0' },
                { value: '1', label: '1' },
                { value: '2', label: '2' },
                { value: '3', label: '3' },
              ]}
              onValueChange={handleDepthChange}
            />
          </>
        )}
      </div>
      <div className={cx('byline-view-menu-nav', styles.group)}>
        {doc && (
          <PreviewLink
            collectionPath={collection}
            doc={doc}
            adminConfig={adminConfig}
            locale={locale}
            className={cx('byline-view-menu-icon-button', styles.iconButton)}
          />
        )}
        <Tooltip text={t('collections.breadcrumbs.history')} side="bottom" delay={0}>
          <IconButton
            className={cx('byline-view-menu-icon-button', styles.iconButton)}
            size="xs"
            variant={activeView === 'history' ? 'filled' : 'text'}
            aria-label={t('collections.breadcrumbs.history')}
            onClick={() =>
              navigate({
                to: getAdminRoutePath('collections', '$collection', '$id', 'history'),
                params: { collection, id: documentId },
                search: locale ? { locale } : {},
              })
            }
          >
            <HistoryIcon
              className={cx('byline-view-menu-icon-button-icon', styles.iconButtonIcon)}
            />
          </IconButton>
        </Tooltip>
        <Button
          size="xs"
          variant={activeView === 'edit' ? 'filled' : 'outlined'}
          className={cx('byline-view-menu-button', styles.button)}
          onClick={() =>
            navigate({
              to: getAdminRoutePath('collections', '$collection', '$id'),
              params: { collection, id: documentId },
              search: locale ? { locale } : {},
            })
          }
        >
          {t('common.actions.edit')}
        </Button>
        <Button
          size="xs"
          variant={activeView === 'api' ? 'filled' : 'outlined'}
          className={cx('byline-view-menu-button', styles.button)}
          onClick={() =>
            navigate({
              to: getAdminRoutePath('collections', '$collection', '$id', 'api'),
              params: { collection, id: documentId },
              search: locale ? { locale } : {},
            })
          }
        >
          {t('collections.viewMenu.apiButton')}
        </Button>
        {/* The registered form assistant's opener; nothing without one. Only
            the edit view has a form for it to work beside. */}
        {activeView === 'edit' && <FormAssistantOpener />}
      </div>
    </div>
  )
}
