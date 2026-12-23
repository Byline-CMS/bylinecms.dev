/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { RequestContext } from '@byline/auth'

import { isSingleton, resolveUploadHooks } from '../@types/index.js'
import { assertActorCanPerform } from '../auth/assert-actor-can-perform.js'
import { BylineError, ERR_DATABASE, ERR_STORAGE, ERR_VALIDATION } from '../lib/errors.js'
import { withLogContext } from '../lib/logger.js'
import { sha256Hex } from '../storage/content-hash.js'
import { type FilenameSlugifierFn, resolveUploadFilename } from '../utils/slugify-filename.js'
import {
  createDocument,
  type DocumentLifecycleContext,
  getDocumentHookCommittedDetails,
} from './document-lifecycle/index.js'
import type {
  AfterStoreContext,
  AfterStoreHookFn,
  BeforeStoreContext,
  BeforeStoreHookFn,
  CollectionDefinition,
  Field,
  FileField,
  IDbAdapter,
  ImageField,
  IStorageProvider,
  PersistedVariant,
  StoredFileLocation,
  StoredFileValue,
  UploadConfig,
} from '../@types/index.js'
import type { BylineLogger } from '../lib/logger.js'
import type { SlugifierFn } from '../utils/slugify.js'

export interface UploadImageMeta {
  width: number | null
  height: number | null
  format: string | null
}

/**
 * One generated image variant returned by the image processor adapter.
 *
 * The processor knows the resolved dimensions / output format from the
 * Sharp pipeline, so the upload service persists them onto
 * `StoredFileValue.variants` without a re-read. `storageUrl` is captured
 * via `storage.getUrl(storagePath)` if the processor doesn't supply it
 * directly.
 */
export interface UploadVariantResult {
  name: string
  storagePath: string
  storageUrl?: string
  width?: number
  height?: number
  format?: string
}

export interface UploadImageProcessor {
  extractMeta: (buffer: Buffer, mimeType: string) => Promise<UploadImageMeta>
  isBypassMimeType?: (mimeType: string) => boolean
  generateVariants?: (params: {
    buffer: Buffer
    mimeType: string
    storedFile: StoredFileLocation
    storage: IStorageProvider
    upload: UploadConfig
    logger: BylineLogger
  }) => Promise<UploadVariantResult[]>
}

export interface FieldUploadContext {
  db: IDbAdapter
  definition: CollectionDefinition
  collectionId: string
  /**
   * Current schema version for this collection. Forwarded into the
   * lifecycle context so the `documentVersions` row created by the upload
   * flow is stamped consistently with direct writes.
   */
  collectionVersion: number
  collectionPath: string
  /**
   * Name of the upload-capable image/file field on this collection. The
   * service resolves the field, validates that it carries an `upload`
   * block, and reads MIME / size / sizes / storage / hooks from there.
   */
  fieldName: string
  storage: IStorageProvider
  logger: BylineLogger
  imageProcessor?: UploadImageProcessor
  /** Default content locale, forwarded to the lifecycle context. */
  defaultLocale: string
  /** Optional installation slugifier, forwarded to the lifecycle context. */
  slugifier?: SlugifierFn
  /**
   * Optional installation filename slugifier
   * (`ServerConfig.uploads.filenameSlugifier`), applied to the uploaded base
   * name before the `beforeStore` chain. Defaults to `slugifyFilename`.
   */
  filenameSlugifier?: FilenameSlugifierFn
  /**
   * Request-scoped auth context. Forwarded to the internal
   * `DocumentLifecycleContext` when an upload creates a document, and
   * consulted directly at the upload entry for the kind-aware write ability
   * check. Required at the field-level upload boundary so `beforeStore` /
   * `afterStore` hooks can branch on `actor`.
   */
  requestContext?: RequestContext
}

export interface UploadFieldParams {
  buffer: Buffer
  originalFilename: string
  mimeType: string
  fileSize: number
  fields?: Record<string, string>
  shouldCreateDocument?: boolean
  locale?: string
}

