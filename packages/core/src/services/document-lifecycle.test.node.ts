/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  AdminAuth,
  AuthError,
  AuthErrorCodes,
  createRequestContext,
  createSuperAdminContext,
} from '@byline/auth'
import { describe, expect, it, vi } from 'vitest'

import {
  BylineError,
  DbErrorCodes,
  ERR_DOCUMENT_STALE,
  ERR_NOT_FOUND,
  ErrorCodes,
} from '../lib/errors.js'
import { runReadSnapshot } from '../storage/read-snapshot.js'
import { unusedRevisionStore } from '../storage/revision-store.test-helper.js'
import {
  cancelDocumentScheduledPublish,
  changeDocumentStatus,
  confirmDocumentScheduledPublish,
  copyToLocale,
  createDocument,
  deleteDocument,
  deleteLocale,
  duplicateDocument,
  listDocumentPublishSchedules,
  restoreDocumentVersion,
  scheduleDocumentPublish,
  unpublishDocument,
  updateDocument,
  updateDocumentSystemFields,
  updateDocumentWithPatches,
} from './document-lifecycle/index.js'
import type { CollectionDefinition, DocumentPublishSchedule, IDbAdapter } from '../@types/index.js'
import type { BylineCore } from '../core.js'
import type { BylineLogger } from '../lib/logger.js'
import type { DocumentLifecycleContext } from './document-lifecycle/index.js'

// ---------------------------------------------------------------------------
// Fixtures / Helpers
// ---------------------------------------------------------------------------

const minimalCollection: CollectionDefinition = {
  path: 'articles',
  labels: { singular: 'Article', plural: 'Articles' },
  fields: [{ name: 'title', type: 'text', label: 'Title' }],
  workflow: {
    statuses: [
      { name: 'draft', label: 'Draft' },
      { name: 'published', label: 'Published' },
      { name: 'archived', label: 'Archived' },
    ],
  },
}

const numericCollection: CollectionDefinition = {
  ...minimalCollection,
  fields: [
    { name: 'quantity', type: 'integer' },
    { name: 'score', type: 'float' },
    { name: 'price', type: 'decimal' },
  ],
}

function publishScheduleRow(
  overrides: Partial<DocumentPublishSchedule> = {}
): DocumentPublishSchedule {
  const now = new Date('2026-08-22T12:00:00.000Z')
  return {
    documentId: 'doc-1',
    collectionId: 'col-1',
    targetVersionId: 'ver-1',
    authorizedRevision: 1,
    publishAt: new Date('2026-08-23T12:00:00.000Z'),
    state: 'armed',
    suspendedAt: null,
    suspendedReason: null,
    scheduledBy: TEST_ACTOR_ID,
    lastAuthorizedBy: TEST_ACTOR_ID,
    lastAuthorizedAt: now,
    scheduledAt: now,
    updatedAt: now,
    executionToken: null,
    executionExpiresAt: null,
    lastAttemptAt: null,
    nextAttemptAt: new Date('2026-08-23T12:00:00.000Z'),
    attemptCount: 0,
    lastError: null,
    ...overrides,
  }
}

