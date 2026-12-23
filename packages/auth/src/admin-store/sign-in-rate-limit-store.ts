/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

export interface SignInRateLimitStore {
  /** Atomically increment, saturating at limit + 1; true only for the first limit calls. */
  consume(key: string, limit: number, expiresAt: Date): Promise<boolean>
  /** Remove at most 100 expired counters and return the number removed. */
  purgeExpired(before: Date): Promise<number>
}
