/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { resolveHooks } from '../../@types/index.js'
import { assertActorCanPerform } from '../../auth/assert-actor-can-perform.js'
import { ERR_NOT_FOUND, ERR_VALIDATION } from '../../lib/errors.js'
import { withLogContext } from '../../lib/logger.js'
import { flattenFieldSetData } from '../../storage/storage-flatten.js'
import { restoreFieldSetData } from '../../storage/storage-restore.js'
import { getDefaultStatus } from '../../workflow/workflow.js'
import { runCommittedDocumentHook } from './committed-hook.js'
import { actorId, asOriginalDocument, invokeHook } from './internals.js'
import { commitContentVersionWithScheduleSuspension } from './publish-schedule-consistency.js'
import { commitGuardedDocumentMutation, readDocumentForMutation } from './revision-guard.js'
import type { DocumentLifecycleContext } from './context.js'

export interface DeleteLocaleResult {
  revision: number
  documentId: string
  /** The newly-created version that omits the deleted locale's content. */
  documentVersionId: string
  /** The content locale that was removed. */
  locale: string
}

/**
 * Remove one content locale's data from a document, in place on the same
 * document, by writing a new immutable version that omits that locale's
 * store rows (every other locale and all non-localized `'all'` rows are
 * carried forward by the storage primitive).
 *
 * The document's source content locale is its anchor (path + source_locale)
 * and can never be removed — rejected up front. The new version lands as the
 * workflow's default status (a fresh draft), exactly like `copyToLocale`: the
 * previously-published version keeps serving — including the locale being
 * removed — until the new version is reviewed and published. The deletion is
 * recoverable: the prior version still holds the locale, so restoring it
 * brings the content back.
 *
 * Flow:
 *   1. `assertActorCanPerform('update')` — removing a translation is an edit.
 *   2. Reject deletion of the document’s source locale.
 *   3. Read the document in the target locale (validates existence; supplies
 *      `originalData` for hooks and the availability set for the presence
 *      check).
 *   4. Reject when the locale has no content to delete.
 *   5. `hooks.beforeUpdate({ …, deleteLocale: { locale } })`.
 *   6. `db.commands.documents.deleteDocumentLocale({ …, status: default })`.
 *   7. `hooks.afterUpdate({ …, deleteLocale: { locale } })`.
 */
export async function deleteLocale(
  ctx: DocumentLifecycleContext,
  params: {
    documentId: string
    expectedRevision: number
    locale: string
  }
): Promise<DeleteLocaleResult> {
  params = { ...params }
  return withLogContext(
    { domain: 'services', module: 'lifecycle', function: 'deleteLocale' },
    async () => {
      const { db, definition, collectionId, collectionPath, defaultLocale } = ctx
      assertActorCanPerform(ctx.requestContext, definition, 'update')
      const target = await readDocumentForMutation(ctx, { ...params, lenient: true })
      const previousVersionId = target.document_version_id as string

      // The document's source locale anchors its path and fallback reads —
      // it cannot be deleted (the other locales fall back to it).
      const sourceLocale = target.source_locale ?? defaultLocale
      if (params.locale === sourceLocale) {
        throw ERR_VALIDATION({
          message: `cannot delete the source content locale ('${sourceLocale}')`,
          details: { documentId: params.documentId, locale: params.locale, collectionPath },
        }).log(ctx.logger)
      }

      // Read the document in the locale being removed — validates existence,
      // supplies originalData for hooks, and the availability set for the
      // content-presence check below.
      const targetRecord = target as Record<string, any>
      // `_availableVersionLocales` is the derived (path-coverage) set; it is
      // the same source the editor's Delete-Locale picker is built from, so a
      // locale offered in the UI resolves here. A partially-translated locale
      // that never reached full coverage is not deletable through this path.
      const available: string[] = targetRecord._availableVersionLocales ?? []
      if (!available.includes(params.locale)) {
        throw ERR_NOT_FOUND({
          message: `locale '${params.locale}' has no content to delete`,
          details: { documentId: params.documentId, locale: params.locale, collectionPath },
        }).log(ctx.logger)
      }

      const hooks = await resolveHooks(definition)
      const deleteLocaleMarker = { locale: params.locale }
      // Hooks receive the previous version's envelope, as every other update
      // flow passes it. Delete-locale computes no next field tree, so `data`
      // is a copy of the values being removed: a hook that changes `data`
      // must not change `originalData.fields` through a shared reference.
      const originalData = asOriginalDocument(targetRecord)
      const data: Record<string, any> = structuredClone(originalData.fields)

      await invokeHook(hooks?.beforeUpdate, {
        data,
        originalData,
        collectionPath,
        deleteLocale: deleteLocaleMarker,
      })

      const committed = await commitGuardedDocumentMutation(
        ctx,
        { ...params, previousVersionId },
        async () => {
          const result = await commitContentVersionWithScheduleSuspension({
            ctx,
            documentId: params.documentId,
            write: async () => {
              // The ordinary delete-locale primitive copies raw stored rows.
              // Reconstruct affected versions so unavailable blocks are omitted too.
              if (targetRecord.unavailableBlocks?.length) {
                const previous = await db.queries.documents.getDocumentByVersion({
                  document_version_id: previousVersionId,
                  document_id: params.documentId,
                  collection_id: collectionId,
                  locale: 'all',
                })
                const rows = flattenFieldSetData(definition.fields, previous.fields, 'all').filter(
                  (row) => row.locale !== params.locale
                )
                const { data } = restoreFieldSetData(definition.fields, rows)
                const saved = await db.commands.documents.createDocumentVersion({
                  documentId: params.documentId,
                  collectionId,
                  collectionVersion: ctx.collectionVersion,
                  collectionConfig: definition,
                  action: 'delete_locale',
                  documentData: data,
                  locale: 'all',
                  previousVersionId,
                  status: getDefaultStatus(definition),
                  createdBy: actorId(ctx),
                })
                return { newVersionId: saved.document.id, previousVersionId }
              }
              const deleted = await db.commands.documents.deleteDocumentLocale({
                documentId: params.documentId,
                locale: params.locale,
                status: getDefaultStatus(definition),
                createdBy: actorId(ctx),
              })
              if (deleted == null) {
                throw ERR_NOT_FOUND({
                  message: 'document not found',
                  details: { documentId: params.documentId, collectionPath },
                }).log(ctx.logger)
              }
              return deleted
            },
          })
          return { value: result, changed: true }
        }
      )
      const result = committed.value
      const revision = committed.revision

      await runCommittedDocumentHook(
        ctx,
        {
          phase: 'afterUpdate',
          documentId: params.documentId,
          documentVersionId: result.newVersionId,
          revision,
        },
        () =>
          invokeHook(hooks?.afterUpdate, {
            data,
            originalData,
            collectionPath,
            documentId: params.documentId,
            documentVersionId: result.newVersionId,
            // Path is sticky and source-locale-anchored; deleting a translation
            // never touches it. Read it off the target envelope.
            path: (targetRecord.path as string) ?? '',
            deleteLocale: deleteLocaleMarker,
          })
      )

      return {
        documentId: params.documentId,
        documentVersionId: result.newVersionId,
        locale: params.locale,
        revision,
      }
    }
  )
}
