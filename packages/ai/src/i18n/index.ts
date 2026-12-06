/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * `@byline/ai/i18n`: the `byline-ai` namespace, which holds every string
 * the AI assistant shows, and the `aiTranslations()` factory that builds a
 * bundle from it. Merge the result with `adminTranslations()` in the host's
 * admin configuration.
 *
 * Each locale is one JSON file beside this module. To add a locale, add its
 * file and its entry in `BUNDLES`; the key set must match `en.json`.
 */

import { type LocaleCode, mergeTranslations, type TranslationBundle } from '@byline/i18n'

import de from './de.json' with { type: 'json' }
import en from './en.json' with { type: 'json' }
import es from './es.json' with { type: 'json' }
import fr from './fr.json' with { type: 'json' }
import it from './it.json' with { type: 'json' }
import ko from './ko.json' with { type: 'json' }
import th from './th.json' with { type: 'json' }
import zhCN from './zh-CN.json' with { type: 'json' }

/** The namespace the assistant's strings are registered under. */
export const AI_TRANSLATION_NAMESPACE = 'byline-ai'

type AiNamespaceTranslations = Readonly<Record<keyof typeof en, string>>

const BUNDLES: Readonly<Record<LocaleCode, AiNamespaceTranslations>> = {
  en,
  fr,
  es,
  de,
  it,
  'zh-CN': zhCN,
  ko,
  th,
}

/** Locale codes for which this package ships a translation. */
export const aiBundledLocales: readonly LocaleCode[] = Object.freeze(Object.keys(BUNDLES))

/**
 * Builds a `TranslationBundle` carrying the `byline-ai` namespace for each
 * requested locale. `locales` defaults to `['en']`.
 *
 * @throws when a requested locale has no bundled translation.
 */
export function aiTranslations(input: { locales?: readonly LocaleCode[] } = {}): TranslationBundle {
  const locales = input.locales ?? ['en']
  const partials: TranslationBundle[] = []
  for (const locale of locales) {
    const bundle = BUNDLES[locale]
    if (bundle == null) {
      throw new Error(
        `[aiTranslations] no bundled translation for locale '${locale}'. ` +
          `Available: [${aiBundledLocales.join(', ')}].`
      )
    }
    partials.push({ [locale]: { [AI_TRANSLATION_NAMESPACE]: bundle } })
  }
  return mergeTranslations(...partials)
}
