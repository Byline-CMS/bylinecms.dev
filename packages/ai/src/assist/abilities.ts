/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AbilityRegistry } from '@byline/auth'

export const AI_ABILITIES = {
  use: 'ai.use',
} as const

export function registerAiAbilities(registry: AbilityRegistry): void {
  registry.register({
    key: AI_ABILITIES.use,
    label: 'Use the AI assistant',
    description: 'Generate or modify document field content with the AI assistant.',
    group: 'ai',
    source: 'admin',
  })
}
