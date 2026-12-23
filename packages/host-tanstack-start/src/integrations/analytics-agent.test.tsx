/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { act } from 'react'

import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  location: { href: '/en', publicHref: '/' } as { href: string; publicHref?: string },
}))
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: mocks.location }),
}))

import { ANALYTICS_NAVIGATION_EVENT } from '@byline/analytics-agent'

import { AnalyticsAgent } from './analytics-agent.js'

let root: Root
let container: HTMLDivElement
const navigations: unknown[] = []
const listener = (event: Event) => navigations.push((event as CustomEvent).detail)

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  navigations.length = 0
  document.addEventListener(ANALYTICS_NAVIGATION_EVENT, listener)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.removeEventListener(ANALYTICS_NAVIGATION_EVENT, listener)
  vi.unstubAllGlobals()
})

function render() {
  act(() => root.render(<AnalyticsAgent endpoint="/telemetry/events" />))
}

describe('AnalyticsAgent navigation bridge', () => {
  it('reports the public URL, not the rewritten internal href', () => {
    mocks.location = { href: '/en', publicHref: '/' }
    render()
    expect(navigations).toEqual([])

    mocks.location = { href: '/en/blog', publicHref: '/blog' }
    render()
    mocks.location = { href: '/th/blog', publicHref: '/th/blog' }
    render()
    expect(navigations).toEqual(['/blog', '/th/blog'])
  })

  it('falls back to href when the router does not provide publicHref', () => {
    mocks.location = { href: '/about' }
    render()
    mocks.location = { href: '/contact' }
    render()
    expect(navigations).toEqual(['/contact'])
  })
})

describe('AnalyticsAgent script', () => {
  const headScripts = () => [...document.head.querySelectorAll('script[data-endpoint]')]

  it('adds the script to the document itself when mounted on the client', () => {
    act(() =>
      root.render(
        <AnalyticsAgent endpoint="/telemetry/events" ignoredPathPrefixes={['/admin', '/api']} />
      )
    )

    // React does not create the element: a script it creates never runs.
    expect(container.querySelector('script')).toBeNull()
    const [script] = headScripts() as HTMLScriptElement[]
    expect(headScripts()).toHaveLength(1)
    expect(script?.getAttribute('src')).toBe('/b.js')
    expect(script?.defer).toBe(true)
    expect(script?.dataset.endpoint).toBe('/telemetry/events')
    expect(script?.dataset.ignorePrefixes).toBe('/admin,/api')

    act(() => root.render(null))
    expect(headScripts()).toHaveLength(0)
  })

  it('leaves a server-rendered script to the parser', () => {
    const html = renderToString(<AnalyticsAgent endpoint="/telemetry/events" />)
    expect(html).toContain('<script defer="" src="/b.js" data-endpoint="/telemetry/events">')

    const host = document.createElement('div')
    host.innerHTML = html
    document.body.appendChild(host)
    let hydrated: Root | undefined
    act(() => {
      hydrated = hydrateRoot(host, <AnalyticsAgent endpoint="/telemetry/events" />)
    })

    expect(host.querySelectorAll('script')).toHaveLength(1)
    expect(headScripts()).toHaveLength(0)
    act(() => hydrated?.unmount())
    host.remove()
  })
})
