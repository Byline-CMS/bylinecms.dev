/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/** The model providers the assistant can call. */
export const PROVIDERS = ['openai', 'google', 'anthropic'] as const

export type Provider = (typeof PROVIDERS)[number]
