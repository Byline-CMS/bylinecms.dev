/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Registers Byline's admin config (collection admin UI configs,
 * field editors, i18n, routes) in the current module graph. The `_byline`
 * route registers it from two complementary points: a dynamic import in
 * `route.tsx` covers child loaders, while the side-effect import in
 * `route.lazy.tsx` covers component render and initial hydration. Keeping
 * both imports behind `_byline/*` keeps the admin graph off public routes.
 *
 * In TanStack Start the server entry (`src/server.ts`) and the SSR rendering
 * context run in separate Vite environments, so
 * importing this file from `src/server.ts` would NOT propagate the
 * registration into the SSR render module graph.
 */

import { createAiAssistant } from '@byline/ai/assistant'
import type { AdminConfig } from '@byline/core'
import { defineAdminConfig } from '@byline/core'
import { aiAssistTransport } from '@byline/host-tanstack-start/integrations/byline-ai-assistant'
import { RichTextField as LexicalRichTextField } from '@byline/richtext-lexical'

// Import `lexicalEditor` instead of (or alongside) `RichTextField` if you
// want to register the editor with site-wide custom settings. See the
// commented `richText` block below for the exact shape.
// import { lexicalEditor } from '@byline/richtext-lexical'

import { DocsAdmin } from './collections/docs/admin.js'
import { collections } from './collections/index.js'
import { MediaAdmin } from './collections/media/admin.js'
import { NewsAdmin } from './collections/news/admin.js'
import { NewsCategoriesAdmin } from './collections/news-categories/admin.js'
import { PagesAdmin } from './collections/pages/admin.js'
import { i18n } from './i18n.js'
import { routes } from './routes.js'
import { SiteSettingsAdmin } from './singletons/site-settings/admin.js'

export const config: AdminConfig = {
  i18n,
  routes,
  collections,
  collectionGroups: [{ name: 'settings', label: 'Settings' }],
  admin: [DocsAdmin, NewsAdmin, PagesAdmin, MediaAdmin, NewsCategoriesAdmin, SiteSettingsAdmin],
  // The AI assistant: a panel that works beside every document form, opened
  // from the form's menu row or from the button beside a text or rich-text
  // field. `aiAssistTransport` reaches the host's assist server functions.
  // The server decides who may use it: a viewer needs the `ai.use` ability
  // (see `registerAiAbilities` in `server.config.ts`) and at least one
  // provider API key must be configured, so it stays hidden until both are
  // in place. Remove this line to leave the assistant out. Its interface
  // strings are merged in `byline/i18n.ts`.
  assistant: createAiAssistant({ transport: aiAssistTransport }),
  fields: {
    // Default registration — every `type: 'richText'` field gets the full
    // Lexical feature set unless overridden per-field via
    // `RichTextField.editorConfig` (see `byline/fields/lexical-richtext-compact.ts`
    // for the per-field pattern).
    richText: { editor: LexicalRichTextField },

    // ---------------------------------------------------------------------
    // Alternatively — register the editor with site-wide custom settings
    // and an edited extensions list. The `configure` callback receives a
    // fresh seed (default settings + the canonical extensions list), and
    // mutations are local to this call. Per-field `editorConfig`
    // continues to take precedence over whatever is baked in here.
    //
    // import { builtInExtensions, lexicalEditor } from '@byline/richtext-lexical/config'
    //
    // richText: {
    //   editor: lexicalEditor((c) => {
    //     c.extensions
    //       .remove(builtInExtensions.Table)
    //       .remove(builtInExtensions.CodeHighlight)
    //       .remove(builtInExtensions.Admonition)
    //     c.settings.placeholderText = 'Start writing...'
    //     return c
    //   }),
    // },
    // ---------------------------------------------------------------------
    //
    // Or — register the editor with the Markdown source toggle and Markdown
    // shortcuts on every richtext field. The news collection uses it for
    // one field; see `fields/lexical-richtext-site.tsx`.
    //
    // import { LexicalRichTextSite } from './fields/lexical-richtext-site.js'
    // richText: { editor: LexicalRichTextSite },
    // ---------------------------------------------------------------------
  },
}

defineAdminConfig(config)
