/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Shared i18n configuration — assembles the `defineServerConfig` /
 * `defineAdminConfig` payload from the host's locale sets and the admin
 * translation bundle.
 *
 * The locale arrays themselves live in `./locales.ts`, a dependency-free leaf
 * module exposed to public frontend code by `./public.ts`, without pulling in
 * the admin translation graph this file depends on. Re-exported here for
 * back-compat with existing `~/i18n` importers.
 *
 * `admin` locales govern the CMS admin UI language.
 * `content` locales govern the languages a document can be published in.
 */

import { aiTranslations } from '@byline/ai/i18n'
import { mergeTranslations } from '@byline/i18n'
import { adminTranslations } from '@byline/i18n/admin'

import {
  adminLocales,
  contentLocales,
  defaultAdminLocale,
  defaultContentLocale,
  type LocaleDefinition,
} from './locales.js'

export {
  adminLocales,
  contentLocales,
  defaultAdminLocale,
  defaultContentLocale,
  type LocaleDefinition,
}

/** Derived config object — passed directly to defineServerConfig / defineAdminConfig. */
export const i18n = {
  admin: {
    defaultLocale: defaultAdminLocale,
    locales: adminLocales.map((l) => l.code),
    // Optional display names for the admin language switcher. Lets you
    // author `Français` rather than the lowercase `français` that
    // Intl.DisplayNames returns; omit to fall back to Intl per code.
    localeDefinitions: adminLocales,
  },
  content: {
    defaultLocale: defaultContentLocale,
    locales: contentLocales.map((l) => l.code),
    // Optional display names for content locales. Byline doesn't render
    // these (content has no admin switcher) — a public frontend can read
    // them from getServerConfig().i18n.content.localeDefinitions to label
    // hreflang / "read this in…" affordances without a parallel map.
    localeDefinitions: contentLocales,
  },
  // Admin UI translations. `adminTranslations({...})` ships the `byline-admin`
  // namespace bundled into `@byline/i18n/admin`. A non-empty `admin.locales`
  // REQUIRES this — `initBylineCore()` throws at boot otherwise. To extend the
  // registry with your own namespace (custom fields, plugins), add another
  // bundle to the `mergeTranslations(...)` call below:
  //     myPluginTranslations({ locales: adminLocales.map((l) => l.code) })
  translations: mergeTranslations(
    adminTranslations({ locales: adminLocales.map((l) => l.code) }),
    // The AI assistant's interface strings (`byline-ai` namespace).
    aiTranslations({ locales: adminLocales.map((l) => l.code) })
  ),
}
