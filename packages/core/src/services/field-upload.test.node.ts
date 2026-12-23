import { testAdapter } from '../storage/db-adapter.test-helper.js'
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { AdminAuth, createRequestContext, createSuperAdminContext } from '@byline/auth'
import { describe, expect, it, vi } from 'vitest'

import { commitHookAttachment, prepareHookAttachment } from '../config/attach-hooks.js'
import { BylineError, ErrorCodes } from '../lib/errors.js'
import { unusedRevisionStore } from '../storage/revision-store.test-helper.js'
import { uploadField } from './field-upload.js'
import type { CollectionDefinition, IDbAdapter, IStorageProvider } from '../@types/index.js'
import type { BylineLogger } from '../lib/logger.js'
import type { FieldUploadContext, UploadImageProcessor } from './field-upload.js'

const uploadCollection: CollectionDefinition = {
  path: 'media',
  labels: { singular: 'Media', plural: 'Media' },
  fields: [
    {
      name: 'image',
      label: 'Image',
      type: 'image',
      upload: {
        mimeTypes: ['image/png'],
        maxFileSize: 1024 * 1024,
        sizes: [{ name: 'thumbnail', width: 400, height: 400, fit: 'cover' }],
      },
    },
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'caption', label: 'Caption', type: 'textArea', optional: true },
  ],
}

const uploadSingleton: CollectionDefinition = {
  path: 'site-settings',
  label: 'Site settings',
  singleton: true,
  fields: structuredClone(uploadCollection.fields),
}

function withFieldUpload(
  collection: CollectionDefinition,
  fieldName: string,
  patch: (field: any) => void
): CollectionDefinition {
  return {
    ...collection,
    fields: collection.fields.map((f) => {
      if (f.name !== fieldName) return f
      const next = structuredClone(f)
      patch(next)
      return next
    }),
  }
}

