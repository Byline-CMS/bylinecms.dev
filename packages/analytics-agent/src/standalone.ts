/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { analyticsAgentConfigFromScript, installAnalyticsAgent } from './index.js'

try {
  const script = document.currentScript as HTMLScriptElement | null
  // A consent owner withdraws the agent by removing this element. If that
  // happens while the file is still loading, the browser runs it anyway, after
  // the stop signal has already gone by. An element that is no longer in the
  // document means consent is no longer held, so nothing is installed.
  if (script?.isConnected === true) {
    const config = analyticsAgentConfigFromScript(script)
    if (config != null) installAnalyticsAgent(config)
  }
} catch {
  // Loading analytics must never affect the host page.
}
