/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { createServerFn } from '@tanstack/react-start'

import { getAdminRequestContext } from '@byline/client/server'
import type {
  CollectionDefinition,
  FieldUploadContext,
  FileField,
  ImageField,
  StoredFileValue,
} from '@byline/core'
import {
  ERR_NOT_FOUND,
  ERR_VALIDATION,
  getDistinctUploadFields,
  getServerConfig,
  resolveUploadFieldByName,
} from '@byline/core'
import { extractImageMeta, generateImageVariants, isBypassMimeType } from '@byline/core/image'
import { getLogger, withLogContext } from '@byline/core/logger'
import { uploadField as coreUploadField } from '@byline/core/services'

import { ensureDocumentResource } from '../../integrations/api-utils.js'
import { adminSessionMiddleware } from '../../integrations/session-middleware.js'
import { withDocumentMutationErrors } from '../document-mutation-errors.js'

/**
 * Result of an upload through the host transport. The legacy top-level
 * `variants: { name, url }[]` is gone — variants live on
 * `storedFile.variants` with full `storagePath`/`storageUrl`/`width`/
 * `height`/`format`. Single source of truth.
 */
export interface UploadFieldResult {
  /** Present when the upload endpoint created a document (createDocument=true, the default). */
  documentId?: string
  documentVersionId?: string
  revision?: number
  storedFile: StoredFileValue
}

interface UploadDocumentInput {
  collectionPath: string
  shouldCreateDocument: boolean
  /**
   * Name of the upload-capable image/file field on the collection. When
   * absent, the handler defaults to the unique upload-capable field;
   * collections with multiple upload-capable fields require an explicit
   * `field` selector.
   */
  fieldName: string | null
  file: File
  fields: Record<string, string>
}

function parseUploadFormData(data: FormData): UploadDocumentInput {
  if (!(data instanceof FormData)) {
    throw new Error('Expected FormData upload payload.')
  }

  const collectionEntry = data.get('collection')
  if (typeof collectionEntry !== 'string' || collectionEntry.trim() === '') {
    throw new Error("Missing required form field 'collection'.")
  }

  const fileEntry = data.get('file')
  if (!(fileEntry instanceof File)) {
    throw new Error("Missing required form field 'file'.")
  }

  const fieldEntry = data.get('field')
  const fieldName = typeof fieldEntry === 'string' && fieldEntry.trim() ? fieldEntry.trim() : null

  const fields: Record<string, string> = {}
  for (const [key, value] of data.entries()) {
    if (key === 'collection' || key === 'createDocument' || key === 'file' || key === 'field') {
      continue
    }
    if (typeof value === 'string') {
      fields[key] = value
    }
  }

  return {
    collectionPath: collectionEntry.trim(),
    shouldCreateDocument: data.get('createDocument') !== 'false',
    fieldName,
    file: fileEntry,
    fields,
  }
}

/**
 * Resolve the target upload field on the collection. Explicit `field`
 * wins; otherwise default to the unique upload-capable field. Throws
 * `ERR_VALIDATION` when the request is ambiguous.
 *
 * Candidates are the collection's distinct upload-capable fields, at any
 * depth of `group` / `array` / `blocks`, addressed by field name. A named
 * field is resolved by core's `resolveUploadFieldByName`, the same rule the
 * upload service applies, so the storage provider chosen here always
 * belongs to the field core then stores. The fallback counts nested fields
 * too: a collection whose only extra upload field is nested still requires
 * an explicit `field` selector.
 */
function resolveUploadField(
  definition: CollectionDefinition,
  collectionPath: string,
  requested: string | null
): ImageField | FileField {
  const candidates = getDistinctUploadFields(definition)

  if (requested) {
    const match = resolveUploadFieldByName(definition, requested)
    if (!match) {
      throw ERR_VALIDATION({
        message:
          `Field '${requested}' is not an upload-capable image/file field on collection ` +
          `'${collectionPath}'.`,
        details: {
          collectionPath,
          requestedField: requested,
          available: candidates.map((f) => f.name),
        },
      })
    }
    return match
  }

  if (candidates.length === 1) return candidates[0]

  if (candidates.length === 0) {
    throw ERR_VALIDATION({
      message:
        `Collection '${collectionPath}' has no upload-capable image/file field. ` +
        "Add an 'upload' block to one of its image/file fields.",
      details: { collectionPath },
    })
  }

  throw ERR_VALIDATION({
    message:
      `Collection '${collectionPath}' has multiple upload-capable fields ` +
      `(${candidates.map((f) => `'${f.name}'`).join(', ')}). ` +
      "Pass a 'field' FormData entry to select one.",
    details: {
      collectionPath,
      available: candidates.map((f) => f.name),
    },
  })
}

