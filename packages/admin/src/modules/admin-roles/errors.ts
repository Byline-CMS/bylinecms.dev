/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

export type { AdminRolesErrorCode, AdminRolesErrorOptions } from '@byline/auth/admin-store'
// Defined in `@byline/auth/admin-store`, which a database adapter can depend on
// without depending on this package. Re-exported so existing imports resolve.
export {
  AdminRolesError,
  AdminRolesErrorCodes,
  ERR_ADMIN_ROLE_MACHINE_NAME_IN_USE,
  ERR_ADMIN_ROLE_NOT_FOUND,
  ERR_ADMIN_ROLE_USER_NOT_FOUND,
  ERR_ADMIN_ROLE_VERSION_CONFLICT,
} from '@byline/auth/admin-store'