function createMockDb() {
  const fail = () => {
    throw new Error('unexpected singleton mapping call')
  }
  const createDocumentVersion = vi.fn().mockResolvedValue({
    document: { id: 'ver-1', document_id: 'doc-1' },
    fieldCount: 2,
  })

  const db: IDbAdapter = {
    revisions: unusedRevisionStore,
    withReadSnapshot: async () => {
      throw new Error('Unexpected editable snapshot in this test')
    },
    commands: {
      collections: {
        lockCollectionRegistration: vi.fn(async () => {}),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      documents: {
        publishSchedules: testAdapter().commands.documents.publishSchedules,
        createDocumentVersion,
        updateDocumentPath: vi.fn(),
        setDocumentAvailableLocales: vi.fn(),
        setDocumentStatus: vi.fn(),
        archivePublishedVersions: vi.fn(),
        softDeleteDocument: vi.fn(),
        restoreSoftDeletedDocument: vi.fn(),
        deleteDocumentLocale: vi.fn(),
        setOrderKey: vi.fn(),
        placeTreeNode: vi.fn(),
        removeFromTree: vi.fn(),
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
        ensureCounterGroup: vi.fn(),
        nextCounterValue: vi.fn(),
        nextScopedCounterValue: vi.fn(),
      },
      audit: { append: vi.fn(async () => ({ id: 'audit-1' })) },
      singletons: {
        lockSlot: vi.fn(fail),
        setMapping: vi.fn(fail),
        clearMapping: vi.fn(fail),
      },
    },
    queries: {
      collections: {
        getAllCollections: vi.fn(),
        getCollectionByPath: vi.fn(),
        getCollectionById: vi.fn(),
      },
      documents: {
        publishSchedules: testAdapter().queries.documents.publishSchedules,
        getDocumentRevision: async () => {
          throw new Error('Unexpected revision read in this test')
        },
        getDocumentSystemFieldsForUpdate: vi.fn(async () => null),
        getDocumentById: vi.fn(),
        getCurrentVersionMetadata: vi.fn(),
        getCurrentPath: vi.fn(),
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
        getLastOrderKey: vi.fn(),
        getNeighborOrderKeys: vi.fn(),
        getCanonicalDocumentOrder: vi.fn(),
        getTreeAncestors: vi.fn(),
        getTreeChildren: vi.fn(),
        getTreeParent: vi.fn(),
        getTreeSubtree: vi.fn(),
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
    withTransaction: async <T>(fn: () => Promise<T>) => fn(),
  }

  return { db, createDocumentVersion }
}

function createMockStorage() {
  const storedPaths = new Set<string>()
  const upload = vi.fn().mockImplementation(async () => {
    storedPaths.add('media/original.png')
    return {
      storageProvider: 'local',
      storagePath: 'media/original.png',
      storageUrl: '/uploads/media/original.png',
    }
  })
  const del = vi.fn().mockImplementation(async (storagePath: string) => {
    storedPaths.delete(storagePath)
  })
  const storage: IStorageProvider = {
    providerName: 'local',
    upload,
    delete: del,
    getUrl: vi.fn((storagePath: string) => `/uploads/${storagePath}`),
  }

  return { storage, upload, del, storedPaths }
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

function createImageProcessor(overrides?: Partial<UploadImageProcessor>): UploadImageProcessor {
  return {
    extractMeta: vi.fn().mockResolvedValue({ width: 1200, height: 800, format: 'png' }),
    isBypassMimeType: vi.fn().mockReturnValue(false),
    generateVariants: vi.fn().mockResolvedValue([
      {
        name: 'thumbnail',
        storagePath: 'media/thumbnail.webp',
        width: 400,
        height: 400,
        format: 'webp',
      },
    ]),
    ...overrides,
  }
}

function buildCtx(overrides?: Partial<FieldUploadContext>) {
  const { db, createDocumentVersion } = createMockDb()
  const { storage, upload, del, storedPaths } = createMockStorage()
  const imageProcessor = createImageProcessor()

  const ctx: FieldUploadContext = {
    db,
    definition: uploadCollection,
    collectionId: 'col-1',
    collectionVersion: 1,
    collectionPath: uploadCollection.path,
    fieldName: 'image',
    storage,
    logger: noopLogger,
    imageProcessor,
    defaultLocale: 'en',
    requestContext: createSuperAdminContext({ id: 'test-super-admin' }),
    ...overrides,
  }

  return { ctx, createDocumentVersion, upload, del, storedPaths, imageProcessor }
}

describe('uploadField service', () => {
  it('authorizes a singleton field-only upload with its update ability', async () => {
    const { ctx, upload } = buildCtx({
      definition: uploadSingleton,
      collectionPath: uploadSingleton.path,
      requestContext: createRequestContext({
        actor: new AdminAuth({
          id: 'settings-editor',
          abilities: ['singletons.site-settings.update'],
        }),
      }),
    })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: false,
      })
    ).resolves.toMatchObject({ storedFile: { filename: 'hero.png' } })

    expect(upload).toHaveBeenCalledOnce()
  })

  it('rejects an anonymous singleton upload before writing bytes', async () => {
    const { ctx, upload, storedPaths } = buildCtx({
      definition: uploadSingleton,
      collectionPath: uploadSingleton.path,
      requestContext: createRequestContext({ actor: null, readMode: 'published' }),
    })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: false,
      })
    ).rejects.toMatchObject({ code: 'ERR_UNAUTHENTICATED' })

    expect(upload).not.toHaveBeenCalled()
    expect(storedPaths.size).toBe(0)
  })

  it('rejects singleton document creation before hooks, storage, or variants', async () => {
    const beforeStore = vi.fn()
    const definition = withFieldUpload(uploadSingleton, 'image', (field) => {
      field.upload.hooks = { beforeStore }
    })
    const { ctx, upload, storedPaths, imageProcessor } = buildCtx({
      definition,
      collectionPath: definition.path,
      requestContext: createRequestContext({
        actor: new AdminAuth({
          id: 'settings-editor',
          abilities: ['singletons.site-settings.update'],
        }),
      }),
    })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: true,
      })
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION,
      message: expect.stringMatching(/singleton 'site-settings'.*updateSingleton/),
    })

    expect(beforeStore).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(imageProcessor.extractMeta).not.toHaveBeenCalled()
    expect(imageProcessor.generateVariants).not.toHaveBeenCalled()
    expect(storedPaths.size).toBe(0)
  })

  it('keeps collection uploads gated on the create ability', async () => {
    const denied = buildCtx({
      requestContext: createRequestContext({
        actor: new AdminAuth({ id: 'media-editor', abilities: ['collections.media.update'] }),
      }),
    })

    await expect(
      uploadField(denied.ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: false,
      })
    ).rejects.toMatchObject({ code: 'ERR_FORBIDDEN' })

    expect(denied.upload).not.toHaveBeenCalled()

    const allowed = buildCtx({
      requestContext: createRequestContext({
        actor: new AdminAuth({ id: 'media-creator', abilities: ['collections.media.create'] }),
      }),
    })
    await expect(
      uploadField(allowed.ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: false,
      })
    ).resolves.toBeDefined()
    expect(allowed.upload).toHaveBeenCalledOnce()
  })

  it('fires registry hooks for a nested array instance selected by its unique upload leaf', async () => {
    const beforeStore = vi.fn()
    const publicationFile = {
      name: 'publicationFile',
      type: 'file' as const,
      upload: { mimeTypes: ['application/pdf'] },
    }
    const definition: CollectionDefinition = {
      path: 'documents',
      labels: { singular: 'Document', plural: 'Documents' },
      fields: [
        {
          name: 'files',
          type: 'array',
          fields: [{ name: 'filesGroup', type: 'group', fields: [publicationFile] }],
        },
      ],
    }
    commitHookAttachment(
      prepareHookAttachment({
        collections: [definition],
        hooks: {
          uploads: {
            'documents.files.filesGroup.publicationFile': { beforeStore },
          },
        },
      })
    )
    const { ctx } = buildCtx({
      definition,
      collectionPath: 'documents',
      fieldName: 'publicationFile',
    })

    await uploadField(ctx, {
      buffer: Buffer.from('pdf'),
      originalFilename: 'publication.pdf',
      mimeType: 'application/pdf',
      fileSize: 3,
      fields: { runtimeFormPath: 'files[2].filesGroup.publicationFile' },
      shouldCreateDocument: false,
    })

    expect(beforeStore).toHaveBeenCalledOnce()
    expect(beforeStore).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldName: 'publicationFile',
        field: publicationFile,
        fields: { runtimeFormPath: 'files[2].filesGroup.publicationFile' },
      })
    )
  })

  it('uploads a file without creating a document when requested', async () => {
    const { ctx, createDocumentVersion, upload } = buildCtx()

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(upload).toHaveBeenCalledOnce()
    expect(createDocumentVersion).not.toHaveBeenCalled()
    expect(result.documentId).toBeUndefined()
    expect(result.storedFile.filename).toBe('hero.png')
    // Variants are now persisted on the file value itself — single source of truth.
    expect(result.storedFile.variants).toEqual([
      {
        name: 'thumbnail',
        storagePath: 'media/thumbnail.webp',
        storageUrl: '/uploads/media/thumbnail.webp',
        width: 400,
        height: 400,
        format: 'webp',
      },
    ])
  })

  it('applies beforeStore filename override and threads it into storage.upload + variants', async () => {
    const beforeStore = vi.fn().mockResolvedValue('overridden.png')
    const afterStore = vi.fn().mockResolvedValue(undefined)
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = { beforeStore, afterStore }
    })

    const { ctx, createDocumentVersion, upload } = buildCtx({ definition })

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'Hero Banner.PNG',
      mimeType: 'image/png',
      fileSize: 3,
      fields: { caption: 'Front page image' },
      shouldCreateDocument: true,
      locale: 'en',
    })

    expect(result.revision).toBe(1)

    // beforeStore receives the rich context.
    expect(beforeStore).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldName: 'image',
        filename: 'hero-banner.png',
        collectionPath: 'media',
        fields: { caption: 'Front page image' },
      })
    )
    // The override is threaded into storage.upload — fixes the legacy bug
    // where the rewritten filename only landed in StoredFileValue metadata.
    expect(upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ filename: 'overridden.png' })
    )
    // afterStore receives the persisted StoredFileValue with variants.
    expect(afterStore).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldName: 'image',
        storedFile: expect.objectContaining({
          filename: 'overridden.png',
          variants: expect.any(Array),
        }),
      })
    )
    expect(createDocumentVersion).toHaveBeenCalledOnce()
    expect(createDocumentVersion.mock.calls[0]?.[0].documentData).toEqual(
      expect.objectContaining({
        title: 'overridden.png',
        caption: 'Front page image',
        image: expect.objectContaining({ filename: 'overridden.png' }),
      })
    )
    expect(result.documentId).toBe('doc-1')
  })

  it('folds a chain of beforeStore hooks (each sees the previous rename)', async () => {
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = {
        beforeStore: [
          ({ filename }: any) => `tenant-${filename}`,
          ({ filename, fields }: any) =>
            fields.publicationId ? `${fields.publicationId}-${filename}` : undefined,
        ],
      }
    })

    const { ctx, upload } = buildCtx({ definition })

    await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      fields: { publicationId: 'PUB-42' },
      shouldCreateDocument: false,
    })

    expect(upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ filename: 'PUB-42-tenant-hero.png' })
    )
  })

  it('beforeStore { storagePath } threads targetStoragePath verbatim and derives the filename from its basename', async () => {
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = {
        beforeStore: () => ({ storagePath: 'publications/pub-0000447-0001-en.png' }),
      }
    })

    const { ctx, upload } = buildCtx({ definition })

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    // Explicit key is handed to the provider verbatim — no entropy suffix,
    // no collection-derived key.
    expect(upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({
        targetStoragePath: 'publications/pub-0000447-0001-en.png',
        filename: 'pub-0000447-0001-en.png',
      })
    )
    // Stored filename follows the explicit key's basename.
    expect(result.storedFile.filename).toBe('pub-0000447-0001-en.png')
  })

  it('beforeStore { storagePath, filename } honours both; a leading slash is stripped from the key', async () => {
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = {
        beforeStore: () => ({
          storagePath: '/publications/pub-0000447-0002-en.png',
          filename: 'display-name.png',
        }),
      }
    })

    const { ctx, upload } = buildCtx({ definition })

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({
        targetStoragePath: 'publications/pub-0000447-0002-en.png',
        filename: 'display-name.png',
      })
    )
    expect(result.storedFile.filename).toBe('display-name.png')
  })

  it('folds storagePath through a chain — later hooks see ctx.storagePath and may override it', async () => {
    const secondHook = vi.fn(({ storagePath }: any) => ({
      storagePath: storagePath.replace('-draft', ''),
    }))
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = {
        beforeStore: [() => ({ storagePath: 'publications/report-draft.png' }), secondHook],
      }
    })

    const { ctx, upload } = buildCtx({ definition })

    await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(secondHook).toHaveBeenCalledWith(
      expect.objectContaining({ storagePath: 'publications/report-draft.png' })
    )
    expect(upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ targetStoragePath: 'publications/report.png' })
    )
  })

  it('no storagePath override → storage.upload receives no targetStoragePath', async () => {
    const { ctx, upload } = buildCtx()

    await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    const options = upload.mock.calls[0]?.[1]
    expect(options).not.toHaveProperty('targetStoragePath')
  })

  it('beforeStore { error } short-circuits — no storage write, no variants, no afterStore', async () => {
    const afterStore = vi.fn()
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = {
        beforeStore: () => ({ error: 'duplicate publication ID' }),
        afterStore,
      }
    })

    const { ctx, upload, imageProcessor } = buildCtx({ definition })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: false,
      })
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })

    expect(upload).not.toHaveBeenCalled()
    expect(imageProcessor.generateVariants).not.toHaveBeenCalled()
    expect(afterStore).not.toHaveBeenCalled()
  })

  it('rejects MIME types not allowed by the field upload config — before any hook fires', async () => {
    const beforeStore = vi.fn()
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = { beforeStore }
    })

    const { ctx } = buildCtx({ definition })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('gif'),
        originalFilename: 'hero.gif',
        mimeType: 'image/gif',
        fileSize: 3,
      })
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })

    // Validation gate runs ahead of user code.
    expect(beforeStore).not.toHaveBeenCalled()
  })

  it('rejects when the named field is not upload-capable', async () => {
    const { ctx } = buildCtx({ fieldName: 'caption' })

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
      })
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION })
  })

  it('afterStore failures are logged but do not roll back the storage write', async () => {
    const afterStore = vi.fn().mockRejectedValue(new Error('boom'))
    const definition = withFieldUpload(uploadCollection, 'image', (f) => {
      f.upload.hooks = { afterStore }
    })

    const { ctx, upload, del } = buildCtx({ definition })

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(upload).toHaveBeenCalledOnce()
    expect(afterStore).toHaveBeenCalledOnce()
    expect(del).not.toHaveBeenCalled()
    expect(result.storedFile.filename).toBe('hero.png')
  })

  it('preserves uploaded files and the receipt after a committed creation hook fails', async () => {
    const { ctx, createDocumentVersion, del, storedPaths } = buildCtx({
      definition: {
        ...uploadCollection,
        hooks: {
          afterCreate: () => {
            throw new Error('index unavailable')
          },
        },
      },
    })
    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: true,
      })
    ).rejects.toMatchObject({
      code: ErrorCodes.DOCUMENT_HOOK_COMMITTED,
      details: { phase: 'afterCreate', revision: 1 },
    })
    expect(createDocumentVersion).toHaveBeenCalledOnce()
    expect(del).not.toHaveBeenCalled()
    expect(storedPaths.has('media/original.png')).toBe(true)
  })

  it('keeps a coded creation failure as it was, after rolling the files back', async () => {
    const { ctx, del } = buildCtx()
    const conflict = new BylineError(ErrorCodes.PATH_CONFLICT, { message: 'path in use' })
    ctx.db.commands.documents.createDocumentVersion = vi.fn().mockRejectedValue(conflict)
    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
        shouldCreateDocument: true,
      })
    ).rejects.toBe(conflict)
    expect(del).toHaveBeenCalled()
  })

  it('rolls back stored files when document creation fails', async () => {
    const { db } = createMockDb()
    db.commands.documents.createDocumentVersion = vi.fn().mockRejectedValue(new Error('db down'))
    const { storage, del } = createMockStorage()
    const ctx: FieldUploadContext = {
      db,
      definition: uploadCollection,
      collectionId: 'col-1',
      collectionVersion: 1,
      collectionPath: uploadCollection.path,
      fieldName: 'image',
      storage,
      logger: noopLogger,
      imageProcessor: createImageProcessor({
        generateVariants: vi.fn().mockResolvedValue([
          { name: 'thumbnail', storagePath: 'media/thumbnail.webp' },
          { name: 'card', storagePath: 'media/card.webp' },
        ]),
      }),
      defaultLocale: 'en',
      requestContext: createSuperAdminContext({ id: 'test-super-admin' }),
    }

    let error: unknown
    try {
      await uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 3,
      })
    } catch (err) {
      error = err
    }

    expect(error).toBeInstanceOf(BylineError)
    expect((error as BylineError).code).toBe(ErrorCodes.DATABASE)
    expect(del).toHaveBeenCalledTimes(3)
    expect(del).toHaveBeenNthCalledWith(1, 'media/original.png')
    expect(del).toHaveBeenNthCalledWith(2, 'media/thumbnail.webp')
    expect(del).toHaveBeenNthCalledWith(3, 'media/card.webp')
  })
})