/**
 * Temporary transport refactor note:
 * This upload path now uses a module-local TanStack server function as a thin
 * transport wrapper around the framework-agnostic core upload service.
 *
 * This is still an interim transport shape. The next architectural step is to
 * add a stable HTTP upload transport backed by the same core service so remote
 * deployments and external clients can use the identical upload orchestration
 * without depending on TanStack Start server-function transport details.
 */
export const uploadCollectionField = createServerFn({ method: 'POST' })
  .middleware([adminSessionMiddleware])
  .validator(parseUploadFormData)
  .handler(
    withDocumentMutationErrors(async ({ data }) => {
      const { collectionPath, shouldCreateDocument, fieldName, file, fields } = data
      const logger = getLogger()

      return withLogContext(
        { domain: 'api', module: 'upload', function: 'uploadCollectionField' },
        async () => {
          // Upload is the one field transport shared by both document-resource
          // kinds. The core service selects the kind-aware ability and rejects
          // singleton document creation before hooks or storage; the admin form
          // always requests the field-only branch (`createDocument=false`).
          const config = await ensureDocumentResource(collectionPath)
          if (config == null) {
            throw ERR_NOT_FOUND(
              {
                message: 'Document resource not found.',
                details: { collectionPath },
              },
              uploadCollectionField
            ).log(logger)
          }

          const serverConfig = getServerConfig()
          const targetField = resolveUploadField(config.definition, collectionPath, fieldName)
          // Per-field storage routing falls through to the site-wide default.
          const storage = targetField.upload?.storage ?? serverConfig.storage
          if (!storage) {
            throw new Error(
              `No storage provider configured for field '${targetField.name}' on collection ` +
                `'${collectionPath}'. Set either field.upload.storage or the site-wide ` +
                'ServerConfig.storage.'
            )
          }

          let buffer: Buffer
          try {
            buffer = Buffer.from(await file.arrayBuffer())
          } catch (err: unknown) {
            logger.error({ err, collectionPath }, 'failed to read file buffer')
            throw new Error('Failed to read uploaded file.')
          }

          const ctx: FieldUploadContext = {
            db: serverConfig.db,
            definition: config.definition,
            collectionId: config.collection.id,
            collectionVersion: config.collection.version,
            collectionPath,
            fieldName: targetField.name,
            storage,
            logger,
            defaultLocale: serverConfig.i18n.content.defaultLocale,
            slugifier: serverConfig.slugifier,
            filenameSlugifier: serverConfig.uploads?.filenameSlugifier,
            requestContext: await getAdminRequestContext(),
            imageProcessor: {
              extractMeta: extractImageMeta,
              isBypassMimeType,
              generateVariants: ({ buffer, mimeType, storedFile, storage, upload, logger }) =>
                generateImageVariants(
                  buffer,
                  mimeType,
                  storedFile,
                  storage,
                  upload.sizes ?? [],
                  logger
                ),
            },
          }

          return coreUploadField(ctx, {
            buffer,
            originalFilename: file.name || 'upload',
            mimeType: file.type || 'application/octet-stream',
            fileSize: file.size,
            fields,
            shouldCreateDocument,
            locale: serverConfig.i18n.content.defaultLocale,
          })
        }
      )
    })
  )

/**
 * Upload a file to an upload-enabled collection.
 *
 * This preserves the existing client-side call signature while routing the
 * upload through the module-local TanStack Start server function above.
 *
 * @param collection      - collection path (e.g. 'media')
 * @param formData        - FormData with at minimum a `file` (File) field; may
 *                          also include `title`, `altText`, `caption`, `credit`,
 *                          `category`.
 * @param createDocument  - when `false`, the server stores the file and returns
 *                          the StoredFileValue but does NOT create a document
 *                          version. Use this when the upload is part of an
 *                          in-form field widget — the form's own save will
 *                          create the document. Defaults to `true`.
 */
export async function uploadField(
  collection: string,
  formData: FormData,
  createDocument = true
): Promise<UploadFieldResult> {
  const payload = new FormData()
  for (const [key, value] of formData.entries()) {
    payload.append(key, value)
  }

  payload.set('collection', collection)
  payload.set('createDocument', createDocument ? 'true' : 'false')

  return uploadCollectionField({ data: payload })
}
