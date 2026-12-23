/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { createSuperAdminContext } from '@byline/auth'
import type { CollectionDefinition, IDbAdapter, ServerConfig } from '@byline/core'
import { describe, expect, it, vi } from 'vitest'

import { createBylineClient } from '../../src/index.js'
import { testAdapter } from '../fixtures/test-adapter.js'

const superAdmin = createSuperAdminContext({ id: 'test-super-admin' })

const posts: CollectionDefinition = {
  path: 'posts',
  labels: { singular: 'Post', plural: 'Posts' },
  fields: [{ name: 'title', type: 'text', label: 'Title' }],
}

function makeAdapter() {
  const findDocuments = vi.fn<IDbAdapter['queries']['documents']['findDocuments']>(async () => ({
    documents: [],
    total: 0,
  }))
  const db = testAdapter({
    commands: {} as never,
    queries: {
      collections: {
        getAllCollections: vi.fn(),
        getCollectionByPath: vi.fn(async (path: string) => ({ id: path, path })),
        getCollectionById: vi.fn(),
      },
      documents: { findDocuments },
    } as never,
  })
  return { db, findDocuments }
}

const misspelt = { where: { titel: 'Hello' } } as never
const unknownSort = { sort: { nope: 'asc' } } as never

describe('query validation setting', () => {
  it('is permissive by default: a misspelt filter is dropped and the read runs', async () => {
    const { db, findDocuments } = makeAdapter()
    const client = createBylineClient({ db, requestContext: superAdmin, collections: [posts] })

    expect(client.queryValidation).toBe('permissive')
    await client.collection('posts').find(misspelt)
    expect(findDocuments).toHaveBeenCalledWith(expect.objectContaining({ filters: [] }))
  })

  it('refuses a misspelt filter in strict mode without reading', async () => {
    const { db, findDocuments } = makeAdapter()
    const client = createBylineClient({
      db,
      requestContext: superAdmin,
      collections: [posts],
      queryValidation: 'strict',
    })
    const handle = client.collection('posts')

    for (const read of [
      () => handle.find(misspelt),
      () => handle.findOne(misspelt),
      () => handle.findForEdit(misspelt),
      () => handle.find(unknownSort),
      () => handle.findForEdit(unknownSort),
    ]) {
      await expect(read()).rejects.toMatchObject({ code: 'ERR_VALIDATION' })
    }
    expect(findDocuments).not.toHaveBeenCalled()
  })

  it('runs a valid query in strict mode', async () => {
    const { db, findDocuments } = makeAdapter()
    const client = createBylineClient({
      db,
      requestContext: superAdmin,
      collections: [posts],
      queryValidation: 'strict',
    })

    await expect(
      client.collection('posts').find({ where: { title: 'Hello' }, sort: { title: 'asc' } })
    ).resolves.toMatchObject({ docs: [], meta: { total: 0 } })
    expect(findDocuments).toHaveBeenCalledOnce()
  })

  it('takes the setting from the server configuration, and lets the client override it', () => {
    const { db } = makeAdapter()
    const config = {
      db,
      collections: [posts],
      queryValidation: 'strict',
    } as unknown as ServerConfig

    expect(createBylineClient({ config, requestContext: superAdmin }).queryValidation).toBe(
      'strict'
    )
    expect(
      createBylineClient({ config, requestContext: superAdmin, queryValidation: 'permissive' })
        .queryValidation
    ).toBe('permissive')
  })
})