/** Build a mock IDbAdapter. Returns the adapter plus individual mock fns. */
function createMockDb() {
  const createDocumentVersion = vi.fn().mockResolvedValue({
    document: { id: 'ver-1', document_id: 'doc-1' },
    fieldCount: 3,
  })
  const setDocumentStatus = vi.fn().mockResolvedValue(undefined)
  const archivePublishedVersions = vi.fn().mockResolvedValue(0)
  const softDeleteDocument = vi.fn().mockResolvedValue(1)
  const deleteDocumentLocale = vi.fn().mockResolvedValue({ newVersionId: 'ver-2' })
  const getDocumentById = vi.fn().mockImplementation(async () => {
    const metadata = await getCurrentVersionMetadata()
    return metadata == null ? null : { ...metadata, fields: {}, path: await getCurrentPath() }
  })
  const getDocumentSystemFieldsForUpdate = vi.fn().mockResolvedValue(null)
  const getCurrentVersionMetadata = vi.fn().mockResolvedValue(null)
  const getCurrentPath = vi.fn().mockResolvedValue('current-path')
  const publishSchedule = vi.fn().mockResolvedValue({ status: 'document_not_found' })
  const confirmPublishSchedule = vi.fn().mockResolvedValue({ status: 'schedule_not_found' })
  const cancelPublishSchedule = vi.fn().mockResolvedValue(null)
  const suspendPublishSchedule = vi.fn().mockResolvedValue({ status: 'schedule_not_found' })
  const claimDuePublishSchedules = vi.fn().mockResolvedValue([])
  const lockPublishScheduleClaim = vi.fn().mockResolvedValue(null)
  const deletePublishScheduleClaim = vi.fn().mockResolvedValue(false)
  const suspendPublishScheduleClaim = vi.fn().mockResolvedValue(false)
  const releasePublishScheduleClaim = vi.fn().mockResolvedValue(false)
  const getPublishSchedule = vi.fn().mockResolvedValue(null)
  const listPublishSchedules = vi.fn().mockResolvedValue({ schedules: [], total: 0 })
  // Audit capability (docs/07-auth-and-security/02-auditability.md — W2). `withTransaction` is a passthrough
  // in unit tests (runs the unit of work immediately, no real tx); `append`
  // records the calls so write-point tests can assert the audit rows emitted.
  const auditAppend = vi.fn().mockResolvedValue({ id: 'audit-1' })
  let transactionDepth = 0
  const revisions = new Map<string, number>()
  const transaction = {
    run: async <T>(fn: () => Promise<T>): Promise<T> => {
      transactionDepth++
      try {
        return await fn()
      } finally {
        transactionDepth--
      }
    },
  }
  const withTransaction = vi.spyOn(transaction, 'run')

  const fail = () => {
    throw new Error('unexpected singleton mapping call')
  }

  // Fake classifier mirroring db-postgres's real one closely enough for
  // rethrowPathConflict's consumption of the seam: a pg-shaped 23505 with a
  // constraint name classifies as a unique violation; anything else is
  // unknown. Individual tests inject pg-shaped errors on `createDocumentVersion`
  // (see `translates a Postgres unique-constraint violation...` below).
  const classifyError = vi.fn((err: unknown) => {
    const e = err as { code?: string; constraint?: string } | undefined
    if (e?.code === '23505') {
      return { code: DbErrorCodes.UNIQUE_VIOLATION, constraint: e.constraint }
    }
    return { code: DbErrorCodes.UNKNOWN }
  })

  const db: IDbAdapter = {
    classifyError,
    revisions: {
      ...unusedRevisionStore,
      isInTransaction: () => transactionDepth > 0,
      lock: vi.fn(async (targets) => {
        const observations = []
        for (const target of targets) {
          const revision = revisions.get(target.documentId) ?? 1
          if (target.expectedRevision !== revision)
            throw ERR_DOCUMENT_STALE({
              message: 'stale',
              details: {
                reason: 'revision_mismatch',
                documentId: target.documentId,
                expectedRevision: target.expectedRevision,
                currentRevision: revision,
              },
            })
          const system = await getDocumentSystemFieldsForUpdate({
            collection_id: target.collectionId,
            document_id: target.documentId,
          })
          const source = await getDocumentById.mock.results.at(-1)?.value
          if (!system && !source) throw ERR_NOT_FOUND({ message: 'document not found' })
          observations.push({
            documentId: target.documentId,
            collectionId: target.collectionId,
            revision,
            currentVersionId: source?.document_version_id ?? 'ver-1',
            status: source?.status ?? 'draft',
            sourceLocale: system?.source_locale ?? source?.source_locale ?? 'en',
            path: system?.path ?? source?.path ?? null,
            availableLocales: system?.availableLocales ?? source?.availableLocales ?? [],
          })
        }
        return observations
      }),
      advance: vi.fn(async (locked) => {
        const revision = locked.revision + 1
        revisions.set(locked.documentId, revision)
        return { documentId: locked.documentId, revision }
      }),
    },
    withReadSnapshot: (fn) => runReadSnapshot(db.queries, fn),
    commands: {
      collections: {
        lockCollectionRegistration: vi.fn(async () => {}),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      documents: {
        publishSchedules: {
          lockDocuments: vi.fn(async () => {}),
          schedule: publishSchedule,
          confirm: confirmPublishSchedule,
          cancel: cancelPublishSchedule,
          suspendForContentEdit: suspendPublishSchedule,
          claimDue: claimDuePublishSchedules,
          lockClaim: lockPublishScheduleClaim,
          deleteClaim: deletePublishScheduleClaim,
          suspendClaimForContentEdit: suspendPublishScheduleClaim,
          releaseClaim: releasePublishScheduleClaim,
        },
        createDocumentVersion,
        updateDocumentPath: vi.fn().mockResolvedValue(undefined) as any,
        setDocumentAvailableLocales: vi.fn().mockResolvedValue(undefined) as any,
        setDocumentStatus,
        archivePublishedVersions,
        softDeleteDocument,
        restoreSoftDeletedDocument: vi.fn(),
        deleteDocumentLocale: deleteDocumentLocale as any,
        setOrderKey: vi.fn() as any,
        placeTreeNode: vi.fn() as any,
        removeFromTree: vi.fn() as any,
        promoteChildrenAndRemoveFromTree: vi.fn(async () => ({
          removed: {
            changed: false,
            before: { placed: false, parentDocumentId: null, orderKey: null, index: null },
            after: { placed: false, parentDocumentId: null, orderKey: null, index: null },
            beforeSiblingDocumentIds: [],
            beforeSubtreeDocumentIds: [],
          },
          promoted: [],
        })),
      },
      counters: {
        ensureCounterGroup: vi.fn() as any,
        nextCounterValue: vi.fn() as any,
        nextScopedCounterValue: vi.fn() as any,
      },
      audit: { append: auditAppend },
      singletons: {
        lockSlot: vi.fn(async () => {}),
        setMapping: vi.fn(fail),
        clearMapping: vi.fn(fail),
      },
    },
    withTransaction: transaction.run,
    queries: {
      collections: {
        getAllCollections: vi.fn(),
        getCollectionByPath: vi.fn(),
        getCollectionById: vi.fn(),
      },
      documents: {
        publishSchedules: {
          get: getPublishSchedule,
          list: listPublishSchedules,
        },
        getDocumentRevision: async ({ document_id }) => revisions.get(document_id) ?? 1,
        getDocumentSystemFieldsForUpdate,
        getDocumentById,
        getCurrentVersionMetadata,
        getCurrentPath,
        listVersionFieldLocales: vi.fn(async () => []),
        getDocumentByPath: vi.fn(),
        getDocumentByVersion: vi.fn(),
        getDocumentsByVersionIds: vi.fn(),
        getDocumentsByDocumentIds: vi.fn(),
        getDocumentHistory: vi.fn(),
        getPublishedVersion: vi.fn(),
        getPublishedDocumentIds: vi.fn(),
        getDocumentCountsByStatus: vi.fn(),
        findDocuments: vi.fn(),
        getLastOrderKey: vi.fn() as any,
        getNeighborOrderKeys: vi.fn() as any,
        getCanonicalDocumentOrder: vi.fn() as any,
        getTreeAncestors: vi.fn() as any,
        getTreeChildren: vi.fn() as any,
        getTreeParent: vi.fn() as any,
        getTreeSubtree: vi.fn() as any,
      },
      audit: {
        getDocumentAuditLog: vi.fn(async () => ({
          entries: [],
          meta: { total: 0, page: 1, pageSize: 20, totalPages: 0 },
        })),
        findAuditLog: vi.fn(async () => ({
          entries: [],
          meta: { total: 0, page: 1, pageSize: 20, totalPages: 0 },
        })),
      },
      singletons: { getMappedDocumentId: vi.fn(fail) },
    },
  }

  return {
    db,
    createDocumentVersion,
    setDocumentStatus,
    archivePublishedVersions,
    softDeleteDocument,
    deleteDocumentLocale,
    getDocumentById,
    getDocumentSystemFieldsForUpdate,
    getCurrentVersionMetadata,
    getCurrentPath,
    publishSchedule,
    confirmPublishSchedule,
    cancelPublishSchedule,
    suspendPublishSchedule,
    claimDuePublishSchedules,
    lockPublishScheduleClaim,
    deletePublishScheduleClaim,
    suspendPublishScheduleClaim,
    releasePublishScheduleClaim,
    getPublishSchedule,
    listPublishSchedules,
    auditAppend,
    withTransaction,
  }
}

function pathUniqueViolation(): Error {
  return Object.assign(new Error('duplicate key value violates unique constraint'), {
    code: '23505',
    constraint: 'idx_document_paths_collection_locale_path',
  })
}

const noopLogger: BylineLogger = {
  log: vi.fn(),
  fatal: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  trace: vi.fn(),
  silent: vi.fn(),
}

// A real persisted-user id is a UUID; `actorId()` only attributes UUIDs (see
// the regression note below). Use a valid UUID so the default context's
// writes are attributed.
const TEST_ACTOR_ID = '01901234-0000-7000-8000-000000000001'

function buildCtx(
  db: IDbAdapter,
  definition: CollectionDefinition = minimalCollection
): DocumentLifecycleContext {
  return {
    db,
    definition,
    collectionId: 'col-1',
    collectionVersion: 1,
    collectionPath: definition.path,
    logger: noopLogger,
    defaultLocale: 'en',
    // Inject a super-admin context by default so the bulk of existing
    // tests do not have to care about ability enforcement. The dedicated
    // "enforcement" block below covers the missing-context / missing-ability
    // negative cases.
    requestContext: createSuperAdminContext({ id: TEST_ACTOR_ID }),
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Document lifecycle service', () => {
  // -----------------------------------------------------------------------
  // createDocument
  // -----------------------------------------------------------------------
  describe('createDocument', () => {
    it.each(['explicit', 'legacy'])(
      'rejects a create-only published override (%s)',
      async (source) => {
        const { db, createDocumentVersion } = createMockDb()
        const ctx = buildCtx(db)
        ctx.requestContext = createRequestContext({
          actor: new AdminAuth({ id: 'editor', abilities: ['collections.articles.create'] }),
        })
        await expect(
          createDocument(ctx, {
            data: { title: 'Hello', ...(source === 'legacy' ? { status: 'published' } : {}) },
            ...(source === 'explicit' ? { status: 'published' } : {}),
          })
        ).rejects.toMatchObject({ code: AuthErrorCodes.FORBIDDEN })
        expect(createDocumentVersion).not.toHaveBeenCalled()
      }
    )

    it('rejects undeclared statuses and hook-produced publication', async () => {
      const { db, createDocumentVersion } = createMockDb()
      await expect(
        createDocument(buildCtx(db), { data: { title: 'Hello' }, status: 'bogus' })
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: {
          beforeCreate: ({ data }) => {
            data.status = 'published'
          },
        },
      })
      ctx.requestContext = createRequestContext({
        actor: new AdminAuth({ id: 'editor', abilities: ['collections.articles.create'] }),
      })
      await expect(createDocument(ctx, { data: { title: 'Hello' } })).rejects.toMatchObject({
        code: AuthErrorCodes.FORBIDDEN,
      })
      expect(createDocumentVersion).not.toHaveBeenCalled()
    })

    it('preserves publication by configured default for create-only actors', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        workflow: { statuses: [{ name: 'published', label: 'Published' }] },
      })
      ctx.requestContext = createRequestContext({
        actor: new AdminAuth({ id: 'editor', abilities: ['collections.articles.create'] }),
      })
      await createDocument(ctx, { data: { title: 'Hello' } })
      expect(createDocumentVersion).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'published' })
      )
    })

    it('rejects missing required data and values invalidated by hooks before persistence', async () => {
      const { db, createDocumentVersion } = createMockDb()
      await expect(createDocument(buildCtx(db), { data: {} })).rejects.toMatchObject({
        code: ErrorCodes.VALIDATION,
        details: { reason: 'invalid_document_fields' },
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: {
          beforeCreate: ({ data }) => {
            data.title = 42
          },
        },
      })
      await expect(createDocument(ctx, { data: { title: 'Hello' } })).rejects.toMatchObject({
        code: ErrorCodes.VALIDATION,
      })
      expect(createDocumentVersion).not.toHaveBeenCalled()
    })

    it('calls createDocumentVersion and returns IDs', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)

      const result = await createDocument(ctx, {
        data: { title: 'Hello' },
        locale: 'en',
      })

      expect(createDocumentVersion).toHaveBeenCalledOnce()
      expect(result.documentId).toBe('doc-1')
      expect(result.documentVersionId).toBe('ver-1')
    })

    it('passes the acting user id as createdBy for the audit trail', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)

      await createDocument(ctx, {
        data: { title: 'Hello' },
        locale: 'en',
      })

      // Audit contract (docs/07-auth-and-security/02-auditability.md — W1): every version row
      // records the actor that created it.
      expect(createDocumentVersion.mock.calls[0]?.[0].createdBy).toBe(TEST_ACTOR_ID)
    })

    it('writes NULL createdBy for a synthetic (non-UUID) script/seed actor', async () => {
      // Regression guard (v3.8.0): a synthetic super-admin id such as
      // `import-docs-script` is not a real user and is not a UUID — writing
      // it into the `created_by` UUID column crashed every import/seed. Such
      // system/tooling writes must attribute to NULL, not the synthetic id.
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)
      ctx.requestContext = createSuperAdminContext({ id: 'import-docs-script' })

      await createDocument(ctx, { data: { title: 'Hello' }, locale: 'en' })

      expect(createDocumentVersion.mock.calls[0]?.[0].createdBy).toBeUndefined()
    })

    it('invokes beforeCreate and afterCreate hooks in order', async () => {
      const callOrder: string[] = []

      const hooks = {
        beforeCreate: vi.fn(async () => {
          callOrder.push('before')
        }),
        afterCreate: vi.fn(async () => {
          callOrder.push('after')
        }),
      }

      const { db, createDocumentVersion } = createMockDb()
      createDocumentVersion.mockImplementation(async () => {
        callOrder.push('persist')
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'Test' } })

      expect(callOrder).toEqual(['before', 'persist', 'after'])
    })

    it('afterCreate receives documentId and documentVersionId', async () => {
      const afterCreate = vi.fn()
      const { db } = createMockDb()
      const definition = { ...minimalCollection, hooks: { afterCreate } }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'X' } })

      expect(afterCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
        })
      )
    })

    it('classifies an afterCreate failure as post-commit and retains committed ids', async () => {
      const afterCreate = vi.fn().mockRejectedValue(new Error('cache unavailable'))
      const { db, createDocumentVersion } = createMockDb()
      const definition = { ...minimalCollection, hooks: { afterCreate } }

      await expect(
        createDocument(buildCtx(db, definition), { data: { title: 'X' } })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterCreate',
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })

      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('preserves committed classification when diagnostic logging also fails', async () => {
      const afterCreate = vi.fn().mockRejectedValue(new Error('cache unavailable'))
      const { db } = createMockDb()
      const definition = { ...minimalCollection, hooks: { afterCreate } }
      const ctx = buildCtx(db, definition)
      ctx.logger = {
        ...noopLogger,
        log: vi.fn(() => {
          throw new Error('logger failed')
        }),
      }

      await expect(createDocument(ctx, { data: { title: 'X' } })).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
      })
    })

    it('afterCreate receives the resolved canonical path', async () => {
      const afterCreate = vi.fn()
      const { db } = createMockDb()
      const definition = { ...minimalCollection, hooks: { afterCreate } }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'X' }, path: 'my-explicit-path' })

      expect(afterCreate).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'my-explicit-path' })
      )
    })

    it('beforeCreate can mutate data before persistence', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const definition = {
        ...minimalCollection,
        hooks: {
          beforeCreate: vi.fn(({ data }) => {
            data.title = 'Mutated'
          }),
        },
      }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'Original' } })

      const persistedData = createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(persistedData.title).toBe('Mutated')
    })

    it('normalizes numeric values before and after beforeCreate', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const beforeCreate = vi.fn(({ data }) => {
        expect(data).toMatchObject({ quantity: 2, score: 1.5, price: '10.00' })
        data.quantity = '3'
        data.price = 12.5
      })
      const definition = { ...numericCollection, hooks: { beforeCreate } }

      await createDocument(buildCtx(db, definition), {
        data: { quantity: '2', score: '1.5', price: ' 10.00 ' },
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].documentData).toMatchObject({
        quantity: 3,
        score: 1.5,
        price: '12.5',
      })
    })

    it('allocates counters after beforeCreate and before persistence', async () => {
      const callOrder: string[] = []
      const { db, createDocumentVersion } = createMockDb()
      const nextCounterValue = db.commands.counters.nextCounterValue as ReturnType<typeof vi.fn>
      nextCounterValue.mockImplementation(async () => {
        callOrder.push('counter')
        return 42
      })
      createDocumentVersion.mockImplementation(async () => {
        callOrder.push('persist')
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })
      const definition: CollectionDefinition = {
        ...minimalCollection,
        fields: [{ name: 'serial', type: 'counter', group: 'article-serials' }],
        hooks: {
          beforeCreate: vi.fn(({ data }) => {
            callOrder.push('before')
            data.serial = 999
          }),
        },
      }

      await createDocument(buildCtx(db, definition), { data: {} })

      expect(callOrder).toEqual(['before', 'counter', 'persist'])
      expect(createDocumentVersion.mock.calls[0]?.[0].documentData.serial).toBe(42)
    })

    it('derives path from useAsPath source field via the slugifier', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const definition: CollectionDefinition = { ...minimalCollection, useAsPath: 'title' }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'My Great Post' } })

      const persistedPath = createDocumentVersion.mock.calls[0]?.[0].path
      expect(persistedPath).toBe('my-great-post')
    })

    it('uses an explicit params.path verbatim, bypassing derivation', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const definition: CollectionDefinition = { ...minimalCollection, useAsPath: 'title' }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, {
        data: { title: 'Will Be Ignored' },
        path: 'custom/route',
      })

      const persistedPath = createDocumentVersion.mock.calls[0]?.[0].path
      expect(persistedPath).toBe('custom/route')
    })

    it('describes a create path conflict as ownership by a live document', async () => {
      const { db, createDocumentVersion } = createMockDb()
      createDocumentVersion.mockRejectedValueOnce(pathUniqueViolation())
      const ctx = buildCtx(db)

      await expect(
        createDocument(ctx, { data: { title: 'Home' }, path: 'home' })
      ).rejects.toMatchObject({
        code: ErrorCodes.PATH_CONFLICT,
        message:
          'cannot create a document at path "home" because a live document already uses it in this collection (locale: en)',
        details: {
          path: 'home',
          locale: 'en',
          constraint: 'idx_document_paths_collection_locale_path',
        },
      })
    })

    it('falls back to a UUID when no useAsPath and no explicit path', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db) // minimalCollection has no useAsPath

      await createDocument(ctx, { data: { title: 'Anything' } })

      const persistedPath = createDocumentVersion.mock.calls[0]?.[0].path
      expect(persistedPath).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      )
    })

    it('rejects creates in any non-default locale', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)

      await expect(
        createDocument(ctx, { data: { title: 'Hello' }, locale: 'fr' })
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })

      expect(createDocumentVersion).not.toHaveBeenCalled()
    })

    it('works when no hooks are defined', async () => {
      const { db } = createMockDb()
      const ctx = buildCtx(db)

      // Should not throw
      const result = await createDocument(ctx, { data: { title: 'OK' } })
      expect(result.documentId).toBe('doc-1')
    })

    it('supports an array of beforeCreate hooks executed in order', async () => {
      const callOrder: string[] = []

      const hooks = {
        beforeCreate: [
          vi.fn(async () => {
            callOrder.push('hook-1')
          }),
          vi.fn(async () => {
            callOrder.push('hook-2')
          }),
          vi.fn(async () => {
            callOrder.push('hook-3')
          }),
        ],
      }

      const { db, createDocumentVersion } = createMockDb()
      createDocumentVersion.mockImplementation(async () => {
        callOrder.push('persist')
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'Test' } })

      expect(callOrder).toEqual(['hook-1', 'hook-2', 'hook-3', 'persist'])
      for (const fn of hooks.beforeCreate) {
        expect(fn).toHaveBeenCalledOnce()
      }
    })

    it('supports an array of afterCreate hooks executed in order', async () => {
      const callOrder: string[] = []

      const hooks = {
        afterCreate: [
          vi.fn(async () => {
            callOrder.push('after-1')
          }),
          vi.fn(async () => {
            callOrder.push('after-2')
          }),
        ],
      }

      const { db, createDocumentVersion } = createMockDb()
      createDocumentVersion.mockImplementation(async () => {
        callOrder.push('persist')
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'Test' } })

      expect(callOrder).toEqual(['persist', 'after-1', 'after-2'])
    })

    it('array of beforeCreate hooks can each mutate data cumulatively', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const definition = {
        ...minimalCollection,
        hooks: {
          beforeCreate: [
            vi.fn(({ data }) => {
              data.title = `${data.title}-A`
            }),
            vi.fn(({ data }) => {
              data.title = `${data.title}-B`
            }),
          ],
        },
      }
      const ctx = buildCtx(db, definition)

      await createDocument(ctx, { data: { title: 'Original' } })

      const persistedData = createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(persistedData.title).toBe('Original-A-B')
    })
  })

  // -----------------------------------------------------------------------
  // updateDocument (PUT)
  // -----------------------------------------------------------------------
  describe('updateDocument', () => {
    it('normalizes a stale parent from persistence without firing success hooks', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'observed',
        status: 'draft',
        fields: { title: 'Old' },
      })
      const raw = new BylineError(ErrorCodes.CONFLICT, {
        message: 'previous document version is stale',
        details: {
          reason: 'stale',
          documentId: 'doc-1',
          previousVersionId: 'observed',
          currentVersionId: 'concurrent',
        },
      })
      createDocumentVersion.mockRejectedValue(raw)
      const afterUpdate = vi.fn()

      await expect(
        updateDocument(buildCtx(db, { ...minimalCollection, hooks: { afterUpdate } }), {
          expectedRevision: 1,
          documentId: 'doc-1',
          data: { title: 'New' },
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_STALE,
        cause: raw,
        details: {
          reason: 'version_parent_mismatch',
          documentId: 'doc-1',
          previousVersionId: 'observed',
          currentVersionId: 'concurrent',
        },
      })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
      expect(afterUpdate).not.toHaveBeenCalled()
      expect(db.commands.documents.publishSchedules.suspendForContentEdit).not.toHaveBeenCalled()
    })

    it('passes the acting user id as createdBy for the audit trail', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ status: 'draft', fields: { title: 'Old' } })
      const ctx = buildCtx(db)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].createdBy).toBe(TEST_ACTOR_ID)
    })

    it('fetches the original before calling hooks', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ status: 'draft', fields: { title: 'Old' } })

      const beforeUpdate = vi.fn()
      const definition = { ...minimalCollection, hooks: { beforeUpdate } }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
      })

      // The hook should receive the REAL original, not the incoming data
      expect(beforeUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          originalData: expect.objectContaining({
            fields: expect.objectContaining({ title: 'Old' }),
          }),
          data: expect.objectContaining({ title: 'New' }),
        })
      )

      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('normalizes numeric values before and after beforeUpdate', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ fields: { quantity: 1, score: 1, price: '1.0' } })
      const beforeUpdate = vi.fn(({ data }) => {
        expect(data.score).toBe(25)
        data.score = '3.5'
      })
      const definition = { ...numericCollection, hooks: { beforeUpdate } }

      await updateDocument(buildCtx(db, definition), {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { quantity: '2', score: '2.5e1', price: 4.25 },
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].documentData).toEqual({
        quantity: 2,
        score: 3.5,
        price: '4.25',
      })
    })

    it('afterUpdate receives documentId and documentVersionId', async () => {
      const afterUpdate = vi.fn()
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({ fields: { title: 'Old' } })

      const definition = { ...minimalCollection, hooks: { afterUpdate } }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
      })

      expect(afterUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
        })
      )
    })

    it('classifies an afterUpdate failure as post-commit and retains committed ids', async () => {
      const afterUpdate = vi.fn().mockRejectedValue(new Error('search unavailable'))
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ fields: { title: 'Old' } })
      const definition = { ...minimalCollection, hooks: { afterUpdate } }

      await expect(
        updateDocument(buildCtx(db, definition), {
          expectedRevision: 1,
          documentId: 'doc-1',
          data: { title: 'New' },
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })

      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('afterUpdate carries the sticky path forward when none is supplied', async () => {
      const afterUpdate = vi.fn()
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'sticky-path',
        fields: { title: 'Old' },
      })

      const definition = { ...minimalCollection, hooks: { afterUpdate } }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
      })

      expect(afterUpdate).toHaveBeenCalledWith(expect.objectContaining({ path: 'sticky-path' }))
    })

    it('afterUpdate surfaces an explicitly-supplied path', async () => {
      const afterUpdate = vi.fn()
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'sticky-path',
        fields: { title: 'Old' },
      })

      const definition = { ...minimalCollection, hooks: { afterUpdate } }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
        path: 'new-path',
      })

      expect(afterUpdate).toHaveBeenCalledWith(expect.objectContaining({ path: 'new-path' }))
    })

    it('does not pass path to the storage primitive when no explicit path is supplied', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'original-path',
        status: 'draft',
        fields: { title: 'Old' },
      })
      const definition: CollectionDefinition = { ...minimalCollection, useAsPath: 'title' }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'Brand New Title' },
      })

      // Sticky path semantics: the storage layer is not asked to write the
      // path row; the existing byline_document_paths row stays as-is.
      expect(createDocumentVersion.mock.calls[0]?.[0].path).toBeUndefined()
    })

    it('uses an explicit params.path verbatim on update, overriding the sticky value', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'original-path',
        status: 'draft',
        fields: { title: 'Old' },
      })
      const ctx = buildCtx(db)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
        path: 'manually-set',
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].path).toBe('manually-set')
    })

    it('sets status to the default status (draft)', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        status: 'published',
        fields: { title: 'Old' },
      })
      const ctx = buildCtx(db)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'Updated' },
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].status).toBe('draft')
    })

    it('drops path changes silently with a logger.warn on non-source-locale (translation) saves', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'about',
        source_locale: 'en',
        status: 'draft',
        fields: { title: 'About' },
      })
      const ctx = buildCtx(db)
      const warn = ctx.logger?.warn as ReturnType<typeof vi.fn>
      warn.mockClear()

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'À propos' },
        locale: 'fr',
        path: 'a-propos',
      })

      // Save still proceeds — the version row is created — but the path
      // row is left untouched (no `path` flows to the storage primitive).
      expect(createDocumentVersion).toHaveBeenCalledOnce()
      expect(createDocumentVersion.mock.calls[0]?.[0].path).toBeUndefined()
      expect(createDocumentVersion.mock.calls[0]?.[0].locale).toBe('fr')

      // The caller is informed via a structured warn.
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          requestedLocale: 'fr',
          sourceLocale: 'en',
          suppliedPath: 'a-propos',
          currentPath: 'about',
        }),
        expect.stringContaining('path changes apply only on source-locale writes')
      )
    })

    it('writes the path on a source-locale save even when it differs from the global default', async () => {
      // Document anchored to de (re-anchored, or authored before a global
      // default switch); the global default is en. A de save is the
      // source-locale write, so the supplied path must flow through.
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'ueber-uns',
        source_locale: 'de',
        status: 'draft',
        fields: { title: 'Über uns' },
      })
      const ctx = buildCtx(db)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'Über uns — neu' },
        locale: 'de',
        path: 'ueber-uns-neu',
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].path).toBe('ueber-uns-neu')
    })

    it('does not warn when a translation save supplies the same path as current', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'about',
        status: 'draft',
        fields: { title: 'About' },
      })
      const ctx = buildCtx(db)
      const warn = ctx.logger?.warn as ReturnType<typeof vi.fn>
      warn.mockClear()

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'À propos' },
        locale: 'fr',
        path: 'about', // same as currentPath — idempotent, no warn
      })

      expect(warn).not.toHaveBeenCalled()
    })

    it('translates a Postgres unique-constraint violation on the path index to ERR_PATH_CONFLICT', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'about',
        status: 'draft',
        fields: { title: 'About' },
      })
      // Simulate the pg driver throwing a unique-violation on the path
      // constraint when the upsert tries to claim a slug owned by another
      // document in the same (collection, locale).
      createDocumentVersion.mockRejectedValueOnce(pathUniqueViolation())
      const ctx = buildCtx(db)

      try {
        await updateDocument(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          data: { title: 'About' },
          path: 'home', // collides
        })
        throw new Error('expected ERR_PATH_CONFLICT')
      } catch (err) {
        expect(err).toBeInstanceOf(BylineError)
        expect(err).toMatchObject({
          code: ErrorCodes.PATH_CONFLICT,
          message:
            'cannot update this document to path "home" because a live document already uses it in this collection (locale: en)',
          details: {
            path: 'home',
            locale: 'en',
            constraint: 'idx_document_paths_collection_locale_path',
          },
        })
      }
    })

    it('rethrows non-23505 errors unchanged', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'prev-ver',
        path: 'about',
        status: 'draft',
        fields: { title: 'About' },
      })
      const original = new Error('connection refused')
      createDocumentVersion.mockRejectedValueOnce(original)
      const ctx = buildCtx(db)

      await expect(
        updateDocument(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          data: { title: 'X' },
          path: 'home',
        })
      ).rejects.toBe(original)
    })

    it('supports an array of beforeUpdate and afterUpdate hooks', async () => {
      const callOrder: string[] = []

      const hooks = {
        beforeUpdate: [
          vi.fn(async () => {
            expect(db.revisions.isInTransaction()).toBe(false)
            callOrder.push('before-1')
          }),
          vi.fn(async () => {
            callOrder.push('before-2')
          }),
        ],
        afterSystemFieldsChange: () => {
          expect(db.revisions.isInTransaction()).toBe(false)
          callOrder.push('after-system')
        },
        afterUpdate: [
          vi.fn(async () => {
            expect(db.revisions.isInTransaction()).toBe(false)
            callOrder.push('after-1')
          }),
          vi.fn(async () => {
            callOrder.push('after-2')
          }),
        ],
      }

      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ status: 'draft', fields: { title: 'Old' } })
      createDocumentVersion.mockImplementation(async () => {
        callOrder.push('persist')
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await updateDocument(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'New' },
        availableLocales: ['en', 'fr'],
      })

      expect(callOrder).toEqual([
        'before-1',
        'before-2',
        'persist',
        'after-system',
        'after-1',
        'after-2',
      ])
    })
  })

  // -----------------------------------------------------------------------
  // updateDocumentWithPatches
  // -----------------------------------------------------------------------
  describe('updateDocumentWithPatches', () => {
    it('throws ERR_NOT_FOUND when document is missing', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue(null)
      const ctx = buildCtx(db)

      await expect(
        updateDocumentWithPatches(ctx, {
          expectedRevision: 1,
          documentId: 'doc-missing',
          patches: [],
        })
      ).rejects.toSatisfy(
        (err: BylineError) => err instanceof BylineError && err.code === ErrorCodes.NOT_FOUND
      )
    })

    it('writes a combined locale and content save in one transaction, locale first', async () => {
      const afterSystemFieldsChange = vi.fn()
      const afterUpdate = vi.fn()
      const {
        db,
        getDocumentById,
        getDocumentSystemFieldsForUpdate,
        createDocumentVersion,
        withTransaction,
      } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'previous',
        fields: { title: 'Old' },
      })
      getDocumentSystemFieldsForUpdate.mockResolvedValue({
        path: 'doc',
        source_locale: 'en',
        availableLocales: ['en'],
      })
      const order: string[] = []
      let outerSettled = false
      vi.mocked(db.commands.documents.setDocumentAvailableLocales).mockImplementation(async () => {
        // Watch the outer guarded unit that is running this write.
        const outer = withTransaction.mock.results[0]?.value as Promise<unknown> | undefined
        if (outer == null) throw new Error('locale write ran outside a guarded unit')
        void outer.finally(() => {
          outerSettled = true
        })
        order.push(`locales:${db.revisions.isInTransaction()}`)
      })
      createDocumentVersion.mockImplementation(async () => {
        // Version persistence may open a nested unit; it must still be inside
        // the outer guarded unit that wrote the locales.
        order.push(`version:${db.revisions.isInTransaction()}:outerOpen=${!outerSettled}`)
        return { document: { id: 'ver-1', document_id: 'doc-1' }, fieldCount: 1 }
      })
      const definition = { ...minimalCollection, hooks: { afterSystemFieldsChange, afterUpdate } }

      await updateDocumentWithPatches(buildCtx(db, definition), {
        expectedRevision: 1,
        documentId: 'doc-1',
        patches: [{ kind: 'field.set', path: 'title', value: 'New' }],
        availableLocales: ['en', 'fr'],
      })

      // Both writes run inside the same guarded unit of work, so the locale
      // change and the new content version commit or roll back together.
      expect(order).toEqual(['locales:true', 'version:true:outerOpen=true'])
      expect(afterSystemFieldsChange).toHaveBeenCalledOnce()
      expect(afterUpdate).toHaveBeenCalledOnce()
    })

    it('fails a combined save as a whole when the content version write fails', async () => {
      const afterSystemFieldsChange = vi.fn()
      const afterUpdate = vi.fn()
      const {
        db,
        getDocumentById,
        getDocumentSystemFieldsForUpdate,
        createDocumentVersion,
        auditAppend,
      } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'previous',
        fields: { title: 'Old' },
      })
      getDocumentSystemFieldsForUpdate.mockResolvedValue({
        path: 'doc',
        source_locale: 'en',
        availableLocales: ['en'],
      })
      createDocumentVersion.mockRejectedValue(new Error('version write failed'))
      const auditInTransaction: boolean[] = []
      auditAppend.mockImplementation(async () => {
        auditInTransaction.push(db.revisions.isInTransaction())
        return { id: 'audit-1' }
      })
      const definition = { ...minimalCollection, hooks: { afterSystemFieldsChange, afterUpdate } }

      await expect(
        updateDocumentWithPatches(buildCtx(db, definition), {
          expectedRevision: 1,
          documentId: 'doc-1',
          patches: [{ kind: 'field.set', path: 'title', value: 'New' }],
          availableLocales: ['en', 'fr'],
        })
      ).rejects.toThrow('version write failed')

      // The locale write and its audit row ran inside the failed unit of work,
      // which the adapter rolls back; no committed-change hook reports it.
      expect(db.commands.documents.setDocumentAvailableLocales).toHaveBeenCalledOnce()
      expect(auditInTransaction.every(Boolean)).toBe(true)
      expect(afterSystemFieldsChange).not.toHaveBeenCalled()
      expect(afterUpdate).not.toHaveBeenCalled()
    })

    it('classifies a post-patch afterUpdate failure without replaying the version write', async () => {
      const afterUpdate = vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('storage unavailable'), { code: ErrorCodes.STORAGE })
        )
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'previous-version',
        fields: { title: 'Old' },
      })
      const definition = { ...minimalCollection, hooks: { afterUpdate } }

      await expect(
        updateDocumentWithPatches(buildCtx(db, definition), {
          expectedRevision: 1,
          documentId: 'doc-1',
          patches: [{ kind: 'field.set', path: 'title', value: 'New' }],
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
          sideEffectCode: ErrorCodes.STORAGE,
        },
      })

      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('throws ERR_DOCUMENT_STALE on revision mismatch', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-current',
        fields: { title: 'Old' },
      })
      const ctx = buildCtx(db)

      await expect(
        updateDocumentWithPatches(ctx, { expectedRevision: 2, documentId: 'doc-1', patches: [] })
      ).rejects.toSatisfy(
        (err: BylineError) => err instanceof BylineError && err.code === ErrorCodes.DOCUMENT_STALE
      )
    })

    it('throws ERR_PATCH_FAILED when applyPatches returns errors', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({ fields: { title: 'Old' } })
      const ctx = buildCtx(db)

      // array.move on a top-level (non-array) field should produce an error
      await expect(
        updateDocumentWithPatches(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          patches: [{ kind: 'array.move', path: 'title', itemId: 'x', toIndex: 0 }],
        })
      ).rejects.toSatisfy(
        (err: BylineError) => err instanceof BylineError && err.code === ErrorCodes.PATCH_FAILED
      )
    })

    it('persists patched data and invokes hooks', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({ fields: { title: 'Old' } })

      const afterUpdate = vi.fn()
      const definition = { ...minimalCollection, hooks: { afterUpdate } }
      const ctx = buildCtx(db, definition)

      await updateDocumentWithPatches(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        patches: [{ kind: 'field.set', path: 'title', value: 'Patched' }],
      })

      expect(createDocumentVersion).toHaveBeenCalledOnce()
      const persistedData = createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(persistedData.title).toBe('Patched')

      expect(afterUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
        })
      )
    })

    it('describes a patched path conflict as ownership by a live document', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-current',
        path: 'old-slug',
        source_locale: 'de',
        fields: { title: 'Old' },
      })
      createDocumentVersion.mockRejectedValueOnce(pathUniqueViolation())
      const ctx = buildCtx(db)

      await expect(
        updateDocumentWithPatches(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          patches: [],
          path: 'new-slug',
          locale: 'de',
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.PATH_CONFLICT,
        message:
          'cannot update this document to path "new-slug" because a live document already uses it in this collection (locale: de)',
        details: {
          path: 'new-slug',
          locale: 'de',
          constraint: 'idx_document_paths_collection_locale_path',
        },
      })
    })

    it('normalizes patched and hook-produced numeric values before persistence', async () => {
      const { db, getDocumentById, createDocumentVersion } = createMockDb()
      getDocumentById.mockResolvedValue({
        fields: { quantity: 1, score: 1, price: '1.00' },
      })
      const beforeUpdate = vi.fn(({ data }) => {
        expect(data.quantity).toBe(7)
        data.price = ' 8.500 '
      })
      const definition = { ...numericCollection, hooks: { beforeUpdate } }

      await updateDocumentWithPatches(buildCtx(db, definition), {
        expectedRevision: 1,
        documentId: 'doc-1',
        patches: [
          { kind: 'field.set', path: 'quantity', value: '7.0' },
          { kind: 'field.set', path: 'score', value: '2.75' },
        ],
      })

      expect(createDocumentVersion.mock.calls[0]?.[0].documentData).toEqual({
        quantity: 7,
        score: 2.75,
        price: '8.500',
      })
    })
  })

  // -----------------------------------------------------------------------
  // scheduled publication lifecycle
  // -----------------------------------------------------------------------
  describe('scheduled publication lifecycle', () => {
    const metadataRow = {
      document_version_id: 'ver-1',
      document_id: 'doc-1',
      collection_id: 'col-1',
      status: 'draft',
      created_at: new Date(),
      updated_at: new Date(),
    }

    it('requires both workflow abilities and records an atomic schedule audit', async () => {
      const { db, getCurrentVersionMetadata, publishSchedule, auditAppend } = createMockDb()
      const schedule = publishScheduleRow()
      getCurrentVersionMetadata.mockResolvedValue(metadataRow)
      publishSchedule.mockResolvedValue({ status: 'scheduled', schedule, previous: null })
      const ctx = buildCtx(db)

      await expect(
        scheduleDocumentPublish(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
          publishAt: schedule.publishAt.toISOString(),
        })
      ).resolves.toEqual({ ...schedule, revision: 2 })
      expect(publishSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          collectionId: 'col-1',
          expectedVersionId: 'ver-1',
          actorId: TEST_ACTOR_ID,
          publishAt: schedule.publishAt,
        })
      )
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.scheduled' })
      )

      const restricted = buildCtx(db)
      restricted.requestContext = createRequestContext({
        actor: new AdminAuth({
          id: TEST_ACTOR_ID,
          abilities: ['collections.articles.changeStatus'],
        }),
      })
      await expect(
        scheduleDocumentPublish(restricted, {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
          publishAt: schedule.publishAt.toISOString(),
        })
      ).rejects.toMatchObject({ code: AuthErrorCodes.FORBIDDEN })
    })

    it('maps a database-time past instant and a stale version to domain errors', async () => {
      const { db, getCurrentVersionMetadata, publishSchedule } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue(metadataRow)
      publishSchedule.mockResolvedValue({ status: 'publish_at_not_future' })

      await expect(
        scheduleDocumentPublish(buildCtx(db), {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
          publishAt: new Date(Date.now() + 60_000).toISOString(),
        })
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })

      getCurrentVersionMetadata.mockResolvedValue({
        ...metadataRow,
        document_version_id: 'ver-2',
      })
      await expect(
        scheduleDocumentPublish(buildCtx(db), {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
          publishAt: new Date(Date.now() + 60_000).toISOString(),
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_STALE,
        details: { reason: 'version_parent_mismatch' },
      })
    })

    it('rejects date strings that are valid to JavaScript but are not ISO instants', async () => {
      const { db, getCurrentVersionMetadata, publishSchedule } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue(metadataRow)

      await expect(
        scheduleDocumentPublish(buildCtx(db), {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
          publishAt: 'August 23, 2026 12:00:00 UTC',
        })
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })
      expect(publishSchedule).not.toHaveBeenCalled()
    })

    it('re-confirms and explicitly cancels through audited lifecycle operations', async () => {
      const {
        db,
        getCurrentVersionMetadata,
        confirmPublishSchedule,
        cancelPublishSchedule,
        auditAppend,
      } = createMockDb()
      const suspended = publishScheduleRow({
        state: 'needs_reconfirm',
        suspendedAt: new Date(),
        suspendedReason: 'content_edited',
      })
      const confirmed = publishScheduleRow()
      getCurrentVersionMetadata.mockResolvedValue(metadataRow)
      confirmPublishSchedule.mockResolvedValue({
        status: 'confirmed',
        schedule: confirmed,
        previousTargetVersionId: 'ver-0',
      })
      cancelPublishSchedule.mockResolvedValue(confirmed)

      await expect(
        confirmDocumentScheduledPublish(buildCtx(db), {
          expectedRevision: 1,
          documentId: 'doc-1',
          expectedVersionId: 'ver-1',
        })
      ).resolves.toEqual({ ...confirmed, revision: 2 })
      await expect(
        cancelDocumentScheduledPublish(buildCtx(db), { expectedRevision: 2, documentId: 'doc-1' })
      ).resolves.toEqual({ schedule: confirmed, revision: 3 })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.reconfirmed' })
      )
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.schedule.cancelled' })
      )
      expect(suspended.state).toBe('needs_reconfirm')
    })

    it('suspends an armed schedule atomically when an update creates a version', async () => {
      const { db, getDocumentById, suspendPublishSchedule, auditAppend } = createMockDb()
      const schedule = publishScheduleRow({
        state: 'needs_reconfirm',
        suspendedAt: new Date(),
        suspendedReason: 'content_edited',
      })
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-0',
        document_id: 'doc-1',
        path: 'current-path',
        source_locale: 'en',
        fields: { title: 'Before' },
      })
      suspendPublishSchedule.mockResolvedValue({ status: 'suspended', schedule })

      await updateDocument(buildCtx(db), {
        expectedRevision: 1,
        documentId: 'doc-1',
        data: { title: 'After' },
      })

      expect(suspendPublishSchedule).toHaveBeenCalledWith({
        reason: 'content_edited',
        documentId: 'doc-1',
        collectionId: 'col-1',
      })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.schedule.suspended' })
      )
    })

    it('passes update hooks the previous envelope and a separate copy of its fields when deleting a locale', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'current-path',
        _availableVersionLocales: ['en', 'fr'],
        fields: { title: 'Bonjour' },
      })
      const seen: { before?: any; after?: any } = {}
      const beforeUpdate = vi.fn((context: any) => {
        seen.before = { path: context.originalData.path, title: context.originalData.fields.title }
        // A hook may change `data`; that must not reach `originalData`.
        context.data.title = 'changed by hook'
      })
      const afterUpdate = vi.fn((context: any) => {
        seen.after = { path: context.originalData.path, title: context.originalData.fields.title }
      })
      const definition = { ...minimalCollection, hooks: { beforeUpdate, afterUpdate } }

      await deleteLocale(buildCtx(db, definition), {
        expectedRevision: 1,
        documentId: 'doc-1',
        locale: 'fr',
      })

      expect(seen.before).toEqual({ path: 'current-path', title: 'Bonjour' })
      expect(seen.after).toEqual({ path: 'current-path', title: 'Bonjour' })
      const context = beforeUpdate.mock.calls[0]?.[0]
      expect(context.data).not.toBe(context.originalData.fields)
      expect(context.deleteLocale).toEqual({ locale: 'fr' })
    })

    it('treats deleting a locale as a version-creating edit that suspends the schedule', async () => {
      const { db, deleteDocumentLocale, getDocumentById, suspendPublishSchedule, auditAppend } =
        createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'current-path',
        _availableVersionLocales: ['en', 'fr'],
        fields: { title: 'Bonjour' },
      })
      suspendPublishSchedule.mockResolvedValue({
        status: 'suspended',
        schedule: publishScheduleRow({
          state: 'needs_reconfirm',
          suspendedAt: new Date(),
          suspendedReason: 'content_edited',
        }),
      })

      await deleteLocale(buildCtx(db), { expectedRevision: 1, documentId: 'doc-1', locale: 'fr' })

      expect(deleteDocumentLocale).toHaveBeenCalledOnce()
      expect(suspendPublishSchedule).toHaveBeenCalledWith({
        reason: 'content_edited',
        documentId: 'doc-1',
        collectionId: 'col-1',
      })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.schedule.suspended' })
      )
    })

    it('classifies a delete-locale afterUpdate failure after the new version commits', async () => {
      const { db, deleteDocumentLocale, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'current-path',
        _availableVersionLocales: ['en', 'fr'],
        fields: { title: 'Bonjour' },
      })
      const definition = {
        ...minimalCollection,
        hooks: { afterUpdate: vi.fn().mockRejectedValue(new Error('search unavailable')) },
      }

      await expect(
        deleteLocale(buildCtx(db, definition), {
          expectedRevision: 1,
          documentId: 'doc-1',
          locale: 'fr',
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-1',
          documentVersionId: 'ver-2',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })
      expect(deleteDocumentLocale).toHaveBeenCalledOnce()
    })

    it('cancels an active schedule as an effect of an ordinary status transition', async () => {
      const { db, getCurrentVersionMetadata, cancelPublishSchedule, auditAppend } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue(metadataRow)
      cancelPublishSchedule.mockResolvedValue(publishScheduleRow())

      await changeDocumentStatus(buildCtx(db), {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      expect(cancelPublishSchedule).toHaveBeenCalledWith({
        documentId: 'doc-1',
        collectionId: 'col-1',
      })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'document.publish.schedule.cancelled' })
      )
    })

    it('resolves cross-collection visibility above storage into a collection-id allowlist', async () => {
      const { db, listPublishSchedules } = createMockDb()
      const secret: CollectionDefinition = {
        ...minimalCollection,
        path: 'secret',
        labels: { singular: 'Secret', plural: 'Secrets' },
      }
      const core = {
        collections: [minimalCollection, secret],
        db,
        getCollectionRecord: (path: string) => ({
          collectionId: path === 'articles' ? 'col-1' : 'col-2',
          version: 1,
          schemaHash: 'test',
        }),
      } as unknown as BylineCore
      const requestContext = createRequestContext({
        actor: new AdminAuth({
          id: TEST_ACTOR_ID,
          abilities: [
            'collections.articles.changeStatus',
            'collections.articles.publish',
            'collections.secret.changeStatus',
          ],
        }),
      })

      await listDocumentPublishSchedules(core, requestContext, { page: 1, pageSize: 20 })

      expect(listPublishSchedules).toHaveBeenCalledWith({
        collectionIds: ['col-1'],
        states: undefined,
        lastAuthorizedBy: undefined,
        page: 1,
        pageSize: 20,
      })
    })
  })

  // -----------------------------------------------------------------------
  // changeDocumentStatus
  // -----------------------------------------------------------------------
  describe('changeDocumentStatus', () => {
    const metadataRow = {
      document_version_id: 'ver-1',
      document_id: 'doc-1',
      collection_id: 'col-1',
      path: 'hello',
      status: 'draft',
      created_at: new Date(),
      updated_at: new Date(),
    }

    it('validates and applies a valid transition', async () => {
      const { db, getCurrentVersionMetadata, setDocumentStatus } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      const ctx = buildCtx(db)

      const result = await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      expect(setDocumentStatus).toHaveBeenCalledWith({
        document_version_id: 'ver-1',
        status: 'published',
      })
      expect(result.previousStatus).toBe('draft')
      expect(result.newStatus).toBe('published')
    })

    it('records a document.status.changed audit row atomically (from → to)', async () => {
      const { db, getCurrentVersionMetadata, auditAppend, withTransaction } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      const ctx = buildCtx(db)

      await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      // The guarded transaction contains a nested status savepoint (docs/07-auth-and-security/02-auditability.md).
      expect(withTransaction).toHaveBeenCalledTimes(2)
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          collectionId: 'col-1',
          actorId: TEST_ACTOR_ID,
          actorRealm: 'admin',
          action: 'document.status.changed',
          field: 'status',
          before: 'draft',
          after: 'published',
        })
      )
    })

    it('throws ERR_NOT_FOUND when document is missing', async () => {
      const { db, getCurrentVersionMetadata } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue(null)
      const ctx = buildCtx(db)

      await expect(
        changeDocumentStatus(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          nextStatus: 'published',
        })
      ).rejects.toSatisfy(
        (err: BylineError) => err instanceof BylineError && err.code === ErrorCodes.NOT_FOUND
      )
    })

    it('throws ERR_INVALID_TRANSITION for an invalid transition', async () => {
      const { db, getCurrentVersionMetadata } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      const ctx = buildCtx(db)

      // draft → archived skips 'published', which is not ±1
      await expect(
        changeDocumentStatus(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          nextStatus: 'archived',
        })
      ).rejects.toSatisfy(
        (err: BylineError) =>
          err instanceof BylineError && err.code === ErrorCodes.INVALID_TRANSITION
      )
    })

    it('invokes beforeStatusChange and afterStatusChange hooks', async () => {
      const callOrder: string[] = []
      const hooks = {
        beforeStatusChange: vi.fn(async () => {
          callOrder.push('before')
        }),
        afterStatusChange: vi.fn(async () => {
          callOrder.push('after')
        }),
      }

      const { db, getCurrentVersionMetadata, setDocumentStatus } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      setDocumentStatus.mockImplementation(async () => {
        callOrder.push('persist')
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      expect(callOrder).toEqual(['before', 'persist', 'after'])
      expect(hooks.beforeStatusChange).toHaveBeenCalledWith(
        expect.objectContaining({
          previousStatus: 'draft',
          nextStatus: 'published',
          documentId: 'doc-1',
          documentVersionId: 'ver-1',
          path: 'current-path',
        })
      )
      expect(hooks.afterStatusChange).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'current-path' })
      )
    })

    it('does not invoke hooks when transition is invalid', async () => {
      const hooks = {
        beforeStatusChange: vi.fn(),
        afterStatusChange: vi.fn(),
      }

      const { db, getCurrentVersionMetadata } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await expect(
        changeDocumentStatus(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          nextStatus: 'archived',
        })
      ).rejects.toSatisfy(
        (err: BylineError) =>
          err instanceof BylineError && err.code === ErrorCodes.INVALID_TRANSITION
      )

      expect(hooks.beforeStatusChange).not.toHaveBeenCalled()
      expect(hooks.afterStatusChange).not.toHaveBeenCalled()
    })

    it('auto-archives other published versions when publishing', async () => {
      const { db, getCurrentVersionMetadata, archivePublishedVersions } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      const ctx = buildCtx(db)

      await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      expect(archivePublishedVersions).toHaveBeenCalledWith({
        document_id: 'doc-1',
        excludeVersionId: 'ver-1',
      })
    })

    it('supports an array of beforeStatusChange and afterStatusChange hooks', async () => {
      const callOrder: string[] = []

      const hooks = {
        beforeStatusChange: [
          vi.fn(async () => {
            callOrder.push('before-1')
          }),
          vi.fn(async () => {
            callOrder.push('before-2')
          }),
        ],
        afterStatusChange: [
          vi.fn(async () => {
            callOrder.push('after-1')
          }),
          vi.fn(async () => {
            callOrder.push('after-2')
          }),
        ],
      }

      const { db, getCurrentVersionMetadata, setDocumentStatus } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({ ...metadataRow })
      setDocumentStatus.mockImplementation(async () => {
        callOrder.push('persist')
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'published',
      })

      expect(callOrder).toEqual(['before-1', 'before-2', 'persist', 'after-1', 'after-2'])
    })
  })

  // -----------------------------------------------------------------------
  // unpublishDocument
  // -----------------------------------------------------------------------
  describe('unpublishDocument', () => {
    it('calls archivePublishedVersions and returns count', async () => {
      const { db, archivePublishedVersions } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockResolvedValue(1)
      const ctx = buildCtx(db)

      const result = await unpublishDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })
      expect(result.archivedCount).toBe(1)
      expect(archivePublishedVersions).toHaveBeenCalledWith({ document_id: 'doc-1' })
    })

    it('records an atomic published to archived status audit when versions change', async () => {
      const { db, archivePublishedVersions, auditAppend, withTransaction } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockResolvedValue(2)

      await unpublishDocument(buildCtx(db), { expectedRevision: 1, documentId: 'doc-1' })

      expect(withTransaction).toHaveBeenCalledOnce()
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          collectionId: 'col-1',
          actorId: TEST_ACTOR_ID,
          actorRealm: 'admin',
          action: 'document.status.changed',
          field: 'status',
          before: 'published',
          after: 'archived',
        })
      )
    })

    it('does not record an audit row when no published version changes', async () => {
      const { db, archivePublishedVersions, auditAppend } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockResolvedValue(0)

      await unpublishDocument(buildCtx(db), { expectedRevision: 1, documentId: 'doc-1' })

      expect(auditAppend).not.toHaveBeenCalled()
    })

    it('does not run afterUnpublish when the atomic audit unit fails', async () => {
      const afterUnpublish = vi.fn()
      const { db, archivePublishedVersions, auditAppend } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockResolvedValue(1)
      auditAppend.mockRejectedValue(new Error('audit failed'))

      await expect(
        unpublishDocument(buildCtx(db, { ...minimalCollection, hooks: { afterUnpublish } }), {
          expectedRevision: 1,
          documentId: 'doc-1',
        })
      ).rejects.toThrow('audit failed')
      expect(afterUnpublish).not.toHaveBeenCalled()
    })

    it('invokes beforeUnpublish and afterUnpublish hooks', async () => {
      const callOrder: string[] = []
      const hooks = {
        beforeUnpublish: vi.fn(async () => {
          callOrder.push('before')
        }),
        afterUnpublish: vi.fn(async () => {
          callOrder.push('after')
        }),
      }

      const { db, archivePublishedVersions } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockImplementation(async () => {
        callOrder.push('archive')
        return 2
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await unpublishDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(callOrder).toEqual(['before', 'archive', 'after'])
      expect(hooks.beforeUnpublish).toHaveBeenCalledWith(
        expect.objectContaining({ documentId: 'doc-1', path: 'current-path' })
      )
      expect(hooks.afterUnpublish).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          archivedCount: 2,
          path: 'current-path',
        })
      )
    })

    it('works when no hooks are defined', async () => {
      const { db, archivePublishedVersions } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockResolvedValue(0)
      const ctx = buildCtx(db)

      const result = await unpublishDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })
      expect(result.archivedCount).toBe(0)
    })

    it('supports an array of beforeUnpublish and afterUnpublish hooks', async () => {
      const callOrder: string[] = []

      const hooks = {
        beforeUnpublish: [
          vi.fn(async () => {
            callOrder.push('before-1')
          }),
          vi.fn(async () => {
            callOrder.push('before-2')
          }),
        ],
        afterUnpublish: [
          vi.fn(async () => {
            callOrder.push('after-1')
          }),
          vi.fn(async () => {
            callOrder.push('after-2')
          }),
        ],
      }

      const { db, archivePublishedVersions } = createMockDb()
      vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
        document_id: 'doc-1',
        document_version_id: 'ver-1',
        status: 'published',
        path: 'current-path',
        fields: {},
      })
      archivePublishedVersions.mockImplementation(async () => {
        callOrder.push('archive')
        return 2
      })

      const definition = { ...minimalCollection, hooks }
      const ctx = buildCtx(db, definition)

      await unpublishDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(callOrder).toEqual(['before-1', 'before-2', 'archive', 'after-1', 'after-2'])
    })
  })

  // -----------------------------------------------------------------------
  // deleteDocument
  // -----------------------------------------------------------------------
  describe('deleteDocument', () => {
    it('invokes beforeDelete / afterDelete with the document path', async () => {
      const beforeDelete = vi.fn()
      const afterDelete = vi.fn()
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'doc-to-delete',
        fields: {},
      })

      const definition = { ...minimalCollection, hooks: { beforeDelete, afterDelete } }
      const ctx = buildCtx(db, definition)

      await deleteDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(beforeDelete).toHaveBeenCalledWith(
        expect.objectContaining({ documentId: 'doc-1', path: 'doc-to-delete' })
      )
      expect(afterDelete).toHaveBeenCalledWith(
        expect.objectContaining({ documentId: 'doc-1', path: 'doc-to-delete' })
      )
    })

    it('records a document.deleted audit row atomically with the soft-delete', async () => {
      const { db, getDocumentById, softDeleteDocument, auditAppend, withTransaction } =
        createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'doc-to-delete',
        fields: {},
      })
      const ctx = buildCtx(db)

      await deleteDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(withTransaction).toHaveBeenCalledOnce()
      expect(softDeleteDocument).toHaveBeenCalledWith({ document_id: 'doc-1' })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          collectionId: 'col-1',
          actorRealm: 'admin',
          action: 'document.deleted',
        })
      )
    })

    it('rejects a beforeDelete failure without soft-deleting the document', async () => {
      const beforeDelete = vi.fn(async () => {
        throw new Error('pre-commit hook failed')
      })
      const afterDelete = vi.fn()
      const { db, getDocumentById, softDeleteDocument } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'doc-to-delete',
        fields: {},
      })
      const definition = { ...minimalCollection, hooks: { beforeDelete, afterDelete } }

      await expect(
        deleteDocument(buildCtx(db, definition), { expectedRevision: 1, documentId: 'doc-1' })
      ).rejects.toThrow('pre-commit hook failed')

      expect(softDeleteDocument).not.toHaveBeenCalled()
      expect(afterDelete).not.toHaveBeenCalled()
    })

    it('retains stored files when soft-deleting an upload-capable document', async () => {
      const { db, getDocumentById } = createMockDb()
      const upload = { mimeTypes: ['application/pdf'], maxFileSize: 1024 }
      const definition: CollectionDefinition = {
        ...minimalCollection,
        fields: [
          { name: 'cover', label: 'Cover', type: 'image', upload },
          {
            name: 'files',
            label: 'Files',
            type: 'array',
            fields: [
              {
                name: 'filesGroup',
                type: 'group',
                fields: [{ name: 'publicationFile', label: 'File', type: 'file', upload }],
              },
            ],
          },
        ],
      }
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'doc-to-delete',
        fields: {
          cover: {
            storagePath: 'covers/original.jpg',
            variants: [{ storagePath: 'covers/thumb.avif' }],
          },
          files: [
            { filesGroup: { publicationFile: { storagePath: 'files/a.pdf' } } },
            { filesGroup: { publicationFile: null } },
            { filesGroup: { publicationFile: { storagePath: 'files/b.pdf' } } },
          ],
        },
      })
      const storageDelete = vi.fn().mockResolvedValue(undefined)
      const ctx = {
        ...buildCtx(db, definition),
        storage: { delete: storageDelete } as any,
      }

      await deleteDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(getDocumentById).toHaveBeenCalledWith(expect.objectContaining({ reconstruct: true }))
      expect(storageDelete).not.toHaveBeenCalled()
    })

    it('returns only allowlisted failures and keeps raw details in internal logs', async () => {
      const { db, getDocumentById } = createMockDb()
      const upload = { mimeTypes: ['application/pdf'], maxFileSize: 1024 }
      const hookError = Object.assign(new Error('hook leaked private/hooks/search.ts'), {
        code: 'ERR_SEARCH',
      })
      const definition: CollectionDefinition = {
        ...minimalCollection,
        fields: [{ name: 'file', label: 'File', type: 'file', upload }],
        hooks: {
          afterDelete: async () => {
            throw hookError
          },
        },
      }
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        path: 'doc-to-delete',
        fields: {
          file: {
            storagePath: 'private/original.pdf',
            variants: [
              { storagePath: 'private/preview.pdf' },
              { storagePath: 'private/thumbnail.pdf' },
            ],
          },
        },
      })
      const storageDelete = vi.fn(async (storagePath: string) => {
        if (storagePath === 'private/original.pdf') {
          throw Object.assign(new Error('storage unavailable'), { code: ErrorCodes.STORAGE })
        }
        if (storagePath === 'private/thumbnail.pdf') throw new Error('cleanup failed')
      })
      const ctx = {
        ...buildCtx(db, definition),
        storage: { delete: storageDelete } as any,
        logger: { ...noopLogger, error: vi.fn() },
      }

      const result = await deleteDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })

      expect(storageDelete).not.toHaveBeenCalled()
      expect(result).toEqual({
        affectedDocuments: [{ documentId: 'doc-1', revision: 2 }],
        scheduledPublicationsNeedReconfirmation: false,
        documentId: 'doc-1',
        revision: 2,
        deletedVersionCount: 1,
        outcome: 'committed-with-side-effect-failures',
        sideEffectFailures: [{ phase: 'afterDelete', code: 'ERR_UNHANDLED' }],
      })
      const serializedResult = JSON.stringify(result)
      expect(serializedResult).not.toContain('hook leaked')
      expect(serializedResult).not.toContain('private/')
      expect(serializedResult).not.toContain('ERR_SEARCH')
      expect(ctx.logger.error).toHaveBeenCalledTimes(2)
      expect(ctx.logger.error).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ err: hookError, documentId: 'doc-1' }),
        'afterDelete hook failed after document delete'
      )
      expect(ctx.logger.error).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          documentId: 'doc-1',
          sideEffectFailures: [{ phase: 'afterDelete', code: 'ERR_UNHANDLED' }],
        }),
        'post-commit delete side effects failed'
      )
    })
  })

  // -----------------------------------------------------------------------
  // updateDocumentSystemFields (audited, non-versioned)
  // -----------------------------------------------------------------------
  describe('updateDocumentSystemFields', () => {
    function setupDoc(getDocumentSystemFieldsForUpdate: any, overrides?: Record<string, any>) {
      getDocumentSystemFieldsForUpdate.mockResolvedValue({
        path: 'old-slug',
        source_locale: 'en',
        availableLocales: ['en'],
        ...overrides,
      })
    }

    it('records document.path.changed when the path actually changes', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend, withTransaction } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const ctx = buildCtx(db)

      const result = await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        path: 'new-slug',
      })

      expect(withTransaction).toHaveBeenCalledOnce()
      expect(result).toMatchObject({
        changed: true,
        pathChanged: true,
        availableLocalesChanged: false,
        path: 'new-slug',
      })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'document.path.changed',
          field: 'path',
          before: 'old-slug',
          after: 'new-slug',
        })
      )
    })

    it('describes a system-field path conflict as ownership by a live document', async () => {
      const { db, getDocumentSystemFieldsForUpdate } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      ;(db.commands.documents.updateDocumentPath as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        pathUniqueViolation()
      )
      const ctx = buildCtx(db)

      await expect(
        updateDocumentSystemFields(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          path: 'new-slug',
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.PATH_CONFLICT,
        message:
          'cannot update this document to path "new-slug" because a live document already uses it in this collection (locale: en)',
        details: {
          path: 'new-slug',
          locale: 'en',
          constraint: 'idx_document_paths_collection_locale_path',
        },
      })
    })

    it('does not write, audit, or fire the hook when the path is unchanged', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend, withTransaction } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const afterSystemFieldsChange = vi.fn()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      const result = await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        path: 'old-slug',
      })

      expect(result).toMatchObject({ changed: false, pathChanged: false })
      expect(db.commands.documents.updateDocumentPath).not.toHaveBeenCalled()
      expect(withTransaction).toHaveBeenCalledOnce()
      expect(auditAppend).not.toHaveBeenCalled()
      expect(afterSystemFieldsChange).not.toHaveBeenCalled()
    })

    it('records document.locales.changed with before/after sets', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const ctx = buildCtx(db)

      const result = await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        availableLocales: ['en', 'fr'],
      })

      expect(result).toMatchObject({
        changed: true,
        pathChanged: false,
        availableLocalesChanged: true,
        availableLocalesWritten: true,
      })
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'document.locales.changed',
          field: 'availableLocales',
          before: ['en'],
          after: ['en', 'fr'],
        })
      )
    })

    it('treats reordered and duplicated locale values as a no-op set', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend, withTransaction } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate, { availableLocales: ['en', 'fr'] })
      const afterSystemFieldsChange = vi.fn()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      const result = await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        availableLocales: ['fr', 'en', 'fr'],
      })

      expect(result).toMatchObject({ changed: false, availableLocalesChanged: false })
      expect(db.commands.documents.setDocumentAvailableLocales).not.toHaveBeenCalled()
      expect(withTransaction).toHaveBeenCalledOnce()
      expect(auditAppend).not.toHaveBeenCalled()
      expect(afterSystemFieldsChange).not.toHaveBeenCalled()
    })

    it('fires ordered hooks after commit with previous and current field snapshots', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend, withTransaction } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const order: string[] = []
      vi.mocked(db.commands.documents.updateDocumentPath).mockImplementation(async () => {
        order.push('path-write')
      })
      vi.mocked(db.commands.documents.setDocumentAvailableLocales).mockImplementation(async () => {
        order.push('locales-write')
      })
      auditAppend.mockImplementation(async () => {
        order.push('audit')
        return { id: 'audit-1' }
      })
      withTransaction.mockImplementation(async (fn) => {
        order.push('transaction:start')
        const value = await fn()
        order.push('transaction:commit')
        return value
      })
      const firstHook = vi.fn(async () => {
        order.push('hook:first')
      })
      const secondHook = vi.fn(async () => {
        order.push('hook:second')
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange: [firstHook, secondHook] },
      })

      await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        path: 'new-slug',
        availableLocales: ['fr', 'en', 'fr'],
      })

      expect(order).toEqual([
        'transaction:start',
        'path-write',
        'audit',
        'locales-write',
        'audit',
        'transaction:commit',
        'hook:first',
        'hook:second',
      ])
      expect(firstHook).toHaveBeenCalledWith({
        documentId: 'doc-1',
        collectionPath: 'articles',
        requested: { path: true, availableLocales: true },
        changed: { path: true, availableLocales: true },
        reconciliation: false,
        previousPath: 'old-slug',
        currentPath: 'new-slug',
        previousAvailableLocales: ['en'],
        currentAvailableLocales: ['fr', 'en'],
      })
    })

    it('does not fire side-effect hooks when the audited transaction fails', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const afterSystemFieldsChange = vi.fn()
      auditAppend.mockRejectedValue(new Error('audit failed'))
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      await expect(
        updateDocumentSystemFields(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          path: 'new-slug',
        })
      ).rejects.toThrow('audit failed')

      expect(db.commands.documents.updateDocumentPath).toHaveBeenCalledOnce()
      expect(afterSystemFieldsChange).not.toHaveBeenCalled()
    })

    it('propagates an after-hook failure without folding it into the committed transaction', async () => {
      const { db, getDocumentSystemFieldsForUpdate, withTransaction } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      let committed = false
      withTransaction.mockImplementation(async (fn) => {
        const value = await fn()
        committed = true
        return value
      })
      const afterSystemFieldsChange = vi.fn(async () => {
        expect(committed).toBe(true)
        throw new Error('cache unavailable')
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      await expect(
        updateDocumentSystemFields(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          availableLocales: ['en', 'fr'],
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: { revision: 2 },
      })

      expect(committed).toBe(true)
      expect(db.commands.documents.setDocumentAvailableLocales).toHaveBeenCalledOnce()
      expect(afterSystemFieldsChange).toHaveBeenCalledOnce()
    })

    it('re-runs reconciliation on an explicit no-op retry after a committed hook failure', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const afterSystemFieldsChange = vi
        .fn()
        .mockRejectedValueOnce(new Error('search unavailable'))
        .mockResolvedValue(undefined)
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      await expect(
        updateDocumentSystemFields(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          path: 'new-slug',
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: { revision: 2 },
      })

      setupDoc(getDocumentSystemFieldsForUpdate, { path: 'new-slug' })
      const retry = await updateDocumentSystemFields(ctx, {
        expectedRevision: 2,
        documentId: 'doc-1',
        path: 'new-slug',
        reconcile: true,
      })

      expect(retry).toMatchObject({ changed: false, reconciliation: true })
      expect(db.commands.documents.updateDocumentPath).toHaveBeenCalledOnce()
      expect(auditAppend).toHaveBeenCalledOnce()
      expect(afterSystemFieldsChange).toHaveBeenCalledTimes(2)
      expect(afterSystemFieldsChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          requested: { path: true, availableLocales: false },
          changed: { path: false, availableLocales: false },
          reconciliation: true,
          previousPath: 'new-slug',
          currentPath: 'new-slug',
        })
      )
    })

    it('re-runs reconciliation on a no-op locale-only retry after a committed hook failure', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate)
      const afterSystemFieldsChange = vi
        .fn()
        .mockRejectedValueOnce(new Error('search unavailable'))
        .mockResolvedValue(undefined)
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      await expect(
        updateDocumentSystemFields(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          availableLocales: ['en', 'fr'],
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: { revision: 2 },
      })

      // The committed locale set stays; the retry writes nothing new.
      setupDoc(getDocumentSystemFieldsForUpdate, { availableLocales: ['en', 'fr'] })
      const retry = await updateDocumentSystemFields(ctx, {
        expectedRevision: 2,
        documentId: 'doc-1',
        availableLocales: ['en', 'fr'],
        reconcile: true,
      })

      expect(retry).toMatchObject({ changed: false, reconciliation: true })
      expect(db.commands.documents.setDocumentAvailableLocales).toHaveBeenCalledOnce()
      expect(db.commands.documents.createDocumentVersion).not.toHaveBeenCalled()
      expect(auditAppend).toHaveBeenCalledOnce()
      expect(afterSystemFieldsChange).toHaveBeenCalledTimes(2)
      expect(afterSystemFieldsChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          requested: { path: false, availableLocales: true },
          changed: { path: false, availableLocales: false },
          reconciliation: true,
          previousAvailableLocales: ['en', 'fr'],
          currentAvailableLocales: ['en', 'fr'],
        })
      )
    })

    it('does not invoke the hook for a plain no-op locale write', async () => {
      const { db, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      setupDoc(getDocumentSystemFieldsForUpdate, { availableLocales: ['en', 'fr'] })
      const afterSystemFieldsChange = vi.fn()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      const result = await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        availableLocales: ['fr', 'en', 'fr'],
      })

      expect(result).toMatchObject({ changed: false })
      expect(db.commands.documents.setDocumentAvailableLocales).not.toHaveBeenCalled()
      expect(auditAppend).not.toHaveBeenCalled()
      expect(afterSystemFieldsChange).not.toHaveBeenCalled()
    })

    it('uses the locked transaction snapshot for audit and invalidation payloads', async () => {
      const { db, getDocumentById, getDocumentSystemFieldsForUpdate, auditAppend } = createMockDb()
      getDocumentById.mockResolvedValue({
        path: 'stale-path',
        source_locale: 'en',
        availableLocales: ['en'],
      })
      setupDoc(getDocumentSystemFieldsForUpdate, {
        path: 'concurrent-path',
        availableLocales: ['en', 'fr'],
      })
      const afterSystemFieldsChange = vi.fn()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        hooks: { afterSystemFieldsChange },
      })

      await updateDocumentSystemFields(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        path: 'final-path',
        availableLocales: ['de'],
      })

      expect(getDocumentById).not.toHaveBeenCalled()
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({ field: 'path', before: 'concurrent-path', after: 'final-path' })
      )
      expect(auditAppend).toHaveBeenCalledWith(
        expect.objectContaining({
          field: 'availableLocales',
          before: ['en', 'fr'],
          after: ['de'],
        })
      )
      expect(afterSystemFieldsChange).toHaveBeenCalledWith(
        expect.objectContaining({
          previousPath: 'concurrent-path',
          currentPath: 'final-path',
          previousAvailableLocales: ['en', 'fr'],
          currentAvailableLocales: ['de'],
        })
      )
    })
  })

  // -----------------------------------------------------------------------
  // restoreDocumentVersion
  // -----------------------------------------------------------------------
  describe('restoreDocumentVersion', () => {
    function setupRestore(opts?: {
      sourceFields?: Record<string, any>
      sourceDocumentId?: string
      currentVersionId?: string
      currentPath?: string
    }) {
      const sourceDocumentId = opts?.sourceDocumentId ?? 'doc-1'
      const currentVersionId = opts?.currentVersionId ?? 'ver-current'
      const sourceVersionId = 'ver-source'
      const currentPath = opts?.currentPath ?? 'sticky-path'
      const sourceFields = opts?.sourceFields ?? {
        title: { en: 'Old EN', fr: 'Vieux FR' },
      }

      const mocks = createMockDb()
      const { db } = mocks

      vi.mocked(db.queries.documents.getDocumentByVersion).mockResolvedValue({
        document_version_id: sourceVersionId,
        document_id: sourceDocumentId,
        path: 'long-ago-path',
        status: 'archived',
        fields: sourceFields,
      })
      mocks.getCurrentVersionMetadata.mockResolvedValue({
        document_version_id: currentVersionId,
        document_id: 'doc-1',
        collection_id: 'col-1',
        path: currentPath,
        status: 'published',
        created_at: new Date(),
        updated_at: new Date(),
      })
      mocks.getDocumentById.mockResolvedValue({
        document_version_id: currentVersionId,
        path: currentPath,
        status: 'published',
        fields: { title: 'Currently Published' },
      })
      mocks.createDocumentVersion.mockResolvedValue({
        document: { id: 'ver-restored', document_id: 'doc-1' },
        fieldCount: 5,
      })

      return { ...mocks, sourceVersionId, currentVersionId, sourceFields, currentPath }
    }

    it('reads the source with locale: "all" and re-emits via createDocumentVersion', async () => {
      const { db, createDocumentVersion, sourceVersionId, sourceFields, currentVersionId } =
        setupRestore()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })

      const result = await restoreDocumentVersion(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceVersionId,
      })

      expect(db.queries.documents.getDocumentByVersion).toHaveBeenCalledWith({
        document_version_id: sourceVersionId,
        locale: 'all',
      })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
      const call = createDocumentVersion.mock.calls[0]?.[0]
      expect(call.action).toBe('restore')
      expect(call.locale).toBe('all')
      expect(call.documentData).toEqual(sourceFields)
      expect(call.previousVersionId).toBe(currentVersionId)
      expect(result).toEqual({
        documentId: 'doc-1',
        documentVersionId: 'ver-restored',
        revision: 2,
        sourceVersionId,
      })
    })

    describe('exemption from field validation', () => {
      // A historical version cannot be corrected through ordinary editing
      // before it is restored, and both the schema and the validation rules
      // may have moved since it was written. Enforcing today's rules would
      // make that content permanently unrecoverable.
      const tightened: CollectionDefinition = {
        ...minimalCollection,
        fields: [
          { name: 'title', type: 'text', localized: true },
          { name: 'summary', type: 'text', label: 'Summary' },
        ],
      }

      it('restores a version that predates a required field and reports it', async () => {
        const { db, createDocumentVersion, sourceVersionId } = setupRestore()
        const result = await restoreDocumentVersion(buildCtx(db, tightened), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })

        expect(createDocumentVersion).toHaveBeenCalledOnce()
        expect(result.validationIssues).toEqual([
          { field: 'summary', message: 'Summary is required', kind: 'required' },
        ])
      })

      it('restores content that fails a rule the schema never changed', async () => {
        // The corrected email rule is the concrete case: a version written
        // when the rule was inert must stay restorable.
        const emailCollection: CollectionDefinition = {
          ...minimalCollection,
          fields: [
            { name: 'title', type: 'text', localized: true },
            {
              name: 'contact',
              type: 'text',
              validation: { rules: [{ type: 'email', value: true }] },
            },
          ],
        }
        const { db, createDocumentVersion, sourceVersionId } = setupRestore({
          sourceFields: { title: { en: 'Old EN' }, contact: 'not-an-email' },
        })

        const result = await restoreDocumentVersion(buildCtx(db, emailCollection), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })

        expect(createDocumentVersion).toHaveBeenCalledOnce()
        expect(result.validationIssues?.map((issue) => issue.field)).toEqual(['contact'])
        expect(result.validationIssues?.[0]?.kind).toBe('invalid')
      })

      it('restores into a published default status, republishing invalid content', async () => {
        // Accepted recovery semantics, not a guarantee about restored content.
        const publishedOnly: CollectionDefinition = {
          ...tightened,
          workflow: {
            statuses: [
              { name: 'draft', label: 'Draft' },
              { name: 'published', label: 'Published' },
              { name: 'archived', label: 'Archived' },
            ],
            defaultStatus: 'published',
          },
        }
        const { db, createDocumentVersion, sourceVersionId } = setupRestore()

        const result = await restoreDocumentVersion(buildCtx(db, publishedOnly), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })

        expect(createDocumentVersion.mock.calls[0]?.[0].status).toBe('published')
        expect(result.validationIssues?.map((issue) => issue.field)).toEqual(['summary'])
      })

      it('omits validationIssues when the source satisfies the current rules', async () => {
        const { db, sourceVersionId } = setupRestore({
          sourceFields: { title: { en: 'Old EN' }, summary: 'Present' },
        })
        const result = await restoreDocumentVersion(buildCtx(db, tightened), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })
        expect(result.validationIssues).toBeUndefined()
      })

      it('is not blocked by a validator that throws on the historical shape', async () => {
        // The diagnostic pass runs schema-author code against data it may not
        // anticipate. An exception there must not abort recovery.
        const throwing: CollectionDefinition = {
          ...minimalCollection,
          fields: [
            { name: 'title', type: 'text', localized: true },
            {
              name: 'slug',
              type: 'text',
              optional: true,
              validate: (value: any) => (value.trim() === '' ? 'empty' : undefined),
            },
          ],
        }
        const { db, createDocumentVersion, sourceVersionId } = setupRestore()

        const result = await restoreDocumentVersion(buildCtx(db, throwing), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })

        expect(createDocumentVersion).toHaveBeenCalledOnce()
        expect(result.validationIssues?.map((issue) => issue.field)).toEqual(['slug'])
        expect(result.validationIssues?.[0]?.message).toBe('slug: could not be validated')
      })

      it('does not extend the exemption to duplication', async () => {
        // Duplicate reads the current version, which the editor can open and
        // correct, so it keeps the gate.
        const { db } = setupRestore()
        vi.mocked(db.queries.documents.getDocumentById).mockResolvedValue({
          document_version_id: 'ver-current',
          document_id: 'doc-1',
          path: 'sticky-path',
          status: 'published',
          fields: { title: { en: 'Current' } },
        } as any)

        await expect(
          duplicateDocument(buildCtx(db, tightened), {
            expectedRevision: 1,
            sourceDocumentId: 'doc-1',
          })
        ).rejects.toThrow('Some document fields are invalid')
      })
    })

    it('hard-defaults the new version status to the workflow default (never inherits source status)', async () => {
      const { db, createDocumentVersion, sourceVersionId } = setupRestore()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })

      await restoreDocumentVersion(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceVersionId,
      })

      // Source version was 'archived'; default status for minimalCollection is 'draft'.
      expect(createDocumentVersion.mock.calls[0]?.[0].status).toBe('draft')
    })

    it('does not pass path on restore — the existing path row is sticky', async () => {
      const { db, createDocumentVersion, sourceVersionId } = setupRestore({
        currentPath: 'sticky-path',
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })

      await restoreDocumentVersion(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceVersionId,
      })

      // Restore never changes a document's path: the existing
      // byline_document_paths row carries forward unchanged. The storage
      // primitive only writes to document_paths when `path` is supplied.
      expect(createDocumentVersion.mock.calls[0]?.[0].path).toBeUndefined()
    })

    it('rejects when the source version belongs to a different document', async () => {
      const { db, sourceVersionId, createDocumentVersion } = setupRestore({
        sourceDocumentId: 'doc-OTHER',
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })

      try {
        await restoreDocumentVersion(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })
        expect.fail('expected ERR_VALIDATION')
      } catch (err) {
        expect(err).toBeInstanceOf(BylineError)
        expect((err as BylineError).code).toBe(ErrorCodes.VALIDATION)
      }
      expect(createDocumentVersion).not.toHaveBeenCalled()
    })

    it('rejects when the source is already the current version', async () => {
      const sourceVersionId = 'ver-source'
      const mocks = createMockDb()
      const { db } = mocks
      vi.mocked(db.queries.documents.getDocumentByVersion).mockResolvedValue({
        document_version_id: sourceVersionId,
        document_id: 'doc-1',
        path: 'p',
        status: 'draft',
        fields: {},
      })
      mocks.getCurrentVersionMetadata.mockResolvedValue({
        document_version_id: sourceVersionId, // SAME as source
        document_id: 'doc-1',
        collection_id: 'col-1',
        path: 'p',
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
      })
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })

      try {
        await restoreDocumentVersion(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })
        expect.fail('expected ERR_INVALID_TRANSITION')
      } catch (err) {
        expect((err as BylineError).code).toBe(ErrorCodes.INVALID_TRANSITION)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('fires beforeUpdate / afterUpdate with restore: { sourceVersionId } context', async () => {
      const beforeUpdate = vi.fn()
      const afterUpdate = vi.fn()
      const { db, sourceVersionId } = setupRestore()
      const definition = {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text' as const, localized: true }],
        hooks: { beforeUpdate, afterUpdate },
      }
      const ctx = buildCtx(db, definition)

      await restoreDocumentVersion(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceVersionId,
      })

      expect(beforeUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          collectionPath: 'articles',
          restore: { sourceVersionId },
          originalData: expect.objectContaining({
            fields: expect.objectContaining({ title: 'Currently Published' }),
          }),
        })
      )
      expect(afterUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          documentId: 'doc-1',
          documentVersionId: 'ver-restored',
          // Sticky path comes from the current version's envelope, not the source.
          path: 'sticky-path',
          restore: { sourceVersionId },
        })
      )
    })

    it('classifies a restore afterUpdate failure after the restored version commits', async () => {
      const { db, sourceVersionId, createDocumentVersion } = setupRestore()
      const definition = {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text' as const, localized: true }],
        hooks: { afterUpdate: vi.fn().mockRejectedValue(new Error('search unavailable')) },
      }

      await expect(
        restoreDocumentVersion(buildCtx(db, definition), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-1',
          documentVersionId: 'ver-restored',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('throws ERR_FORBIDDEN when actor lacks collections.<path>.update', async () => {
      const { db, sourceVersionId } = setupRestore()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })
      const actor = new AdminAuth({
        id: 'editor',
        abilities: ['collections.articles.read'],
      })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await restoreDocumentVersion(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceVersionId,
        })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
        expect((err as AuthError).message).toContain('collections.articles.update')
      }
    })

    it('permits restore when actor holds only collections.<path>.update (no separate restore verb needed)', async () => {
      const { db, createDocumentVersion, sourceVersionId } = setupRestore()
      const ctx = buildCtx(db, {
        ...minimalCollection,
        fields: [{ name: 'title', type: 'text', localized: true }],
      })
      const actor = new AdminAuth({
        id: 'editor',
        abilities: ['collections.articles.update', 'collections.articles.read'],
      })
      ctx.requestContext = createRequestContext({ actor })

      await restoreDocumentVersion(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceVersionId,
      })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })
  })

  // -----------------------------------------------------------------------
  // duplicateDocument
  // -----------------------------------------------------------------------
  describe('duplicateDocument', () => {
    /** Collection with a localized title (drives the per-locale suffix path). */
    const localizedCollection: CollectionDefinition = {
      path: 'articles',
      labels: { singular: 'Article', plural: 'Articles' },
      useAsTitle: 'title',
      useAsPath: 'title',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'tagline', type: 'text' },
      ],
    }

    /** Helper: seed the source read with `locale: 'all'`. */
    function setupSource(
      mocks: ReturnType<typeof createMockDb>,
      opts?: {
        sourceFields?: Record<string, any>
        sourceDocumentId?: string
      }
    ) {
      const sourceDocumentId = opts?.sourceDocumentId ?? 'doc-source'
      const sourceFields = opts?.sourceFields ?? {
        title: { en: 'Hello', fr: 'Bonjour' },
        tagline: 'A tagline',
      }
      mocks.getDocumentById.mockResolvedValue({
        document_version_id: 'ver-source',
        document_id: sourceDocumentId,
        path: 'hello',
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
        fields: sourceFields,
      })
      mocks.createDocumentVersion.mockResolvedValue({
        document: { id: 'ver-new', document_id: 'doc-new' },
        fieldCount: 5,
      })
      return { sourceDocumentId, sourceFields }
    }

    it('reads the source with locale: "all" and writes via createDocumentVersion with locale: "all", action: "create", no documentId', async () => {
      const mocks = createMockDb()
      const { sourceDocumentId } = setupSource(mocks)
      const ctx = buildCtx(mocks.db, localizedCollection)

      const result = await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId })

      expect(mocks.getDocumentById).toHaveBeenCalledWith(
        expect.objectContaining({
          collection_id: 'col-1',
          document_id: sourceDocumentId,
          locale: 'all',
          reconstruct: true,
          lenient: true,
        })
      )
      expect(mocks.createDocumentVersion).toHaveBeenCalledOnce()
      const call = mocks.createDocumentVersion.mock.calls[0]?.[0]
      expect(call.action).toBe('create')
      expect(call.locale).toBe('all')
      expect(call.documentId).toBeUndefined()
      expect(result.documentId).toBe('doc-new')
      expect(result.documentVersionId).toBe('ver-new')
      expect(result.sourceDocumentId).toBe(sourceDocumentId)
      expect(result.pathRetried).toBe(false)
    })

    it('appends " (copy)" to every locale of a localized useAsTitle field', async () => {
      const mocks = createMockDb()
      setupSource(mocks, {
        sourceFields: {
          title: { en: 'Hello', fr: 'Bonjour' },
          tagline: 'A tagline',
        },
      })
      const ctx = buildCtx(mocks.db, localizedCollection)

      await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })

      const call = mocks.createDocumentVersion.mock.calls[0]?.[0]
      expect(call.documentData.title).toEqual({
        en: 'Hello (copy)',
        fr: 'Bonjour (copy)',
      })
      // Non-title fields pass through untouched.
      expect(call.documentData.tagline).toBe('A tagline')
    })

    it('appends " (copy)" once to a non-localized useAsTitle field', async () => {
      const nonLocalizedCollection: CollectionDefinition = {
        ...localizedCollection,
        fields: [
          { name: 'title', type: 'text' },
          { name: 'tagline', type: 'text' },
        ],
      }
      const mocks = createMockDb()
      setupSource(mocks, {
        sourceFields: {
          title: 'Hello',
          tagline: 'A tagline',
        },
      })
      const ctx = buildCtx(mocks.db, nonLocalizedCollection)

      await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })

      const call = mocks.createDocumentVersion.mock.calls[0]?.[0]
      expect(call.documentData.title).toBe('Hello (copy)')
    })

    it('derives the candidate path from the default-locale suffixed title', async () => {
      const mocks = createMockDb()
      setupSource(mocks, {
        sourceFields: {
          title: { en: 'Hello World', fr: 'Bonjour Monde' },
          tagline: 'A tagline',
        },
      })
      const ctx = buildCtx(mocks.db, localizedCollection)

      const result = await duplicateDocument(ctx, {
        expectedRevision: 1,
        sourceDocumentId: 'doc-source',
      })

      const call = mocks.createDocumentVersion.mock.calls[0]?.[0]
      // Default locale is 'en'; "Hello World (copy)" slugifies to "hello-world-copy".
      expect(call.path).toBe('hello-world-copy')
      expect(result.newPath).toBe('hello-world-copy')
    })

    it('strips _id identities but preserves block types when duplicating', async () => {
      const mocks = createMockDb()
      setupSource(mocks, {
        sourceFields: {
          title: { en: 'Hello', fr: 'Bonjour' },
          tagline: 'A tagline',
          sections: [
            {
              _id: 'section-id-1',
              _type: 'section',
              heading: 'Intro',
              blocks: [
                { _id: 'block-id-1', _type: 'photoBlock', display: 'wide' },
                { _id: 'block-id-2', _type: 'textBlock', body: 'inner' },
              ],
            },
          ],
        },
      })
      const ctx = buildCtx(mocks.db, localizedCollection)

      await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })

      const call = mocks.createDocumentVersion.mock.calls[0]?.[0]
      const sections = call.documentData.sections as any[]
      expect(sections[0]._id).toBeUndefined()
      expect(sections[0]._type).toBe('section')
      expect(sections[0].blocks[0]._type).toBe('photoBlock')
      expect(sections[0].blocks[1]._type).toBe('textBlock')
      expect(sections[0].blocks[0]._id).toBeUndefined()
      expect(sections[0].blocks[1]._id).toBeUndefined()
      // Content survives — only meta is stripped.
      expect(sections[0].heading).toBe('Intro')
      expect(sections[0].blocks[0].display).toBe('wide')
    })

    it('does not mutate the source object returned by getDocumentById (deep-clones before suffix / strip)', async () => {
      const originalFields = {
        title: { en: 'Hello', fr: 'Bonjour' },
        tagline: 'A tagline',
        sections: [{ _id: 'sec-1', heading: 'Intro' }],
      }
      const mocks = createMockDb()
      mocks.getDocumentById.mockResolvedValue({
        document_version_id: 'ver-source',
        document_id: 'doc-source',
        path: 'hello',
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
        fields: originalFields,
      })
      mocks.createDocumentVersion.mockResolvedValue({
        document: { id: 'ver-new', document_id: 'doc-new' },
        fieldCount: 5,
      })
      const ctx = buildCtx(mocks.db, localizedCollection)

      await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })

      // Source title should be unchanged in memory.
      expect(originalFields.title).toEqual({ en: 'Hello', fr: 'Bonjour' })
      expect(originalFields.sections[0]?._id).toBe('sec-1')
    })

    it('retries once with a short-UUID suffix when the candidate path collides', async () => {
      const mocks = createMockDb()
      setupSource(mocks)
      const ctx = buildCtx(mocks.db, localizedCollection)

      // First call: throw a raw path unique violation. The lifecycle maps it
      // to ERR_PATH_CONFLICT, then the duplicate retry classifier handles it.
      let attempt = 0
      mocks.createDocumentVersion.mockImplementation(() => {
        attempt += 1
        if (attempt === 1) {
          return Promise.reject(pathUniqueViolation())
        }
        return Promise.resolve({
          document: { id: 'ver-new', document_id: 'doc-new' },
          fieldCount: 5,
        })
      })

      const result = await duplicateDocument(ctx, {
        expectedRevision: 1,
        sourceDocumentId: 'doc-source',
      })

      expect(mocks.createDocumentVersion).toHaveBeenCalledTimes(2)
      const firstPath = mocks.createDocumentVersion.mock.calls[0]?.[0].path as string
      const retryPath = mocks.createDocumentVersion.mock.calls[1]?.[0].path as string
      expect(retryPath.startsWith(`${firstPath}-`)).toBe(true)
      // 4-char UUID slice
      expect(retryPath.length).toBe(firstPath.length + 5)
      expect(result.pathRetried).toBe(true)
      expect(result.newPath).toBe(retryPath)
    })

    it('only retries once — a second conflict propagates to the caller', async () => {
      const mocks = createMockDb()
      setupSource(mocks)
      const ctx = buildCtx(mocks.db, localizedCollection)

      // Both attempts throw raw path unique violations, exercising both
      // duplicateDocument conflict-mapping calls.
      mocks.createDocumentVersion.mockImplementation(() => {
        return Promise.reject(pathUniqueViolation())
      })

      let thrown: unknown
      try {
        await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })
      } catch (err) {
        thrown = err
      }

      const retryPath = mocks.createDocumentVersion.mock.calls[1]?.[0].path as string
      expect(thrown).toMatchObject({
        code: ErrorCodes.PATH_CONFLICT,
        message: `cannot duplicate this document to path "${retryPath}" because a live document already uses it in this collection (locale: en)`,
        details: {
          path: retryPath,
          locale: 'en',
          constraint: 'idx_document_paths_collection_locale_path',
        },
      })
      // Bounded to exactly two attempts.
      expect(mocks.createDocumentVersion).toHaveBeenCalledTimes(2)
    })

    it('throws ERR_NOT_FOUND when the source document does not exist', async () => {
      const mocks = createMockDb()
      mocks.getDocumentById.mockResolvedValue(null)
      const ctx = buildCtx(mocks.db, localizedCollection)

      try {
        await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-missing' })
        expect.fail('expected ERR_NOT_FOUND')
      } catch (err) {
        expect((err as BylineError).code).toBe(ErrorCodes.NOT_FOUND)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('fires beforeCreate / afterCreate hooks with a duplicate marker', async () => {
      const beforeCreate = vi.fn()
      const afterCreate = vi.fn()
      const withHooks: CollectionDefinition = {
        ...localizedCollection,
        hooks: {
          beforeCreate,
          afterCreate,
        },
      }
      const mocks = createMockDb()
      setupSource(mocks, { sourceDocumentId: 'doc-source' })
      const ctx = buildCtx(mocks.db, withHooks)

      await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })

      expect(beforeCreate).toHaveBeenCalledOnce()
      const beforeCtx = beforeCreate.mock.calls[0]?.[0]
      expect(beforeCtx.duplicate).toEqual({ sourceDocumentId: 'doc-source' })
      expect(beforeCtx.collectionPath).toBe('articles')
      // Hook sees the multi-locale shape (mirrors restoreDocumentVersion's
      // multi-locale-data precedent on beforeUpdate).
      expect(beforeCtx.data.title).toEqual({ en: 'Hello (copy)', fr: 'Bonjour (copy)' })

      expect(afterCreate).toHaveBeenCalledOnce()
      const afterCtx = afterCreate.mock.calls[0]?.[0]
      expect(afterCtx.duplicate).toEqual({ sourceDocumentId: 'doc-source' })
      expect(afterCtx.documentId).toBe('doc-new')
      expect(afterCtx.documentVersionId).toBe('ver-new')
      // afterCreate carries the final path written for the duplicate — the
      // same value handed to createDocumentVersion.
      const writtenPath = mocks.createDocumentVersion.mock.calls[0]?.[0]?.path
      expect(typeof afterCtx.path).toBe('string')
      expect(afterCtx.path).toBe(writtenPath)
    })

    it('classifies a duplicate afterCreate failure with the committed document ids', async () => {
      const withHooks: CollectionDefinition = {
        ...localizedCollection,
        hooks: { afterCreate: vi.fn().mockRejectedValue(new Error('search unavailable')) },
      }
      const mocks = createMockDb()
      setupSource(mocks)

      await expect(
        duplicateDocument(buildCtx(mocks.db, withHooks), {
          expectedRevision: 1,
          sourceDocumentId: 'doc-source',
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterCreate',
          documentId: 'doc-new',
          documentVersionId: 'ver-new',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })
      expect(mocks.createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('enforces collections.<path>.create — rejects an admin actor missing the ability', async () => {
      const mocks = createMockDb()
      setupSource(mocks)
      const ctx = buildCtx(mocks.db, localizedCollection)
      // Replace super-admin with an admin who only has read.
      const actor = new AdminAuth({
        id: 'reader',
        abilities: ['collections.articles.read'],
      })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
        expect((err as AuthError).message).toContain('collections.articles.create')
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('rejects when requestContext is absent (ERR_UNAUTHENTICATED)', async () => {
      const mocks = createMockDb()
      setupSource(mocks)
      const ctx = buildCtx(mocks.db, localizedCollection)
      ;(ctx as any).requestContext = undefined

      try {
        await duplicateDocument(ctx, { expectedRevision: 1, sourceDocumentId: 'doc-source' })
        expect.fail('expected ERR_UNAUTHENTICATED')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.UNAUTHENTICATED)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })
  })

  // -----------------------------------------------------------------------
  // copyToLocale
  // -----------------------------------------------------------------------
  describe('copyToLocale', () => {
    /** Collection with mixed localized / non-localized fields, including
     *  nested structure (array of groups, blocks). */
    const mixedCollection: CollectionDefinition = {
      path: 'articles',
      labels: { singular: 'Article', plural: 'Articles' },
      useAsTitle: 'title',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'tagline', type: 'text', optional: true, localized: true },
        { name: 'sku', type: 'text' /* non-localized */ },
        {
          name: 'sections',
          type: 'array',
          fields: [
            { name: 'heading', type: 'text', localized: true },
            { name: 'order', type: 'integer' /* non-localized */ },
          ],
        },
      ],
    }

    function setupSourceTarget(opts?: {
      sourceFields?: Record<string, any>
      targetFields?: Record<string, any>
      currentVersionId?: string
    }) {
      const mocks = createMockDb()
      const sourceFields = opts?.sourceFields ?? {
        title: 'Hello',
        tagline: 'World',
        sku: 'SKU-1',
        sections: [{ _id: 'sec-1', heading: 'Intro', order: 1 }],
      }
      const targetFields = opts?.targetFields ?? {
        title: '',
        tagline: 'Already translated',
        sku: 'SKU-1',
        sections: [{ _id: 'sec-1', heading: '', order: 1 }],
      }
      const currentVersionId = opts?.currentVersionId ?? 'ver-current'

      mocks.getDocumentById.mockImplementation(
        async (params: { locale?: string }): Promise<any> => {
          if (params.locale === 'en') {
            return {
              document_version_id: currentVersionId,
              document_id: 'doc-1',
              path: 'hello',
              status: 'draft',
              fields: sourceFields,
            }
          }
          if (params.locale === 'fr') {
            return {
              document_version_id: currentVersionId,
              document_id: 'doc-1',
              path: 'hello',
              status: 'draft',
              fields: targetFields,
            }
          }
          return null
        }
      )
      mocks.createDocumentVersion.mockResolvedValue({
        document: { id: 'ver-new', document_id: 'doc-1' },
        fieldCount: 5,
      })

      return { mocks, sourceFields, targetFields, currentVersionId }
    }

    it('reads both source and target locales, writes target with action="copy_to_locale", locale=target, previousVersionId threaded', async () => {
      const { mocks, currentVersionId } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, mixedCollection)

      const result = await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: false,
      })

      // Source + target read.
      const readCalls = mocks.getDocumentById.mock.calls.map((c) => c[0])
      expect(readCalls.some((p: any) => p.locale === 'en')).toBe(true)
      expect(readCalls.some((p: any) => p.locale === 'fr')).toBe(true)

      // Single write to target locale.
      expect(mocks.createDocumentVersion).toHaveBeenCalledOnce()
      const writeCall = mocks.createDocumentVersion.mock.calls[0]?.[0]
      expect(writeCall.action).toBe('copy_to_locale')
      expect(writeCall.locale).toBe('fr')
      expect(writeCall.documentId).toBe('doc-1')
      expect(writeCall.previousVersionId).toBe(currentVersionId)
      expect(writeCall.path).toBeUndefined()

      // Result envelope.
      expect(result.documentId).toBe('doc-1')
      expect(result.sourceLocale).toBe('en')
      expect(result.targetLocale).toBe('fr')
    })

    it('overwrite=false: fills empty target slots from source, preserves populated target slots, never touches non-localized fields', async () => {
      const { mocks } = setupSourceTarget({
        sourceFields: {
          title: 'EN Title',
          tagline: 'EN Tagline',
          sku: 'SKU-EN',
          sections: [{ _id: 'sec-1', heading: 'EN Heading', order: 5 }],
        },
        targetFields: {
          title: '', // empty → should be filled
          tagline: 'FR Tagline Already', // populated → should be kept
          sku: 'SKU-FR', // non-localized, target value preserved
          sections: [{ _id: 'sec-1', heading: '', order: 9 }],
        },
      })
      const ctx = buildCtx(mocks.db, mixedCollection)

      const result = await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: false,
      })

      const data = mocks.createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(data.title).toBe('EN Title') // filled
      expect(data.tagline).toBe('FR Tagline Already') // kept
      expect(data.sku).toBe('SKU-FR') // non-localized: target preserved
      expect(data.sections[0].heading).toBe('EN Heading') // filled
      expect(data.sections[0].order).toBe(9) // non-localized: target preserved
      expect(data.sections[0]._id).toBe('sec-1') // identity preserved
      expect(result.fieldsUpdated).toBe(2) // title + sections[0].heading
    })

    it('overwrite=true: replaces every localized leaf with source value, even when source is empty', async () => {
      const { mocks } = setupSourceTarget({
        sourceFields: {
          title: 'EN Title',
          tagline: '', // empty source
          sku: 'SKU-EN',
          sections: [{ _id: 'sec-1', heading: 'EN Heading', order: 5 }],
        },
        targetFields: {
          title: 'FR Title',
          tagline: 'FR Tagline',
          sku: 'SKU-FR',
          sections: [{ _id: 'sec-1', heading: 'FR Heading', order: 9 }],
        },
      })
      const ctx = buildCtx(mocks.db, mixedCollection)

      await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: true,
      })

      const data = mocks.createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(data.title).toBe('EN Title') // overwritten
      expect(data.tagline).toBe('') // overwritten even though source is empty
      expect(data.sku).toBe('SKU-FR') // non-localized: still target preserved
      expect(data.sections[0].heading).toBe('EN Heading') // overwritten
      expect(data.sections[0].order).toBe(9) // non-localized preserved
    })

    it('passes update hooks the target locale envelope as originalData', async () => {
      const { mocks, targetFields } = setupSourceTarget()
      const beforeUpdate = vi.fn()
      const afterUpdate = vi.fn()
      const ctx = buildCtx(mocks.db, {
        ...mixedCollection,
        hooks: { beforeUpdate, afterUpdate },
      })

      await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: true,
      })

      for (const hook of [beforeUpdate, afterUpdate]) {
        const context = hook.mock.calls[0]?.[0]
        expect(context.originalData.path).toBe('hello')
        expect(context.originalData.document_id).toBe('doc-1')
        expect(context.originalData.fields).toEqual(targetFields)
        expect(context.data).not.toBe(context.originalData.fields)
        expect(context.copyToLocale).toEqual({ sourceLocale: 'en', targetLocale: 'fr' })
      }
    })

    it('keeps originalData intact when beforeUpdate changes data in place during a copy', async () => {
      // The merge passes a target value through by reference when the field
      // is not localized, and when a localized value is kept. Object values
      // (a json field here) are then shared between `data` and the previous
      // field values, so a hook that edits `data` in place would rewrite
      // what afterUpdate reads as the previous version.
      const collection: CollectionDefinition = {
        path: 'articles',
        labels: { singular: 'Article', plural: 'Articles' },
        fields: [
          { name: 'title', type: 'text', localized: true },
          { name: 'metadata', type: 'json', optional: true },
          { name: 'notes', type: 'json', optional: true, localized: true },
        ],
      }
      const mocks = createMockDb()
      const envelope = (fields: Record<string, any>) => ({
        document_version_id: 'ver-current',
        document_id: 'doc-1',
        path: 'hello',
        status: 'draft',
        fields,
      })
      mocks.getDocumentById.mockImplementation(
        async (params: { locale?: string }): Promise<any> =>
          params.locale === 'en'
            ? envelope({ title: 'EN', metadata: { label: 'prior' }, notes: null })
            : envelope({ title: 'FR', metadata: { label: 'prior' }, notes: { kept: 'prior' } })
      )
      mocks.createDocumentVersion.mockResolvedValue({
        document: { id: 'ver-new', document_id: 'doc-1' },
        fieldCount: 3,
      })

      const beforeUpdate = vi.fn((context: any) => {
        context.data.metadata.label = 'next'
        context.data.notes.kept = 'next'
      })
      let previous: Record<string, any> | undefined
      const afterUpdate = vi.fn((context: any) => {
        previous = structuredClone(context.originalData.fields)
      })
      const ctx = buildCtx(mocks.db, { ...collection, hooks: { beforeUpdate, afterUpdate } })

      await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: false,
      })

      expect(beforeUpdate).toHaveBeenCalledOnce()
      expect(previous).toMatchObject({ metadata: { label: 'prior' }, notes: { kept: 'prior' } })
      // The hook's changes reached the write.
      const written = mocks.createDocumentVersion.mock.calls[0]?.[0].documentData
      expect(written.metadata).toEqual({ label: 'next' })
      expect(written.notes).toEqual({ kept: 'next' })
    })

    it('does not pass `path` — path is sticky on copy-to-locale', async () => {
      const { mocks } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, mixedCollection)
      await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: false,
      })
      expect(mocks.createDocumentVersion.mock.calls[0]?.[0].path).toBeUndefined()
    })

    it('rejects when sourceLocale === targetLocale (ERR_VALIDATION)', async () => {
      const { mocks } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, mixedCollection)

      try {
        await copyToLocale(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'en',
          overwrite: false,
        })
        expect.fail('expected ERR_VALIDATION')
      } catch (err) {
        expect((err as BylineError).code).toBe(ErrorCodes.VALIDATION)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('throws ERR_NOT_FOUND when the source-locale read returns null', async () => {
      const mocks = createMockDb()
      mocks.getDocumentById.mockResolvedValue(null) // both reads fail
      const ctx = buildCtx(mocks.db, mixedCollection)

      try {
        await copyToLocale(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'fr',
          overwrite: false,
        })
        expect.fail('expected ERR_NOT_FOUND')
      } catch (err) {
        expect((err as BylineError).code).toBe(ErrorCodes.NOT_FOUND)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('throws ERR_NOT_FOUND when the target-locale read returns null', async () => {
      const mocks = createMockDb()
      // Source returns a doc; target returns null.
      mocks.getDocumentById.mockImplementation(
        async (params: { locale?: string }): Promise<any> => {
          if (params.locale === 'en') {
            return {
              document_version_id: 'ver-current',
              document_id: 'doc-1',
              path: 'hello',
              status: 'draft',
              fields: { title: 'EN Title' },
            }
          }
          return null
        }
      )
      const ctx = buildCtx(mocks.db, mixedCollection)

      try {
        await copyToLocale(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'fr',
          overwrite: false,
        })
        expect.fail('expected ERR_NOT_FOUND')
      } catch (err) {
        expect((err as BylineError).code).toBe(ErrorCodes.NOT_FOUND)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('fires beforeUpdate / afterUpdate with the copyToLocale discriminator', async () => {
      const beforeUpdate = vi.fn()
      const afterUpdate = vi.fn()
      const withHooks: CollectionDefinition = {
        ...mixedCollection,
        hooks: { beforeUpdate, afterUpdate },
      }
      const { mocks } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, withHooks)

      await copyToLocale(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        sourceLocale: 'en',
        targetLocale: 'fr',
        overwrite: false,
      })

      expect(beforeUpdate).toHaveBeenCalledOnce()
      expect(beforeUpdate.mock.calls[0]?.[0].copyToLocale).toEqual({
        sourceLocale: 'en',
        targetLocale: 'fr',
      })
      expect(afterUpdate).toHaveBeenCalledOnce()
      expect(afterUpdate.mock.calls[0]?.[0].copyToLocale).toEqual({
        sourceLocale: 'en',
        targetLocale: 'fr',
      })
      // Sticky path read off the target-locale envelope.
      expect(afterUpdate.mock.calls[0]?.[0].path).toBe('hello')
    })

    it('classifies a copy-to-locale afterUpdate failure after the version commits', async () => {
      const withHooks: CollectionDefinition = {
        ...mixedCollection,
        hooks: { afterUpdate: vi.fn().mockRejectedValue(new Error('search unavailable')) },
      }
      const { mocks } = setupSourceTarget()

      await expect(
        copyToLocale(buildCtx(mocks.db, withHooks), {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'fr',
          overwrite: false,
        })
      ).rejects.toMatchObject({
        code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
        details: {
          phase: 'afterUpdate',
          documentId: 'doc-1',
          documentVersionId: 'ver-new',
          sideEffectCode: ErrorCodes.UNHANDLED,
        },
      })
      expect(mocks.createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('enforces collections.<path>.update — rejects an admin actor missing the ability', async () => {
      const { mocks } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, mixedCollection)
      const actor = new AdminAuth({
        id: 'reader',
        abilities: ['collections.articles.read'],
      })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await copyToLocale(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'fr',
          overwrite: false,
        })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
        expect((err as AuthError).message).toContain('collections.articles.update')
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })

    it('rejects when requestContext is absent (ERR_UNAUTHENTICATED)', async () => {
      const { mocks } = setupSourceTarget()
      const ctx = buildCtx(mocks.db, mixedCollection)
      ;(ctx as any).requestContext = undefined

      try {
        await copyToLocale(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          sourceLocale: 'en',
          targetLocale: 'fr',
          overwrite: false,
        })
        expect.fail('expected ERR_UNAUTHENTICATED')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.UNAUTHENTICATED)
      }
      expect(mocks.createDocumentVersion).not.toHaveBeenCalled()
    })
  })

  // -----------------------------------------------------------------------
  // Ability enforcement (Phase 4)
  // -----------------------------------------------------------------------
  describe('ability enforcement', () => {
    it('throws ERR_UNAUTHENTICATED when requestContext is absent', async () => {
      const { db } = createMockDb()
      const ctx = buildCtx(db)
      // Remove the default super-admin context to simulate a caller that
      // forgot to wire auth at all.
      ;(ctx as any).requestContext = undefined

      try {
        await createDocument(ctx, { data: { title: 'Oops' } })
        expect.fail('expected ERR_UNAUTHENTICATED')
      } catch (err) {
        expect(err).toBeInstanceOf(AuthError)
        expect((err as AuthError).code).toBe(AuthErrorCodes.UNAUTHENTICATED)
      }
    })

    it('throws ERR_FORBIDDEN when actor lacks collections.<path>.create', async () => {
      const { db } = createMockDb()
      const ctx = buildCtx(db)
      const actor = new AdminAuth({ id: 'editor', abilities: ['collections.articles.read'] })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await createDocument(ctx, { data: { title: 'Nope' } })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
      }
    })

    it('permits create when actor holds collections.<path>.create', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)
      const actor = new AdminAuth({
        id: 'editor',
        abilities: ['collections.articles.create'],
      })
      ctx.requestContext = createRequestContext({ actor })

      await createDocument(ctx, { data: { title: 'Yes' } })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('requires both changeStatus and publish when transitioning to published', async () => {
      const { db, getCurrentVersionMetadata } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        collection_id: 'col-1',
        path: 'x',
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
      })
      const ctx = buildCtx(db)
      const actor = new AdminAuth({
        id: 'editor',
        // Has changeStatus but NOT publish — the publish transition should fail.
        abilities: ['collections.articles.changeStatus'],
      })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await changeDocumentStatus(ctx, {
          expectedRevision: 1,
          documentId: 'doc-1',
          nextStatus: 'published',
        })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
        expect((err as AuthError).message).toContain('collections.articles.publish')
      }
    })

    it('permits a non-publish transition with only the changeStatus ability', async () => {
      const { db, getCurrentVersionMetadata, setDocumentStatus } = createMockDb()
      getCurrentVersionMetadata.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        collection_id: 'col-1',
        path: 'x',
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
      })
      const definition: CollectionDefinition = {
        ...minimalCollection,
        workflow: {
          statuses: [
            { name: 'draft' },
            { name: 'in_review' },
            { name: 'published' },
            { name: 'archived' },
          ],
        },
      }
      const ctx = buildCtx(db, definition)
      const actor = new AdminAuth({
        id: 'editor',
        abilities: ['collections.articles.changeStatus'],
      })
      ctx.requestContext = createRequestContext({ actor })

      await changeDocumentStatus(ctx, {
        expectedRevision: 1,
        documentId: 'doc-1',
        nextStatus: 'in_review',
      })
      expect(setDocumentStatus).toHaveBeenCalledOnce()
    })

    it('super-admin bypasses every check', async () => {
      const { db, createDocumentVersion } = createMockDb()
      const ctx = buildCtx(db)
      // buildCtx already defaults to super-admin; confirm no ability grants
      // are actually needed.
      await createDocument(ctx, { data: { title: 'X' } })
      expect(createDocumentVersion).toHaveBeenCalledOnce()
    })

    it('enforces delete against collections.<path>.delete', async () => {
      const { db, getDocumentById } = createMockDb()
      getDocumentById.mockResolvedValue({
        document_version_id: 'ver-1',
        document_id: 'doc-1',
        fields: {},
      })
      const ctx = buildCtx(db)
      const actor = new AdminAuth({
        id: 'editor',
        abilities: ['collections.articles.read', 'collections.articles.update'],
      })
      ctx.requestContext = createRequestContext({ actor })

      try {
        await deleteDocument(ctx, { expectedRevision: 1, documentId: 'doc-1' })
        expect.fail('expected ERR_FORBIDDEN')
      } catch (err) {
        expect((err as AuthError).code).toBe(AuthErrorCodes.FORBIDDEN)
        expect((err as AuthError).message).toContain('collections.articles.delete')
      }
    })
  })
})
