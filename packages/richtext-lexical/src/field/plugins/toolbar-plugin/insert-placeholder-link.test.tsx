import {
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getRoot,
  $setSelection,
  COMMAND_PRIORITY_NORMAL,
  KEY_MODIFIER_COMMAND,
  type LexicalEditor,
} from 'lexical'
import { describe, expect, it } from 'vitest'

import { $isLinkNode, type LinkNode } from '../../extensions/link'
import { buildFullEditor } from '../../test-support/build-test-editor'
import { insertPlaceholderLink } from './index'

type Point = { paragraph: number; offset: number }

/** Two paragraphs, "first" and "second", with a text selection between two points. */
function seed(editor: LexicalEditor, anchor: Point, focus: Point): void {
  editor.update(
    () => {
      const texts = ['first', 'second'].map((text) => $createTextNode(text))
      $getRoot()
        .clear()
        .append(...texts.map((text) => $createParagraphNode().append(text)))
      const selection = $createRangeSelection()
      selection.anchor.set(texts[anchor.paragraph].getKey(), anchor.offset, 'text')
      selection.focus.set(texts[focus.paragraph].getKey(), focus.offset, 'text')
      $setSelection(selection)
    },
    { discrete: true }
  )
}

function linkNodes(editor: LexicalEditor): LinkNode[] {
  return editor.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .flatMap((block) => ('getChildren' in block ? (block.getChildren() as unknown[]) : []))
      .filter((node): node is LinkNode => $isLinkNode(node as never))
  )
}

function attributesOf(editor: LexicalEditor): unknown[] {
  const links = linkNodes(editor)
  return editor.getEditorState().read(() => links.map((link) => link.getLatest().__attributes))
}

describe('insertPlaceholderLink', () => {
  it('wraps selected text in a link with well-formed attributes', () => {
    const editor = buildFullEditor()
    seed(editor, { paragraph: 0, offset: 0 }, { paragraph: 0, offset: 5 })
    insertPlaceholderLink(editor, editor)
    editor.update(() => {}, { discrete: true })
    expect(attributesOf(editor)).toEqual([{ linkType: 'custom', url: 'https://' }])
    editor.dispose()
  })

  it('does nothing for a collapsed selection', () => {
    const editor = buildFullEditor()
    seed(editor, { paragraph: 0, offset: 2 }, { paragraph: 0, offset: 2 })
    insertPlaceholderLink(editor, editor)
    editor.update(() => {}, { discrete: true })
    expect(linkNodes(editor)).toHaveLength(0)
    editor.dispose()
  })

  it('links a selection whose anchor and focus offsets are equal but in different paragraphs', () => {
    const editor = buildFullEditor()
    seed(editor, { paragraph: 0, offset: 0 }, { paragraph: 1, offset: 0 })
    insertPlaceholderLink(editor, editor)
    editor.update(() => {}, { discrete: true })
    expect(attributesOf(editor)).toContainEqual({ linkType: 'custom', url: 'https://' })
    editor.dispose()
  })

  it('stores object attributes when run from a key command listener, as Cmd/Ctrl+K does', () => {
    const editor = buildFullEditor()
    seed(editor, { paragraph: 0, offset: 0 }, { paragraph: 0, offset: 5 })
    const unregister = editor.registerCommand(
      KEY_MODIFIER_COMMAND,
      () => {
        insertPlaceholderLink(editor, editor)
        return true
      },
      COMMAND_PRIORITY_NORMAL
    )
    editor.dispatchCommand(KEY_MODIFIER_COMMAND, new KeyboardEvent('keydown', { code: 'KeyK' }))
    editor.update(() => {}, { discrete: true })
    unregister()
    const attributes = attributesOf(editor)
    expect(attributes).toEqual([{ linkType: 'custom', url: 'https://' }])
    editor.dispose()
  })
})
