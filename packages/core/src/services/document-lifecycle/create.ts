/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { resolveHooks } from '../../@types/index.js'
import { assertActorCanPerform } from '../../auth/assert-actor-can-perform.js'
import { ERR_VALIDATION } from '../../lib/errors.js'
import { withLogContext } from '../../lib/logger.js'
import { normaliseDateFields } from '../../utils/normalise-dates.js'
import { slugify } from '../../utils/slugify.js'
import { getDefaultStatus, getWorkflowStatuses } from '../../workflow/workflow.js'
import { assignCounterValues } from '../assign-counter-values.js'
import { normalizeBlockLabels } from '../normalize-block-labels.js'
import { normalizeNumericFields } from '../normalize-numeric-fields.js'
import { requireTreeAuditCapability } from './audit.js'
import { runCommittedDocumentHook } from './committed-hook.js'
import {
  applyRichTextEmbed,
  derivePath,
  extractDocumentId,
  extractVersionId,
  invokeHook,
  maybeAppendOrderKey,
  rethrowPathConflict,
} from './internals.js'
import { persistInitialDocumentVersion } from './persistence.js'
import { assertLifecycleTransactionOwnership } from './revision-guard.js'
import type { DocumentLifecycleContext } from './context.js'

export interface CreateDocumentResult {
  revision: number
  documentId: string
  documentVersionId: string
}

/** Creating at the configured default is authorized by create itself. */
function initialStatus(ctx: DocumentLifecycleContext, requested: unknown): string {
  const defaultStatus = getDefaultStatus(ctx.definition)
  const status = requested ?? defaultStatus
  if (
    typeof status !== 'string' ||
    !getWorkflowStatuses(ctx.definition).some((s) => s.name === status)
  ) {
    throw ERR_VALIDATION({ message: 'The initial status is not declared by this collection.' })
  }
  if (status !== defaultStatus) {
    assertActorCanPerform(ctx.requestContext, ctx.definition, 'changeStatus')
    if (status === 'published') assertActorCanPerform(ctx.requestContext, ctx.definition, 'publish')
  }
  return status
}

/**
 * Create a new document.
 *
 * Flow:
 *   1. Default-locale enforcement: reject if `params.locale` is anything
 *      other than the configured default content locale (a brand-new
 *      document's canonical `path` lives in the default locale).
 *   2. Normalize date and numeric fields
 *   3. `hooks.beforeCreate({ data, collectionPath })`, then normalize numerics again
 *   4. Resolve `path` — explicit `params.path` → derive via `useAsPath`
 *      → UUID fallback.
 *   5. `db.commands.documents.createDocumentVersion(...)` (action = 'create')
 *   6. `hooks.afterCreate({ data, collectionPath, documentId, documentVersionId })`
 */
export async function createDocument(
  ctx: DocumentLifecycleContext,
  params: {
    data: Record<string, any>
    locale?: string
    status?: string
    /**
     * Explicit, user-supplied path (e.g. from the admin sidebar widget
     * or an SDK caller importing legacy content). When omitted, the
     * lifecycle derives the value from `definition.useAsPath`.
     */
    path?: string
    /**
     * The editorial advertised-locale set (from the admin available-locales
     * sidebar widget). Document-grain and sticky like `path`: passed straight
     * to the storage primitive, which replaces the document's rows wholesale.
     * `undefined` writes nothing (a new document starts with an empty set —
     * the safe opt-in default); `[]` clears it. See docs/08-internationalization/index.md.
     */
    availableLocales?: string[]
  }
): Promise<CreateDocumentResult> {
  return withLogContext(
    { domain: 'services', module: 'lifecycle', function: 'createDocument' },
    async () => {
      const { db, definition, collectionPath, defaultLocale } = ctx
      assertActorCanPerform(ctx.requestContext, definition, 'create')
      assertLifecycleTransactionOwnership(ctx)
      // Reject unsupported tree adapters before hooks, counters, or persistence
      // can create a document that cannot be placed and audited safely.
      if (definition.tree === true) requireTreeAuditCapability(db)
      const slugifier = ctx.slugifier ?? slugify
      const hooks = await resolveHooks(definition)
      const data = params.data
      if (data == null || typeof data !== 'object' || Array.isArray(data)) {
        throw ERR_VALIDATION({ message: 'Document fields must be an object.' })
      }
      // Reject unauthorized overrides before hooks or counter allocation. Recheck
      // after preparation too: hooks can change the legacy data.status value.
      initialStatus(ctx, params.status ?? data.status)

      if (params.locale != null && params.locale !== defaultLocale) {
        throw ERR_VALIDATION({
          message: `documents must be created in the default content locale ('${defaultLocale}'); received '${params.locale}'. Create the default-locale version first, then add localised versions via update.`,
          details: { defaultLocale, providedLocale: params.locale, collectionPath },
        }).log(ctx.logger)
      }

      normaliseDateFields(data)
      normalizeNumericFields(definition.fields, data)
      normalizeBlockLabels(definition.fields, data)

      await invokeHook(hooks?.beforeCreate, { data, collectionPath })
      normalizeNumericFields(definition.fields, data)
      normalizeBlockLabels(definition.fields, data)

      // Allocate counter-field values after beforeCreate so user-land hooks
      // can run their own logic on the raw payload, but before the flatten/
      // insert pass so the assigned values are persisted on the same write.
      // Caller-supplied counter values are overwritten — counters are
      // allocator-assigned, never user-set.
      await assignCounterValues({
        fields: definition.fields,
        data,
        counters: db.commands.counters,
      })

      const explicitPath =
        typeof params.path === 'string' && params.path.length > 0 ? params.path : null
      const resolvedPath = explicitPath ?? derivePath(definition, data, defaultLocale, slugifier)

      // Append-at-end order_key for `orderable: true` collections.
      // Computed before the insert so the single createDocumentVersion call
      // carries the key into the byline_documents row. No effect when the
      // admin config opts out or isn't registered.
      const orderKey = await maybeAppendOrderKey(ctx, collectionPath)

      // Refresh embedded relation envelopes inside rich-text fields
      // (internal-link / inline-image nodes) before flatten-and-persist.
      await applyRichTextEmbed(ctx, data)

      const result = await persistInitialDocumentVersion(ctx, {
        action: 'create',
        documentData: data,
        path: resolvedPath,
        availableLocales: params.availableLocales,
        status: initialStatus(ctx, params.status ?? data.status),
        locale: params.locale ?? defaultLocale,
        orderKey,
      }).catch((err: unknown) =>
        rethrowPathConflict(db, err, resolvedPath, defaultLocale, 'create')
      )

      const documentId = extractDocumentId(result.document)
      const documentVersionId = extractVersionId(result.document)

      await runCommittedDocumentHook(
        ctx,
        { phase: 'afterCreate', documentId, documentVersionId, revision: 1 },
        () =>
          invokeHook(hooks?.afterCreate, {
            data,
            collectionPath,
            documentId,
            documentVersionId,
            path: resolvedPath,
          })
      )

      return { documentId, documentVersionId, revision: 1 }
    }
  )
}
