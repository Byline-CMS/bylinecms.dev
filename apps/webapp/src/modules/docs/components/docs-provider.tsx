'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type React from 'react'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'

import { useMediaQuery } from '@/hooks/use-media-query'

interface DocsMenuContextType {
  mobile: boolean
  drawerOpen: boolean
  toggleDrawer: () => void
  closeDrawer: () => void
  /**
   * The docs search modal. Its state lives here, not in the docs layout,
   * because the app bar (outside that layout) has a button that opens it. The
   * modal itself, and its keyboard shortcut, mount only in the docs layout.
   */
  searchOpen: boolean
  /**
   * Open the modal. Pass the button that was pressed: a tap need not focus it,
   * so `document.activeElement` is only the fallback (the keyboard shortcut).
   */
  openSearch: (opener?: HTMLElement | null) => void
  closeSearch: () => void
  /** The element focused when the modal opened, to return focus to on close. */
  searchOpener: React.RefObject<HTMLElement | null>
}

const DocsMenuContext = createContext<DocsMenuContextType | undefined>(undefined)

interface DocsProviderProps {
  children: React.ReactNode
}

export function DocsProvider({ children }: DocsProviderProps): React.JSX.Element {
  // Mobile-first: assume mobile until the media query resolves so the drawer
  // doesn't flash open before closing on small screens.
  const mobile = useMediaQuery('(max-width: 800px)') ?? true
  const [drawerOpen, setDrawerState] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchOpener = useRef<HTMLElement | null>(null)

  // Any history navigation closes the modal. This provider outlives the docs
  // layout that renders the modal, so without this a dialog left open while
  // going Back to a non-docs page would reappear on Forward, holding a draft
  // for a page the reader has since left.
  const href = useRouterState({ select: (state) => state.location.href })
  // biome-ignore lint/correctness/useExhaustiveDependencies: close on every location change
  useEffect(() => {
    setSearchOpen(false)
  }, [href])

  useEffect(() => {
    setDrawerState(!mobile)
  }, [mobile])

  const contextValue = useMemo<DocsMenuContextType>(() => {
    const toggleDrawer = (): void => {
      setDrawerState((prev) => !prev)
    }

    const closeDrawer = (): void => {
      if (mobile === true) {
        setDrawerState(false)
      }
    }

    const openSearch = (opener?: HTMLElement | null): void => {
      const active = opener ?? document.activeElement
      searchOpener.current = active instanceof HTMLElement ? active : null
      // On mobile the drawer is an overlay that would sit under the modal.
      closeDrawer()
      setSearchOpen(true)
    }

    const closeSearch = (): void => {
      setSearchOpen(false)
    }

    return {
      mobile,
      drawerOpen,
      toggleDrawer,
      closeDrawer,
      searchOpen,
      openSearch,
      closeSearch,
      searchOpener,
    }
  }, [mobile, drawerOpen, searchOpen])

  return <DocsMenuContext.Provider value={contextValue}>{children}</DocsMenuContext.Provider>
}

export function useDocsMenu(): DocsMenuContextType {
  const context = useContext(DocsMenuContext)
  if (context === undefined) {
    throw new Error('useDocsMenu must be used within a DocsProvider')
  }
  return context
}
