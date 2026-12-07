import { describe, expect, it } from 'vitest'

import { negotiateLocaleRedirect } from './server-locale-redirect.js'

const req = (path: string, headers: Record<string, string> = {}): Request =>
  new Request(`https://bylinecms.dev${path}`, { headers })

describe('negotiateLocaleRedirect', () => {
  it('negotiates a bare docs path from the cookie', () => {
    const res = negotiateLocaleRedirect(req('/docs/getting-started', { cookie: 'lng=fr' }))
    expect(res?.status).toBe(302)
    expect(res?.headers.get('location')).toBe('https://bylinecms.dev/fr/docs/getting-started')
  })

  it('serves the explicit default edition without negotiating', () => {
    expect(
      negotiateLocaleRedirect(req('/docs/getting-started?contentLocale=en', { cookie: 'lng=fr' }))
    ).toBeNull()
    expect(
      negotiateLocaleRedirect(
        req('/docs/getting-started?contentLocale=en', { 'accept-language': 'fr-FR,fr;q=0.9' })
      )
    ).toBeNull()
  })

  it('still negotiates for any other contentLocale value', () => {
    expect(
      negotiateLocaleRedirect(req('/docs/x?contentLocale=de', { cookie: 'lng=fr' }))?.status
    ).toBe(302)
    expect(
      negotiateLocaleRedirect(req('/docs/x?contentLocale=xx', { cookie: 'lng=fr' }))?.status
    ).toBe(302)
  })

  it('still canonicalises an explicit /en prefix, keeping the query', () => {
    const res = negotiateLocaleRedirect(req('/en/docs/x?contentLocale=en', { cookie: 'lng=fr' }))
    expect(res?.status).toBe(301)
    expect(res?.headers.get('location')).toBe('https://bylinecms.dev/docs/x?contentLocale=en')
  })
})
