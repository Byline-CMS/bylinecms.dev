/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Disable front-end preview mode by clearing the `byline_preview` cookie.
 *
 * No session is required, and the function carries no session middleware:
 * clearing your own preview cookie is always safe, and letting an anonymous
 * browser drop a stale cookie is the recovery path when an admin's session
 * has already lapsed. The call is idempotent. The cookie alone grants
 * nothing; reading unpublished content still needs a valid admin session.
 */

import { createServerFn } from '@tanstack/react-start'

import { clearPreviewCookie } from '@byline/client/server'

export const disablePreviewModeFn = createServerFn({ method: 'POST' }).handler(async () => {
  clearPreviewCookie()
  return { status: 'ok' as const, preview: false as const }
})
