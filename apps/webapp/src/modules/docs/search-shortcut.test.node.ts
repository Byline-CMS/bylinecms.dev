import { describe, expect, it } from 'vitest'

import { docsSearchShortcutLabel, isDocsSearchShortcut } from './search-shortcut.js'

const key = (over: Partial<KeyboardEvent>) => ({
  key: 'k',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  isComposing: false,
  ...over,
})

describe('docs search shortcut', () => {
  it('opens on ⌘K or Ctrl+K only', () => {
    expect(isDocsSearchShortcut(key({ metaKey: true }))).toBe(true)
    expect(isDocsSearchShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isDocsSearchShortcut(key({ key: 'K', metaKey: true }))).toBe(true)
    expect(isDocsSearchShortcut(key({}))).toBe(false)
    expect(isDocsSearchShortcut(key({ metaKey: true, shiftKey: true }))).toBe(false)
    expect(isDocsSearchShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false)
    expect(isDocsSearchShortcut(key({ key: 'j', metaKey: true }))).toBe(false)
  })

  it('ignores keys pressed while an IME is composing', () => {
    expect(isDocsSearchShortcut(key({ metaKey: true, isComposing: true }))).toBe(false)
  })

  it('names the shortcut for the platform', () => {
    expect(docsSearchShortcutLabel('MacIntel')).toBe('⌘K')
    expect(docsSearchShortcutLabel('iPad')).toBe('⌘K')
    expect(docsSearchShortcutLabel('Win32')).toBe('Ctrl K')
    expect(docsSearchShortcutLabel('Linux x86_64')).toBe('Ctrl K')
  })
})