export interface UploadFieldResult {
  revision?: number
  documentId?: string
  documentVersionId?: string
  /**
   * The persisted file value, including the `variants` array with
   * `storagePath`, `storageUrl`, `width`, `height`, and `format` for each
   * generated derivative. Single source of truth — the legacy top-level
   * `variants` list is gone.
   */
  storedFile: StoredFileValue
}

function isMimeTypeAllowed(mimeType: string, allowedTypes: string[]): boolean {
  return allowedTypes.some((allowed) => {
    if (allowed === '*/*') return true
    if (allowed.endsWith('/*')) {
      const prefix = allowed.slice(0, -2)
      return mimeType.startsWith(`${prefix}/`)
    }
    return allowed === mimeType
  })
}

/**
 * Walk a field set (recursing into `group` / `array` / `blocks`) and
 * locate the `image | file` field with the given name. Returns the
 * field reference, or `undefined` if no match is found.
 *
 * Block/array/group nesting matters because a future schema may define
 * upload-capable fields inside repeating structures. Today's schemas
 * declare uploads at the top level, but the resolver doesn't assume
 * that.
 */
function findUploadField(
  fields: readonly Field[],
  fieldName: string
): ImageField | FileField | undefined {
  for (const field of fields) {
    if ((field.type === 'image' || field.type === 'file') && field.name === fieldName) {
      return field
    }
    if (field.type === 'group' || field.type === 'array') {
      const nested = findUploadField(field.fields, fieldName)
      if (nested) return nested
    }
    if (field.type === 'blocks') {
      for (const block of field.blocks) {
        const nested = findUploadField(block.fields, fieldName)
        if (nested) return nested
      }
    }
  }
  return undefined
}

function normalizeUploadHook<T>(hook: T | T[] | undefined): T[] {
  if (!hook) return []
  return Array.isArray(hook) ? hook : [hook]
}

/**
 * Resolved output of the `beforeStore` chain.
 */
interface BeforeStoreChainResult {
  /** The effective stored filename after all overrides. */
  filename: string
  /**
   * Explicit storage key set via `{ storagePath }`, written verbatim
   * through `UploadFileOptions.targetStoragePath`. `undefined` → the
   * storage provider derives the key from `filename` + `collection`.
   */
  storagePath?: string
}

/**
 * Run the `beforeStore` chain. Each function receives the previous
 * function's filename / storage-path overrides (fold). A function may:
 *
 *   - return a string or `{ filename }` to substitute a new filename;
 *   - return `{ storagePath }` to take full control of the storage key
 *     (bypasses provider key derivation — no entropy suffix). When set
 *     without `filename`, the filename defaults to the path's basename;
 *   - return `{ error }` to short-circuit with `ERR_VALIDATION`;
 *   - return `void` / `undefined` to leave current values unchanged.
 *
 * Returns the resolved filename and optional storage path.
 */
async function runBeforeStoreChain(
  hooks: BeforeStoreHookFn[],
  ctx: BeforeStoreContext,
  logger: BylineLogger
): Promise<BeforeStoreChainResult> {
  let effective = ctx.filename
  let effectiveStoragePath: string | undefined
  for (const fn of hooks) {
    const result = await fn({ ...ctx, filename: effective, storagePath: effectiveStoragePath })
    if (result == null) continue
    if (typeof result === 'string') {
      const trimmed = result.trim()
      if (trimmed) effective = trimmed
      continue
    }
    if (typeof result === 'object') {
      if ('error' in result && typeof result.error === 'string' && result.error) {
        throw ERR_VALIDATION(
          {
            message: result.error,
            details: { collectionPath: ctx.collectionPath, fieldName: ctx.fieldName },
          },
          runBeforeStoreChain
        ).log(logger)
      }
      let filenameOverridden = false
      if ('filename' in result && typeof result.filename === 'string') {
        const trimmed = result.filename.trim()
        if (trimmed) {
          effective = trimmed
          filenameOverridden = true
        }
      }
      if ('storagePath' in result && typeof result.storagePath === 'string') {
        // Normalise: POSIX-style, no leading slash (matches the
        // UploadFileOptions.targetStoragePath contract).
        const trimmed = result.storagePath.trim().replace(/^\/+/, '')
        if (trimmed) {
          effectiveStoragePath = trimmed
          // Keep the stored filename in sync with the explicit key
          // unless the hook also set filename itself.
          if (!filenameOverridden) {
            effective = posixBasename(trimmed)
          }
        }
      }
    }
  }
  return { filename: effective, storagePath: effectiveStoragePath }
}

