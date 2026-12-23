'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type React from 'react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useRouterState } from '@tanstack/react-router'

import { ANALYTICS_NAVIGATION_EVENT, ANALYTICS_STOP_EVENT } from '@byline/analytics-agent'

let pendingStopTimer: number | undefined

export interface AnalyticsAgentProps {
  /** Application-owned same-origin route that receives browser events. */
  endpoint: string
  src?: string
  cdnHosts?: readonly string[]
  downloadExtensions?: readonly string[]
  ignoredPathPrefixes?: readonly string[]
  countSearchChanges?: boolean
  countHashChanges?: boolean
}

/** Render the standalone script and bridge only committed router locations into it. */
const subscribeToNothing = (): (() => void) => () => {}

export function AnalyticsAgent({
  endpoint,
  src = '/b.js',
  cdnHosts,
  downloadExtensions,
  ignoredPathPrefixes,
  countSearchChanges = false,
  countHashChanges = false,
}: AnalyticsAgentProps): React.JSX.Element {
  // A browser runs a script the HTML parser inserts and never one that React
  // creates on the client. So the element is rendered only where the parser
  // will see it — on the server, and again while hydrating that markup — and a
  // component mounted later (after consent is granted, for instance) adds the
  // script to the document itself. The first render decides, and the answer
  // is kept for the life of the component.
  const fromServer = useSyncExternalStore(
    subscribeToNothing,
    () => false,
    () => true
  )
  const [parserRunsScript] = useState(fromServer)

  const cdnHostsAttribute = boundedAttribute(cdnHosts)
  const downloadExtensionsAttribute = boundedAttribute(downloadExtensions)
  const ignorePrefixesAttribute = boundedAttribute(ignoredPathPrefixes)

  useEffect(() => {
    if (parserRunsScript) return
    const script = document.createElement('script')
    script.defer = true
    script.src = src
    script.dataset.endpoint = endpoint
    if (cdnHostsAttribute != null) script.dataset.cdnHosts = cdnHostsAttribute
    if (downloadExtensionsAttribute != null) {
      script.dataset.downloadExtensions = downloadExtensionsAttribute
    }
    if (ignorePrefixesAttribute != null) script.dataset.ignorePrefixes = ignorePrefixesAttribute
    if (countSearchChanges) script.dataset.countSearch = 'true'
    if (countHashChanges) script.dataset.countHash = 'true'
    document.head.appendChild(script)
    return () => script.remove()
  }, [
    parserRunsScript,
    src,
    endpoint,
    cdnHostsAttribute,
    downloadExtensionsAttribute,
    ignorePrefixesAttribute,
    countSearchChanges,
    countHashChanges,
  ])

  return (
    <>
      {parserRunsScript ? (
        <script
          defer
          src={src}
          data-endpoint={endpoint}
          data-cdn-hosts={cdnHostsAttribute}
          data-download-extensions={downloadExtensionsAttribute}
          data-ignore-prefixes={ignorePrefixesAttribute}
          data-count-search={countSearchChanges ? 'true' : undefined}
          data-count-hash={countHashChanges ? 'true' : undefined}
        />
      ) : null}
      <AnalyticsNavigationBridge />
    </>
  )
}

function AnalyticsNavigationBridge(): null {
  // Report the URL the visitor sees. With a router `rewrite` (for example a
  // hidden default-locale prefix), `href` is the internal path (`/en/blog`),
  // while `publicHref` is the public one (`/blog`) that a full page load records.
  const href = useRouterState({
    select: (state) => state.location.publicHref ?? state.location.href,
  })
  const previousHref = useRef<string | undefined>(undefined)

  useEffect(() => {
    const previous = previousHref.current
    previousHref.current = href
    if (previous == null || previous === href) return
    document.dispatchEvent(new CustomEvent(ANALYTICS_NAVIGATION_EVENT, { detail: href }))
  }, [href])

  useEffect(() => {
    if (pendingStopTimer !== undefined) {
      window.clearTimeout(pendingStopTimer)
      pendingStopTimer = undefined
    }

    return () => {
      // React Strict Mode immediately re-runs this effect after its simulated
      // cleanup. Deferring the stop lets that setup cancel it, while a real
      // consent-driven unmount leaves the timer in place.
      pendingStopTimer = window.setTimeout(() => {
        pendingStopTimer = undefined
        document.dispatchEvent(new Event(ANALYTICS_STOP_EVENT))
      }, 0)
    }
  }, [])

  return null
}

function boundedAttribute(values: readonly string[] | undefined): string | undefined {
  if (values == null || values.length === 0) return undefined
  return values.slice(0, 64).join(',').slice(0, 2_048)
}
