/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { lazy, Suspense } from 'react'

import type { AdaptGeneratedValueFn, RichTextEditorComponent } from '@byline/core'

import { EditorPlaceholder } from './field/editor-placeholder'
import type { ExtensionsList } from './field/config/extensions-list'
import type { EditorConfig } from './field/config/types'

/**
 * Inside `lexicalEditor((c) => ...)` the seed always carries an
 * `ExtensionsList`, so narrow the callback parameter so callers can write
 * `c.extensions.add(...)` without a non-null assertion.
 */
export type LexicalEditorConfigureInput = Omit<EditorConfig, 'extensions'> & {
  extensions: ExtensionsList
}

type ConfigureFn = (config: LexicalEditorConfigureInput) => LexicalEditorConfigureInput

/**
 * Bundle of editor internals that are dynamically imported on first
 * mount. Kept narrow so the chunk only carries what the configure step
 * + render need — extension classes the user references directly stay
 * out of this bundle and remain tree-shakeable.
 */
interface EditorBundle {
  RichTextField: typeof import('./richtext-field').RichTextField
  defaultEditorConfig: typeof import('./field/config/default').defaultEditorConfig
  defaultExtensionsList: typeof import('./field/config/default-extensions').defaultExtensionsList
  cloneDeep: <T>(value: T) => T
}

let editorBundlePromise: Promise<EditorBundle> | null = null

function loadEditorBundle(): Promise<EditorBundle> {
  // Memoize the import so multiple `lexicalEditor()` calls share one chunk
  // load — React.lazy already caches per-wrapper, but consumers that call
  // the factory more than once would otherwise create parallel promises.
  if (!editorBundlePromise) {
    editorBundlePromise = (async () => {
      const [richtextMod, defaultMod, extensionsMod, cloneDeepMod] = await Promise.all([
        import('./richtext-field'),
        import('./field/config/default'),
        import('./field/config/default-extensions'),
        // Use the in-package cloneDeep rather than pulling the whole lodash-es
        // namespace (a dynamic `import('lodash-es')` defeats tree-shaking and
        // emits a ~85KB chunk shared onto unrelated bundles). The local util
        // also preserves functions/classes by reference — `structuredClone`
        // would throw on the Lexical node classes in the config.
        import('./field/utils/cloneDeep'),
      ])
      return {
        RichTextField: richtextMod.RichTextField,
        defaultEditorConfig: defaultMod.defaultEditorConfig,
        defaultExtensionsList: extensionsMod.defaultExtensionsList,
        cloneDeep: cloneDeepMod.cloneDeep,
      }
    })()
  }
  return editorBundlePromise
}

/**
 * Returns a `RichTextEditorComponent` with editor settings baked in. Use
 * this at the registration site in your admin config when you want to
 * customise the editor across the whole installation. Per-field overrides
 * via `RichTextField.editorConfig` are MERGED over the baked config at
 * render time (settings win per-key, most specific first) — but the baked
 * `extensions` graph survives, since schema-side configs cannot carry
 * extension references. See `resolveEditorConfig`.
 *
 * The returned component is lazy: the editor module graph (RichTextField
 * + every built-in extension + the Lexical core) is dynamically imported
 * on first mount, so callers that merely *reference* `lexicalEditor` at
 * registration time don't drag the editor onto every bundle that touches
 * the registration. The `configure` callback runs once the chunk has
 * loaded, with the same seed it received before.
 *
 * The `configure` callback receives a deep clone of `defaultEditorConfig`
 * with `extensions` populated from `defaultExtensionsList()`. Mutate the
 * clone freely — it's local to this call. Use the chainable
 * `c.extensions.add(...)`, `.remove(...)`, `.replace(...)`, and
 * `.configure(...)` methods to manipulate the extension graph.
 *
 * Calling `lexicalEditor()` with no argument is equivalent to
 * registering `RichTextField` directly with the package defaults.
 *
 * @example
 * ```ts
 * import { lexicalEditor, TableExtension } from '@byline/richtext-lexical'
 *
 * defineAdminConfig({
 *   fields: {
 *     richText: {
 *       editor: lexicalEditor((c) => {
 *         c.extensions.remove(TableExtension)        // drop a built-in
 *         c.settings.placeholderText = 'Start writing...'
 *         return c
 *       }),
 *     },
 *   },
 * })
 * ```
 */
export function lexicalEditor(configure?: ConfigureFn): RichTextEditorComponent {
  // The configure step runs once per `lexicalEditor()` call, when the editor
  // chunk first loads, whether the first caller is a mounting field or the
  // generated-value adapter below.
  let bakedPromise: Promise<{ bundle: EditorBundle; baked: EditorConfig | undefined }> | null = null
  const loadBaked = () => {
    if (!bakedPromise) {
      bakedPromise = loadEditorBundle().then((bundle) => {
        let baked: EditorConfig | undefined
        if (configure) {
          const seed: LexicalEditorConfigureInput = {
            ...bundle.cloneDeep(bundle.defaultEditorConfig),
            extensions: bundle.defaultExtensionsList(),
          }
          baked = configure(seed)
        }
        return { bundle, baked }
      })
    }
    return bakedPromise
  }

  const Lazy = lazy(async () => {
    const {
      bundle: { RichTextField },
      baked,
    } = await loadBaked()

    // biome-ignore lint/correctness/noComponentHookFactories: resolved once per lexicalEditor() call at config time, not per render
    const Configured: RichTextEditorComponent = (props) => (
      <RichTextField {...props} editorConfig={baked} />
    )
    return { default: Configured as React.ComponentType<any> }
  })

  // biome-ignore lint/correctness/noComponentHookFactories: lexicalEditor() runs once at config time and returns this stable component
  const ConfiguredEditor: RichTextEditorComponent = (props) => (
    <Suspense
      fallback={
        // Mirror the `byline-field-richtext` / `byline-field-richtext-body`
        // shell that `RichTextField` renders so the visible cold-load
        // sequence is just "shimmer → editor" instead of
        // "blank → shimmer → editor".
        <div className="byline-field-richtext">
          <div className="byline-field-richtext-body">
            <EditorPlaceholder />
          </div>
        </div>
      }
    >
      <Lazy {...(props as object)} />
    </Suspense>
  )

  // Mount-independent capability: shape a generated value for the node types
  // this editor accepts on the target field. The measuring code is imported
  // on first use, so it stays out of every bundle that only references the
  // registration.
  let adapterPromise: Promise<AdaptGeneratedValueFn> | null = null
  ConfiguredEditor.adaptGeneratedValue = async (value, target) => {
    if (!adapterPromise) {
      adapterPromise = Promise.all([loadBaked(), import('./adapt-generated-value')]).then(
        ([{ baked }, mod]) => mod.createGeneratedValueAdapter(baked)
      )
    }
    const adapt = await adapterPromise
    return adapt(value, target)
  }
  return ConfiguredEditor
}
