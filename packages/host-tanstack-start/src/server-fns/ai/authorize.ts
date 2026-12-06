/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Server-only. The one authorisation rule for the AI assistant, shared by
 * discovery and execution so the two cannot disagree.
 */

import { AI_ABILITIES } from '@byline/ai'
import { requiredAiAssistDocumentOperation } from '@byline/ai/server'
import { ERR_UNAUTHENTICATED, isAdminAuth, type RequestContext } from '@byline/auth'
import { assertActorCanPerform, type CollectionDefinition, isSingleton } from '@byline/core'

/**
 * Throws unless the request comes from an admin session whose actor holds
 * `ai.use` and the document ability the form itself needs: `create` for a new
 * collection document, `update` for an existing one, `update` for a
 * singleton. A super-admin passes every check through the actor's own bypass.
 */
export function authorizeAiAssist(
  context: RequestContext | undefined,
  definition: CollectionDefinition,
  documentId: string | null
): void {
  const actor = context?.actor
  if (actor == null || !isAdminAuth(actor)) {
    throw ERR_UNAUTHENTICATED({ message: 'admin session required' })
  }
  actor.assertAbility(AI_ABILITIES.use)
  if (isSingleton(definition)) {
    assertActorCanPerform(context, definition, 'update')
    return
  }
  const { operation } = requiredAiAssistDocumentOperation(definition, documentId)
  assertActorCanPerform(context, definition, operation)
}
