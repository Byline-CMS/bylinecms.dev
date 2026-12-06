/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Admin-only AI server functions: the assistant's execute and discovery
 * functions. The browser reaches them through `aiAssistTransport` in
 * `@byline/host-tanstack-start/integrations/byline-ai-assistant`.
 */

export { executeAiAssist } from './assist'
export { getAiAssistDiscovery } from './discovery'
