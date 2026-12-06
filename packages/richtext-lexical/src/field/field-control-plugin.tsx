/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

'use client'

import { useEffect } from 'react'

import { MARKDOWN_SOURCE_VIEW_REASON, type RichTextFieldControl } from '../types'
import { useMarkdownMode } from './context/markdown-mode-context'

/**
 * Reports to the form whether this editor accepts an external write. While
 * the Markdown source view is open the editor holds a single code node and
 * suppresses form emission, so a value written underneath it could be lost or
 * mangled when the view closes. The editor is never forced out of the view.
 *
 * Renders nothing. Sits inside the editor's providers because that is where
 * the source-view mode lives.
 */
export function FieldControlPlugin({ control }: { control: { current: RichTextFieldControl } }) {
  const { markdownModeRef } = useMarkdownMode()
  useEffect(() => {
    control.current.writable = () =>
      markdownModeRef.current ? { ok: false, reason: MARKDOWN_SOURCE_VIEW_REASON } : { ok: true }
    return () => {
      control.current.writable = undefined
    }
  }, [control, markdownModeRef])
  return null
}
