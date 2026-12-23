/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

export type { AdminUsersErrorCode, AdminUsersErrorOptions } from '@byline/auth/admin-store'
// Defined in `@byline/auth/admin-store`, which a database adapter can depend on
// without depending on this package. Re-exported so existing imports resolve.
export {
  AdminUsersError,
  AdminUsersErrorCodes,
  ERR_ADMIN_USER_EMAIL_IN_USE,
  ERR_ADMIN_USER_NOT_FOUND,
  ERR_ADMIN_USER_SELF_DELETE,
  ERR_ADMIN_USER_SELF_DISABLE,
  ERR_ADMIN_USER_VERSION_CONFLICT,
} from '@byline/auth/admin-store'
