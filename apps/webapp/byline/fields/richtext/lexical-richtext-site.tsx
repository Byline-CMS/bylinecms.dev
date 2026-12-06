/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * **Admin-side module.** Exports `LexicalRichTextSite`, the rich-text editor
 * this application registers site-wide in `byline/admin.config.ts` under
 * `fields.richText.editor`. It is consumed admin-side and never from a
 * schema.
 *
 * It is the default Lexical editor with three changes: the floating
 * text-format popover is removed from the root editor, the Markdown source
 * toggle is on, and Markdown shortcuts are on.
 *
 * The AI assistant is not part of the editor. It is registered once, on
 * `assistant` in `byline/admin.config.ts`, and works beside every form.
 *
 * Pairs with a plain `{ type: 'richText' }` entry on the schema side:
 * schema files must stay React-free and tsx-loadable.
 *
 * See `docs/04-collections/01-fields.md` for the schema-vs-admin model.
 */

import type { RichTextEditorProps } from '@byline/core'
import { builtInExtensions, lexicalEditor } from '@byline/richtext-lexical/config'

/**
 * A `RichTextEditorComponent` for the site-wide registration:
 *
 * ```ts
 * fields: {
 *   richText: { editor: LexicalRichTextSite },
 * }
 * ```
 */
export const LexicalRichTextSite = lexicalEditor((c) => {
  c.extensions.remove(builtInExtensions.FloatingTextFormat)
  // The document-level "view as Markdown source" toolbar toggle (the
  // capital-M button). The setting lives on the baked registration config so
  // every rich-text field gets it; a schema-side `editorConfig` on one field
  // replaces this baked config for that field.
  c.settings.controls.markdownToggle = true
  // Inline as-you-type Markdown shortcuts (`# ` → H1, `- ` → list, `**x**`
  // → bold, `| a | b |` → table, `:::note` → admonition, …). Uses the same
  // BYLINE_TRANSFORMERS set as the source toggle. Remove this line to disable.
  c.settings.markdownShortcuts = true
  return c
}) satisfies (props: RichTextEditorProps) => React.JSX.Element
