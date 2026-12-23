/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AdminStore } from '@byline/auth/admin-store'
import { eq } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'

import { adminUsers } from '../../database/schema/auth.js'
import { createAdminPermissionsRepository } from './admin-permissions-repository.js'
import { createAdminPreferencesRepository } from './admin-preferences-repository.js'
import { createAdminRolesRepository } from './admin-roles-repository.js'
import { createAdminUsersRepository } from './admin-users-repository.js'
import { createAuthMaintenanceRepository } from './auth-maintenance-repository.js'
import { createLoginSessionsRepository } from './login-sessions-repository.js'
import { createPasskeysRepository } from './passkeys-repository.js'
import { createRefreshTokensRepository } from './refresh-tokens-repository.js'
import { createSignInRateLimitStore } from './sign-in-rate-limit-store.js'
import type * as schema from '../../database/schema/index.js'

/**
 * Wire the five admin repositories against a Drizzle handle and return the
 * `AdminStore` bundle expected by `@byline/admin` — specifically by the
 * built-in `JwtSessionProvider`, by `seedSuperAdmin`, and by the admin-user /
 * admin-role commands. Mirrors
 * `packages/db-postgres/src/modules/admin/admin-store.ts`.
 *
 * Construct once per process, alongside the `mysqlAdapter` call.
 */
export function createAdminStore(db: MySql2Database<typeof schema>): AdminStore {
  return createScopedAdminStore(db, null)
}

function createScopedAdminStore(
  db: MySql2Database<typeof schema>,
  lockedAccounts: readonly string[] | null
): AdminStore {
  return {
    async withSessionLock(adminUserId, work) {
      return db.transaction(async (tx) => {
        await tx
          .select({ id: adminUsers.id })
          .from(adminUsers)
          .where(eq(adminUsers.id, adminUserId))
          .for('update')
        const scoped = createScopedAdminStore(tx, [adminUserId])
        const user = await scoped.adminUsers.getByIdForSignIn(adminUserId)
        return work(scoped, user)
      })
    },
    async withSessionLocks(adminUserIds, work) {
      return db.transaction(async (tx) => {
        for (const id of [...new Set(adminUserIds)].sort()) {
          await tx
            .select({ id: adminUsers.id })
            .from(adminUsers)
            .where(eq(adminUsers.id, id))
            .for('update')
        }
        return work(createScopedAdminStore(tx, adminUserIds))
      })
    },
    authMaintenance: createAuthMaintenanceRepository(db, lockedAccounts),
    passkeys: createPasskeysRepository(db, lockedAccounts),
    loginSessions: createLoginSessionsRepository(db),
    signInRateLimits: createSignInRateLimitStore(db),
    adminUsers: createAdminUsersRepository(db),
    adminRoles: createAdminRolesRepository(db),
    adminPermissions: createAdminPermissionsRepository(db),
    refreshTokens: createRefreshTokensRepository(db),
    adminPreferences: createAdminPreferencesRepository(db),
  }
}
