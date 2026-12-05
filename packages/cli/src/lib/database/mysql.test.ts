import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  assertSupportedMySqlVersion,
  connectionOptions,
  MYSQL_MINIMUM_VERSION,
  mysqlAccountSql,
  mysqlProvisionStatements,
} from './mysql.js'

describe('MySQL version support', () => {
  it.each(['8.0.16', '8.4.0', '9.7.1', '8.0.35-0ubuntu0.22.04.1'])('accepts %s', (version) => {
    expect(() => assertSupportedMySqlVersion(version)).not.toThrow()
  })

  it.each(['8.0.15', '8.0.0', '5.7.44'])(
    'rejects old MySQL %s against the numeric floor',
    (version) => {
      expect(() => assertSupportedMySqlVersion(version)).toThrow(
        /@byline\/cli requires MySQL 8\.0\.16/
      )
    }
  )

  it.each(['11.4.2-MariaDB', '5.5.5-10.11.2-MariaDB'])(
    'rejects MariaDB %s explicitly',
    (version) => {
      expect(() => assertSupportedMySqlVersion(version)).toThrow(/MariaDB is not supported/)
    }
  )

  it.each([undefined, '', 'not-a-version'])('rejects malformed result %j clearly', (version) => {
    expect(() => assertSupportedMySqlVersion(version)).toThrow(/@byline\/cli/)
  })

  it('pins the CLI floor to the adapter boot check', () => {
    const adapterCheck = readFileSync(
      fileURLToPath(new URL('../../../../db-mysql/src/lib/boot-check.ts', import.meta.url)),
      'utf8'
    )
    const match = adapterCheck.match(/const MIN = \{ major: (\d+), minor: (\d+), patch: (\d+) \}/)
    expect(match, 'db-mysql minimum-version declaration changed shape').not.toBeNull()
    expect(match?.slice(1).map(Number)).toEqual([
      MYSQL_MINIMUM_VERSION.major,
      MYSQL_MINIMUM_VERSION.minor,
      MYSQL_MINIMUM_VERSION.patch,
    ])
  })
})

describe('MySQL SQL escaping', () => {
  it('escapes account names as values rather than identifiers', () => {
    expect(mysqlAccountSql("editor'ops")).toBe("'editor\\'ops'@'%'")
  })

  it('escapes identifiers and hostile passwords in provisioning statements', () => {
    const statements = mysqlProvisionStatements({
      database: 'byline`content',
      user: "editor'ops",
      password: "p@ss'word\\end",
      createDatabase: true,
    })

    expect(statements).toContain("ALTER USER 'editor\\'ops'@'%' IDENTIFIED BY 'p@ss\\'word\\\\end'")
    expect(statements).toContain(
      'CREATE DATABASE `byline``content` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'
    )
    expect(statements).toContain(
      "GRANT ALL PRIVILEGES ON `byline``content`.* TO 'editor\\'ops'@'%'"
    )
  })
})

describe('MySQL administrator connection options', () => {
  it('passes key retrieval and a bare IPv6 host to the driver', () => {
    expect(
      connectionOptions('mysql://root:test@[::1]:3306/mysql?allowPublicKeyRetrieval=true')
    ).toMatchObject({ host: '::1', port: 3306, allowPublicKeyRetrieval: true })
  })

  it('leaves key retrieval off by default', () => {
    expect(connectionOptions('mysql://root:test@127.0.0.1:3306/mysql')).not.toHaveProperty(
      'allowPublicKeyRetrieval'
    )
  })

  it('refuses key retrieval combined with TLS options', () => {
    expect(() =>
      connectionOptions(
        'mysql://root:test@db.example.test:3306/mysql?allowPublicKeyRetrieval=true&ssl=%7B%7D'
      )
    ).toThrow('refuses this URL')
  })
})
