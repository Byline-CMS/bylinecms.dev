'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useEffect, useRef } from 'react'

import {
  beginActionRestore,
  documentActionMarker,
  FormAssistantOpener,
  noteActionLaunch,
  useEditorViewState,
} from '@byline/admin/react'
import type { SingletonAdminConfig, SingletonPreviewDocument } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import { Button, HistoryIcon, IconButton, Label, Select, Tooltip } from '@byline/ui/react'
import cx from 'clsx'

import { getAdminRoutePath } from '../../routes/admin-path.js'
import { useNavigate } from '../chrome/loose-router.js'
import collectionStyles from '../collections/view-menu.module.css'
import { SingletonPreviewLink } from './preview-link.js'
import type { ContentLocaleOption } from '../collections/view-menu.js'

export type SingletonViewMenuPath = 'edit' | 'history'

/** Id-less edit/history navigation; preview appears only for a mapped document. */
export function SingletonViewMenu({
  singleton,
  activeView,
  locale,
  contentLocales,
  defaultContentLocale,
  adminConfig,
  doc,
}: {
  singleton: string
  activeView: SingletonViewMenuPath
  locale?: string
  contentLocales: ReadonlyArray<ContentLocaleOption>
  defaultContentLocale: string
  adminConfig?: SingletonAdminConfig
  doc?: SingletonPreviewDocument
}) {
  const navigate = useNavigate()
  const { t } = useTranslation('byline-admin')
  // The edit form's visit store; `null` on the history view.
  const viewState = useEditorViewState()
  const localeRef = useRef<HTMLSpanElement>(null)

  // Edit always represents one concrete locale. Strip the history-only `all`
  // sentinel if a copied URL brings it back to the form.
  useEffect(() => {
    if (activeView === 'edit' && locale === 'all') {
      navigate({
        to: getAdminRoutePath('singletons', '$singleton'),
        params: { singleton },
        search: { locale: defaultContentLocale },
        replace: true,
      })
    }
  }, [activeView, locale, singleton, defaultContentLocale, navigate])

  const handleLocaleChange = (value: string | null) => {
    if (value == null) return
    if (activeView === 'history') {
      navigate({
        to: getAdminRoutePath('singletons', '$singleton', 'history'),
        params: { singleton },
        search: { locale: value },
      })
      return
    }
    // Recorded before navigating, without clearing anything: the new locale's
    // form consumes it, and Stay on the unsaved-changes prompt discards it.
    // The listbox hands focus back to the selector's trigger as it closes.
    const trigger = localeRef.current?.querySelector('[aria-haspopup], button, select')
    if (viewState && trigger) noteActionLaunch(viewState, trigger)
    beginActionRestore(viewState, {
      role: 'action:locale',
      fromLocale: locale ?? defaultContentLocale,
    }).record({ toLocale: value })
    navigate({
      to: getAdminRoutePath('singletons', '$singleton'),
      params: { singleton },
      search: { locale: value },
      resetScroll: false,
    })
  }

  return (
    <div className={cx('byline-view-menu', collectionStyles.root)}>
      <div className={cx('byline-view-menu-data', collectionStyles.group)}>
        <Label
          className={cx('muted byline-view-menu-label', collectionStyles.label)}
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
            className={cx('byline-view-menu-locale-select', collectionStyles.localeSelect)}
            size="xs"
            variant="outlined"
            value={locale ?? defaultContentLocale}
            items={[
              ...(activeView === 'history'
                ? [{ value: 'all', label: t('collections.viewMenu.localeAll') }]
                : []),
              ...contentLocales.map((entry) => ({ value: entry.code, label: entry.label })),
            ]}
            onValueChange={handleLocaleChange}
          />
        </span>
      </div>
      <div className={cx('byline-view-menu-nav', collectionStyles.group)}>
        {adminConfig?.preview != null && doc != null && (
          <SingletonPreviewLink
            doc={doc}
            adminConfig={adminConfig}
            locale={locale}
            className={cx('byline-view-menu-icon-button', collectionStyles.iconButton)}
          />
        )}
        <Tooltip text={t('collections.breadcrumbs.history')} side="bottom" delay={0}>
          <IconButton
            className={cx('byline-view-menu-icon-button', collectionStyles.iconButton)}
            size="xs"
            variant={activeView === 'history' ? 'filled' : 'text'}
            aria-label={t('collections.breadcrumbs.history')}
            onClick={() =>
              navigate({
                to: getAdminRoutePath('singletons', '$singleton', 'history'),
                params: { singleton },
                search: locale ? { locale } : {},
              })
            }
          >
            <HistoryIcon
              className={cx('byline-view-menu-icon-button-icon', collectionStyles.iconButtonIcon)}
            />
          </IconButton>
        </Tooltip>
        <Button
          size="xs"
          variant={activeView === 'edit' ? 'filled' : 'outlined'}
          className={cx('byline-view-menu-button', collectionStyles.button)}
          onClick={() =>
            navigate({
              to: getAdminRoutePath('singletons', '$singleton'),
              params: { singleton },
              search: locale ? { locale } : {},
            })
          }
        >
          {t('common.actions.edit')}
        </Button>
        {/* The registered form assistant's opener; nothing without one. */}
        {activeView === 'edit' && <FormAssistantOpener />}
      </div>
    </div>
  )
}
