/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The docs search keyboard shortcut, pure and client-safe. ⌘K on Apple
 * platforms and Ctrl+K elsewhere both open the search modal; either modifier
 * is accepted everywhere, so a reader on an external keyboard is not caught out.
 */

type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'isComposing'
>

/**
 * True for ⌘K or Ctrl+K with no other modifier. A key pressed while an input
 * method is composing (Chinese, Japanese, Korean) belongs to the composition,
 * not to the page.
 */
export function isDocsSearchShortcut(event: ShortcutKeyEvent): boolean {
  if (event.isComposing) return false
  if (event.altKey || event.shiftKey) return false
  if (!event.metaKey && !event.ctrlKey) return false
  return event.key.toLowerCase() === 'k'
}

/** The shortcut as a reader on this platform would type it. */
export function docsSearchShortcutLabel(platform: string): '⌘K' | 'Ctrl K' {
  return /Mac|iPhone|iPad|iPod/.test(platform) ? '⌘K' : 'Ctrl K'
}
