/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Contracts between Byline's administrative services and a database adapter:
 * the repository interfaces and row types an adapter implements, the
 * `AdminStore` bundle it returns, the version-conflict errors a repository
 * raises, and the checks a passkey repository applies before it writes.
 *
 * They live here so that an adapter depends on `@byline/auth` and not on
 * `@byline/admin`, which owns the admin user interface. `@byline/admin`
 * re-exports every name from its existing entry points. Nothing in this
 * entry imports React, `@byline/core` or a database driver.
 */

export * from './admin-permissions-repository.js'
export * from './admin-preferences-repository.js'
export * from './admin-roles-errors.js'
export * from './admin-roles-repository.js'
export * from './admin-users-errors.js'
export * from './admin-users-repository.js'
export * from './auth-maintenance-repository.js'
export * from './login-sessions-repository.js'
export * from './passkey-storage-validation.js'
export * from './passkeys-repository.js'
export * from './refresh-tokens-repository.js'
export * from './sign-in-rate-limit-store.js'
export * from './store.js'