/** Last path segment of a POSIX-style storage path. */
function posixBasename(storagePath: string): string {
  const idx = storagePath.lastIndexOf('/')
  return idx === -1 ? storagePath : storagePath.slice(idx + 1)
}

export async function uploadField(
  ctx: FieldUploadContext,
  params: UploadFieldParams
): Promise<UploadFieldResult> {
  return withLogContext(
    { domain: 'services', module: 'upload', function: 'uploadField' },
    async () => {
      const {
        definition,
        collectionPath,
        storage,
        db,
        collectionId,
        logger,
        imageProcessor,
        fieldName,
      } = ctx
      const {
        buffer,
        originalFilename,
        mimeType,
        fileSize,
        fields = {},
        shouldCreateDocument = true,
        locale,
      } = params

      // Upload is a write even when no document is created. Preserve the
      // anti-abuse auth gate while selecting the verb from the resource kind.
      // A singleton's document cardinality belongs exclusively to
      // updateSingleton, so reject the collection-only create branch before
      // resolving hooks or writing any bytes.
      if (isSingleton(definition)) {
        assertActorCanPerform(ctx.requestContext, definition, 'update')
        if (shouldCreateDocument) {
          throw ERR_VALIDATION(
            {
              message:
                `Cannot create a document while uploading to singleton '${collectionPath}'. ` +
                'Upload the field only and persist it through updateSingleton().',
              details: { collectionPath, fieldName },
            },
            uploadField
          ).log(logger)
        }
      } else {
        assertActorCanPerform(ctx.requestContext, definition, 'create')
      }

      const field = findUploadField(definition.fields, fieldName)
      if (!field) {
        throw ERR_VALIDATION(
          {
            message:
              `Field '${fieldName}' on collection '${collectionPath}' is not an ` +
              'upload-capable image/file field, or does not exist.',
            details: { collectionPath, fieldName },
          },
          uploadField
        ).log(logger)
      }
      const upload = field.upload
      if (!upload) {
        throw ERR_VALIDATION(
          {
            message:
              `Field '${fieldName}' on collection '${collectionPath}' has no 'upload' ` +
              'block. Add an UploadConfig to the field definition.',
            details: { collectionPath, fieldName },
          },
          uploadField
        ).log(logger)
      }

      // -- Validation runs FIRST. Hooks never see a file that's about to
      //    be rejected.
      if (upload.mimeTypes && upload.mimeTypes.length > 0) {
        if (!isMimeTypeAllowed(mimeType, upload.mimeTypes)) {
          throw ERR_VALIDATION(
            {
              message:
                `MIME type '${mimeType}' is not allowed for field '${fieldName}'. ` +
                `Allowed: ${upload.mimeTypes.join(', ')}.`,
              details: { collectionPath, fieldName, mimeType },
            },
            uploadField
          ).log(logger)
        }
      }

      if (upload.maxFileSize && fileSize > upload.maxFileSize) {
        throw ERR_VALIDATION(
          {
            message:
              `File size ${fileSize} bytes exceeds the maximum allowed size of ` +
              `${upload.maxFileSize} bytes for field '${fieldName}'.`,
            details: {
              collectionPath,
              fieldName,
              fileSize,
              maxFileSize: upload.maxFileSize,
            },
          },
          uploadField
        ).log(logger)
      }

      // -- beforeStore chain. May rename, may reject. Hooks need a
      //    `RequestContext` for `actor.id` / tenant prefixing; if none
      //    was supplied at the upload entry we hand them an empty one
      //    rather than throw — `assertActorCanPerform` is the auth gate
      //    for whether the upload should run at all, not the hook layer.
      //    The filename is slugified first (installation
      //    `uploads.filenameSlugifier`, else the default) so hooks observe
      //    the storage-ready base name.
      const sanitised = resolveUploadFilename(originalFilename || 'upload', ctx.filenameSlugifier, {
        collectionPath,
        fieldName,
        mimeType,
      })
      // Resolve the field's upload hooks once. The loader form
      // (`hooks: () => import('./media.hooks.js')`) keeps server-only hook
      // graphs out of the client bundle; the inline form returns as-is.
      const uploadHooks = await resolveUploadHooks(upload.hooks)
      const beforeStoreHooks = normalizeUploadHook<BeforeStoreHookFn>(uploadHooks?.beforeStore)
      const { filename: effectiveFilename, storagePath: effectiveStoragePath } =
        await runBeforeStoreChain(
          beforeStoreHooks,
          {
            fieldName,
            field,
            filename: sanitised,
            mimeType,
            fileSize,
            fields,
            collectionPath,
            requestContext: ctx.requestContext ?? {
              actor: null,
              requestId: '',
              readMode: 'any',
            },
            storage,
          },
          logger
        )

      // -- Storage write. Filename is the post-hook value, so generated
      //    variants automatically inherit the new prefix. An explicit
      //    `storagePath` from the chain is threaded through as
      //    `targetStoragePath`, which providers write verbatim (no UUID
      //    prefix / key derivation) — variants still derive sibling paths
      //    from the resulting `storedFile.storagePath`.
      // -- Content identity. The upload arrives as an in-memory buffer, so
      //    hashing it reads no bytes from storage. Providers store bytes
      //    verbatim, so this is also the hash of the stored original.
      if (buffer.length !== fileSize) {
        throw ERR_VALIDATION(
          {
            message: `Upload is ${buffer.length} bytes but declared ${fileSize} bytes.`,
            details: {
              collectionPath,
              fieldName,
              reason: 'size-mismatch',
              actualSize: buffer.length,
              declaredSize: fileSize,
            },
          },
          uploadField
        ).log(logger)
      }
      const fileHash = await sha256Hex(buffer)

      let storedFile: StoredFileLocation
      try {
        storedFile = await storage.upload(buffer, {
          filename: effectiveFilename,
          mimeType,
          size: fileSize,
          collection: collectionPath,
          // Declarative storage-key scope (`upload.location`). Providers use
          // it in place of the collection default while keeping their own
          // entropy + sanitisation. An explicit hook `storagePath` still wins
          // (targetStoragePath is written verbatim, below).
          ...(upload.location !== undefined && { location: upload.location }),
          ...(effectiveStoragePath !== undefined && { targetStoragePath: effectiveStoragePath }),
        })
      } catch (err: unknown) {
        throw ERR_STORAGE(
          {
            message: 'File upload failed. See server logs for details.',
            details: { collectionPath, fieldName },
            cause: err,
          },
          uploadField
        ).log(logger)
      }

      const imageMeta = imageProcessor
        ? await imageProcessor.extractMeta(buffer, mimeType)
        : { width: null, height: null, format: null }

      let persistedVariants: PersistedVariant[] = []
      let variantStoragePaths: string[] = []
      const isProcessableImage =
        mimeType.startsWith('image/') && !(imageProcessor?.isBypassMimeType?.(mimeType) ?? false)

      if (
        isProcessableImage &&
        upload.sizes &&
        upload.sizes.length > 0 &&
        imageProcessor?.generateVariants
      ) {
        try {
          const generated = await imageProcessor.generateVariants({
            buffer,
            mimeType,
            storedFile,
            storage,
            upload,
            logger,
          })
          persistedVariants = generated.map((variant) => ({
            name: variant.name,
            storagePath: variant.storagePath,
            storageUrl: variant.storageUrl ?? storage.getUrl(variant.storagePath),
            width: variant.width,
            height: variant.height,
            format: variant.format,
          }))
          variantStoragePaths = generated.map((v) => v.storagePath)
        } catch (err: unknown) {
          logger.error({ err, collectionPath, fieldName }, 'image variant generation failed')
        }
      }

      const storedFileValue: StoredFileValue = {
        fileId: crypto.randomUUID(),
        filename: effectiveFilename,
        originalFilename,
        mimeType,
        fileSize,
        storageProvider: storedFile.storageProvider,
        storagePath: storedFile.storagePath,
        storageUrl: storedFile.storageUrl ?? undefined,
        fileHash,
        ...(storedFile.storageValidator && { storageValidator: storedFile.storageValidator }),
        imageWidth: imageMeta.width ?? undefined,
        imageHeight: imageMeta.height ?? undefined,
        imageFormat: imageMeta.format ?? undefined,
        processingStatus: 'complete',
        thumbnailGenerated: persistedVariants.some((variant) => variant.name === 'thumbnail'),
        variants: persistedVariants.length > 0 ? persistedVariants : undefined,
      }

      // -- afterStore chain. Failures are logged but do not roll back
      //    the storage write (consistent with `afterCreate` etc.).
      const afterStoreHooks = normalizeUploadHook<AfterStoreHookFn>(uploadHooks?.afterStore)
      for (const fn of afterStoreHooks) {
        try {
          const afterCtx: AfterStoreContext = {
            fieldName,
            field,
            storedFile: storedFileValue,
            fields,
            collectionPath,
            requestContext: ctx.requestContext ?? {
              actor: null,
              requestId: '',
              readMode: 'any',
            },
            storage,
          }
          await fn(afterCtx)
        } catch (err: unknown) {
          logger.error({ err, collectionPath, fieldName }, 'afterStore hook failed')
        }
      }

      if (!shouldCreateDocument) {
        return { storedFile: storedFileValue }
      }

      const lifecycleCtx: DocumentLifecycleContext = {
        db,
        definition,
        collectionId,
        collectionVersion: ctx.collectionVersion,
        collectionPath,
        storage,
        logger,
        defaultLocale: ctx.defaultLocale,
        slugifier: ctx.slugifier,
        requestContext: ctx.requestContext,
      }

      try {
        const result = await createDocument(lifecycleCtx, {
          data: buildDocumentData(
            definition,
            fieldName,
            storedFileValue,
            fields,
            effectiveFilename
          ),
          locale: locale ?? ctx.defaultLocale,
        })

        return {
          documentId: result.documentId,
          documentVersionId: result.documentVersionId,
          revision: result.revision,
          storedFile: storedFileValue,
        }
      } catch (err: unknown) {
        // A committed document owns these files even when its after-hook fails.
        if (getDocumentHookCommittedDetails(err) !== null) throw err
        logger.error(
          { err, collectionPath, fieldName },
          'document creation failed — rolling back storage files'
        )

        const rollbackPaths = [storedFile.storagePath, ...variantStoragePaths]
        for (const storagePath of rollbackPaths) {
          try {
            await storage.delete(storagePath)
          } catch (cleanupErr: unknown) {
            logger.error({ err: cleanupErr, storagePath }, 'rollback: failed to delete file')
          }
        }

        // A coded failure already says what went wrong: validation, a path
        // conflict, a refused permission. Rewrapping it as a database error
        // would hide that from the caller. The stored files are gone by now.
        if (err instanceof BylineError) throw err

        throw ERR_DATABASE(
          {
            message: 'File was stored but document creation failed. See server logs.',
            details: { collectionPath, fieldName },
            cause: err,
          },
          uploadField
        ).log(logger)
      }
    }
  )
}

function buildDocumentData(
  definition: CollectionDefinition,
  uploadFieldName: string,
  storedFile: StoredFileValue,
  fields: Record<string, string>,
  fallbackTitle: string
): Record<string, unknown> {
  const documentData: Record<string, unknown> = {}

  for (const field of definition.fields) {
    if (field.name === uploadFieldName && (field.type === 'image' || field.type === 'file')) {
      documentData[field.name] = storedFile
      continue
    }

    const rawValue = fields[field.name]?.trim() ?? ''
    if (field.name === 'title') {
      documentData.title = rawValue || fallbackTitle
    } else if (rawValue !== '') {
      documentData[field.name] = rawValue
    }
  }

  return documentData
}