describe('uploadField content identity', () => {
  it('records the SHA-256 of the uploaded bytes and the provider validator', async () => {
    const { ctx, upload } = buildCtx()
    upload.mockResolvedValueOnce({
      storageProvider: 'local',
      storagePath: 'media/original.png',
      storageUrl: '/uploads/media/original.png',
      storageValidator: { kind: 'local-stat', value: '1:2:3:3' },
    })
    const { createHash } = await import('node:crypto')
    const expected = createHash('sha256').update(Buffer.from('png')).digest('hex')

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(result.storedFile.fileHash).toBe(expected)
    expect(result.storedFile.fileHash).toMatch(/^[0-9a-f]{64}$/)
    expect(result.storedFile.storageValidator).toEqual({ kind: 'local-stat', value: '1:2:3:3' })
  })

  it('omits storageValidator when the provider issues none, but still records the hash', async () => {
    const { ctx } = buildCtx()

    const result = await uploadField(ctx, {
      buffer: Buffer.from('png'),
      originalFilename: 'hero.png',
      mimeType: 'image/png',
      fileSize: 3,
      shouldCreateDocument: false,
    })

    expect(result.storedFile.fileHash).toMatch(/^[0-9a-f]{64}$/)
    expect('storageValidator' in result.storedFile).toBe(false)
  })

  it('rejects a buffer whose length differs from the declared size before writing bytes', async () => {
    const { ctx, upload, storedPaths } = buildCtx()

    await expect(
      uploadField(ctx, {
        buffer: Buffer.from('png'),
        originalFilename: 'hero.png',
        mimeType: 'image/png',
        fileSize: 4,
        shouldCreateDocument: false,
      })
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION,
      details: expect.objectContaining({ reason: 'size-mismatch', actualSize: 3, declaredSize: 4 }),
    })
    expect(upload).not.toHaveBeenCalled()
    expect(storedPaths.size).toBe(0)
  })
})
