import { describe, expect, it } from 'vitest'

import { applicationTransport } from './transport.js'

const target = { host: '127.0.0.1', port: 3306, user: 'byline', database: 'byline_dev' }
const adminOptIn = 'mysql://root:test@127.0.0.1:3306/mysql?allowPublicKeyRetrieval=true'

describe('applicationTransport', () => {
  it('defaults to no extra settings', () => {
    expect(applicationTransport('mysql', target, {})).toEqual({})
    expect(
      applicationTransport('mysql', target, { adminUrl: 'mysql://root:test@127.0.0.1:3306/mysql' })
    ).toEqual({})
  })

  it('inherits the administrator opt-in for the same loopback endpoint', () => {
    expect(applicationTransport('mysql', target, { adminUrl: adminOptIn })).toEqual({
      allowPublicKeyRetrieval: true,
      source: 'loopback-admin-url',
    })
    expect(
      applicationTransport(
        'mysql',
        { ...target, host: 'localhost' },
        { adminUrl: 'mysql://root:test@localhost/mysql?allowPublicKeyRetrieval=true' }
      )
    ).toMatchObject({ allowPublicKeyRetrieval: true })
    expect(
      applicationTransport(
        'mysql',
        { ...target, host: '::1' },
        { adminUrl: 'mysql://root:test@[::1]:3306/mysql?allowPublicKeyRetrieval=true' }
      )
    ).toMatchObject({ allowPublicKeyRetrieval: true })
  })

  it('never inherits the administrator opt-in for a remote endpoint', () => {
    expect(
      applicationTransport(
        'mysql',
        { ...target, host: 'db.example.test' },
        { adminUrl: 'mysql://root:test@db.example.test:3306/mysql?allowPublicKeyRetrieval=true' }
      )
    ).toEqual({})
  })

  it('does not inherit across loopback spellings or ports', () => {
    expect(
      applicationTransport('mysql', { ...target, host: 'localhost' }, { adminUrl: adminOptIn })
    ).toEqual({})
    expect(
      applicationTransport('mysql', { ...target, port: 3307 }, { adminUrl: adminOptIn })
    ).toEqual({})
  })

  it('honours an explicit application URL for the same target and role', () => {
    expect(
      applicationTransport(
        'mysql',
        { ...target, host: 'db.example.test' },
        {
          applicationUrl:
            'mysql://byline:pw@db.example.test:3306/byline_dev?allowPublicKeyRetrieval=true',
        }
      )
    ).toEqual({ allowPublicKeyRetrieval: true, source: 'application-url' })
  })

  it('lets a matching application URL without the flag override the administrator opt-in', () => {
    expect(
      applicationTransport('mysql', target, {
        adminUrl: adminOptIn,
        applicationUrl: 'mysql://byline:pw@127.0.0.1:3306/byline_dev',
      })
    ).toEqual({})
  })

  it('ignores an application URL for a different user or database', () => {
    const remote = { ...target, host: 'db.example.test' }
    for (const applicationUrl of [
      'mysql://other:pw@db.example.test:3306/byline_dev?allowPublicKeyRetrieval=true',
      'mysql://byline:pw@db.example.test:3306/other_db?allowPublicKeyRetrieval=true',
    ]) {
      expect(applicationTransport('mysql', remote, { applicationUrl })).toEqual({})
    }
  })

  it('never applies to PostgreSQL', () => {
    expect(
      applicationTransport(
        'postgres',
        { ...target, port: 5432 },
        {
          adminUrl:
            'postgresql://postgres:test@127.0.0.1:5432/postgres?allowPublicKeyRetrieval=true',
        }
      )
    ).toEqual({})
  })

  it('refuses rather than falling back when the explicit application URL is refused', () => {
    expect(() =>
      applicationTransport('mysql', target, {
        adminUrl: adminOptIn,
        applicationUrl:
          'mysql://byline:pw@127.0.0.1:3306/byline_dev?allowPublicKeyRetrieval=true&ssl=%7B%7D',
      })
    ).toThrow('refuses this URL')
  })

  it('refuses an administrator URL combining key retrieval with TLS options', () => {
    expect(() =>
      applicationTransport('mysql', target, {
        adminUrl: `${adminOptIn}&serverPublicKey=pinned`,
      })
    ).toThrow('refuses this URL')
  })

  it('reuses the setting recorded for the same target, and only that target', () => {
    const stored = { ...target, allowPublicKeyRetrieval: true as const }
    expect(applicationTransport('mysql', target, { stored })).toEqual({
      allowPublicKeyRetrieval: true,
      source: 'recorded',
    })
    expect(applicationTransport('mysql', { ...target, database: 'other' }, { stored })).toEqual({})
  })
})
