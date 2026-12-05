import { describe, expect, it } from 'vitest'

import { buildDbUrl, defaultDbPort, parseDbUrl, withDbDatabase } from './urls.js'

describe.each([
  ['postgres', 'postgresql', 5432],
  ['mysql', 'mysql', 3306],
] as const)('%s database URLs', (adapter, protocol, defaultPort) => {
  it('round-trips encoded credentials and database names', () => {
    const parts = {
      host: 'db.example.test',
      port: defaultPort,
      user: "by/line'editor",
      password: 'p@ss/#% word',
      database: 'byline content',
    }
    const rendered = buildDbUrl(adapter, parts)

    expect(rendered).toMatch(new RegExp(`^${protocol}://`))
    expect(rendered).not.toContain(parts.password)
    expect(parseDbUrl(rendered, adapter)).toEqual(parts)
  })

  it('uses the dialect default port and can replace the database', () => {
    const parsed = parseDbUrl(`${protocol}://root:secret@localhost/system`, adapter)
    expect(parsed.port).toBe(defaultPort)
    expect(defaultDbPort(adapter)).toBe(defaultPort)
    expect(withDbDatabase(parsed, 'byline')).toMatchObject({ database: 'byline' })
  })
})

it('rejects a connection URL for the wrong dialect', () => {
  expect(() => parseDbUrl('mysql://root:secret@localhost/mysql', 'postgres')).toThrow(
    'expected postgres connection URL'
  )
  expect(() => parseDbUrl('postgresql://root:secret@localhost/postgres', 'mysql')).toThrow(
    'expected mysql connection URL'
  )
})

describe('MySQL allowPublicKeyRetrieval', () => {
  const parts = {
    host: '127.0.0.1',
    port: 3306,
    user: 'byline',
    password: 'secret',
    database: 'byline_dev',
  }

  it('round-trips only an explicit true value', () => {
    const rendered = buildDbUrl('mysql', { ...parts, allowPublicKeyRetrieval: true })
    expect(rendered).toBe(
      'mysql://byline:secret@127.0.0.1:3306/byline_dev?allowPublicKeyRetrieval=true'
    )
    expect(parseDbUrl(rendered, 'mysql')).toEqual({ ...parts, allowPublicKeyRetrieval: true })
    expect(
      parseDbUrl(
        'mysql://byline:secret@127.0.0.1:3306/byline_dev?allowPublicKeyRetrieval=1',
        'mysql'
      )
    ).toEqual(parts)
  })

  it('ignores other query parameters when key retrieval is off', () => {
    expect(
      parseDbUrl('mysql://byline:secret@127.0.0.1:3306/byline_dev?charset=utf8mb4', 'mysql')
    ).toEqual(parts)
    expect(buildDbUrl('mysql', parts)).not.toContain('?')
  })

  it.each(['ssl=%7B%22ca%22%3A%22x%22%7D', 'sslmode=required', 'serverPublicKey=pinned'])(
    'refuses key retrieval combined with %s',
    (secured) => {
      expect(() =>
        parseDbUrl(
          `mysql://byline:secret@db.example.test:3306/byline_dev?allowPublicKeyRetrieval=true&${secured}`,
          'mysql'
        )
      ).toThrow('refuses this URL')
    }
  )

  it('is never read or written for PostgreSQL', () => {
    const pg = { ...parts, port: 5432 }
    expect(buildDbUrl('postgres', { ...pg, allowPublicKeyRetrieval: true })).not.toContain('?')
    expect(
      parseDbUrl(
        'postgresql://byline:secret@127.0.0.1:5432/byline_dev?allowPublicKeyRetrieval=true',
        'postgres'
      )
    ).toEqual(pg)
  })
})

it.each(['postgres', 'mysql'] as const)(
  'keeps the bracketed IPv6 host representation for %s',
  (adapter) => {
    const protocol = adapter === 'postgres' ? 'postgresql' : 'mysql'
    const parsed = parseDbUrl(`${protocol}://u:p@[::1]:1234/db`, adapter)
    expect(parsed.host).toBe('[::1]')
    expect(buildDbUrl(adapter, parsed)).toBe(`${protocol}://u:p@[::1]:1234/db`)
  }
)
