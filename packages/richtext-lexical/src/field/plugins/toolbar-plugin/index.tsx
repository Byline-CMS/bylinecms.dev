'use client'

/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import type * as React from 'react'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'

import { $createCodeNode, $isCodeNode, CodeNode } from '@lexical/code'
// Lexical 0.51 moved the Prism language tables out of `@lexical/code` and
// into `@lexical/code-prism`, alongside the tokenizer that populates them.
// `@lexical/code-shiki` is the other highlighter and exposes
// `getCodeLanguageOptions()` instead of these maps, so a switch to it would
// change this dropdown's source of truth, not just its import path.
import {
  CODE_LANGUAGE_FRIENDLY_NAME_MAP,
  CODE_LANGUAGE_MAP,
  getLanguageFriendlyName,
} from '@lexical/code-prism'
import {
  $isListNode,
  CheckListExtension,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListItemNode,
  ListNode,
  REMOVE_LIST_COMMAND,
} from '@lexical/list'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $isDecoratorBlockNode } from '@lexical/react/LexicalDecoratorBlockNode'
import {
  useExtensionDependency,
  useOptionalExtensionDependency,
} from '@lexical/react/useExtensionComponent'
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  HeadingNode,
  type HeadingTagType,
  QuoteNode,
} from '@lexical/rich-text'
import { $setBlocksType } from '@lexical/selection'
import { $isTableNode } from '@lexical/table'
import {
  $findMatchingParent,
  $getNearestBlockElementAncestorOrThrow,
  $getNearestNodeOfType,
  mergeRegister,
} from '@lexical/utils'
// import { formatDrawerSlug, useEditDepth, useModal as usePayloadModal } from '@payloadcms/ui'
import type { LexicalCommand, LexicalEditor, NodeKey } from 'lexical'
import {
  $createParagraphNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_NORMAL,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  KEY_MODIFIER_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  UNDO_COMMAND,
} from 'lexical'

import { useEditorConfig } from '../../config/editor-config-context'
import {
  BylineToolbarExtension,
  selectToolbarItems,
} from '../../extensions/byline-toolbar/byline-toolbar-extension'
import {
  $isLinkNode,
  type LinkAttributes,
  LinkExtension,
  OPEN_LINK_MODAL_COMMAND,
  TOGGLE_LINK_COMMAND,
} from '../../extensions/link'
import { canUseMarkdownSourceMode, useMarkdownToggle } from '../../hooks/use-markdown-toggle'
import { useIsApplePlatform } from '../../hooks/use-platform-modifier'
import { DropDown, DropDownItem } from '../../ui/dropdown'
import { getSelectedNode } from '../../utils/getSelectedNode'
import { ToolbarActiveEditorProvider } from './toolbar-active-editor'

const blockTypeToBlockName = {
  bullet: 'Bulleted List',
  check: 'Check List',
  code: 'Code Block',
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  h4: 'Heading 4',
  h5: 'Heading 5',
  h6: 'Heading 6',
  number: 'Numbered List',
  paragraph: 'Normal',
  quote: 'Quote',
}

const rootTypeToRootName = {
  root: 'Root',
  table: 'Table',
}

function getCodeLanguageOptions(): Array<[string, string]> {
  const options: Array<[string, string]> = []

  for (const [lang, friendlyName] of Object.entries(CODE_LANGUAGE_FRIENDLY_NAME_MAP)) {
    options.push([lang, friendlyName])
  }

  return options
}

const CODE_LANGUAGE_OPTIONS = getCodeLanguageOptions()

function dropDownActiveClass(active: boolean): string {
  if (active) return 'active dropdown-item-active'
  return ''
}

export type BlockFormat =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'bullet'
  | 'number'
  | 'check'
  | 'quote'
  | 'code'

/**
 * Block formats this editor can actually produce. Paragraph is always
 * available.
 *
 * Structural availability comes from REGISTERED NODES, not from whether
 * an extension appears in the configuration list: table and list nodes
 * arrive through `@lexical/table` and `@lexical/list` dependencies, so a
 * membership test would be wrong for exactly those cases.
 *
 * Registered nodes are necessary but not always sufficient.
 * `hasCheckListBehaviour` is passed in because check lists need
 * `CheckListExtension` registered as well as the list nodes — removing
 * that extension alone leaves `ListNode` and `ListItemNode` in place, so
 * a node-only rule would keep offering a control that no longer works.
 *
 * This is a correctness concern rather than a cosmetic one: creating an
 * unregistered node throws "Attempted to create node X that was not
 * configured to be used on the editor", so an offered-but-unsupported
 * format is a crash.
 */
export function availableBlockFormats(
  editor: LexicalEditor,
  hasCheckListBehaviour: boolean
): BlockFormat[] {
  const formats: BlockFormat[] = ['paragraph']
  if (editor.hasNodes([HeadingNode])) formats.push('h1', 'h2', 'h3', 'h4')
  if (editor.hasNodes([ListNode, ListItemNode])) {
    formats.push('bullet', 'number')
    if (hasCheckListBehaviour) formats.push('check')
  }
  if (editor.hasNodes([QuoteNode])) formats.push('quote')
  if (editor.hasNodes([CodeNode])) formats.push('code')
  return formats
}

function BlockFormatDropDown({
  editor,
  blockType,
  rootType,
  disabled = false,
}: {
  blockType: keyof typeof blockTypeToBlockName
  rootType: keyof typeof rootTypeToRootName
  editor: LexicalEditor
  disabled?: boolean
}): React.JSX.Element | null {
  // Entries follow what the resolved editor can actually produce, so
  // removing an extension removes its control along with its node
  // registration — no flag in EditorSettings is involved.
  const [composerEditor] = useLexicalComposerContext()
  const hasCheckListBehaviour = useOptionalExtensionDependency(CheckListExtension) !== undefined
  const formats = availableBlockFormats(composerEditor, hasCheckListBehaviour)

  const formatParagraph = (): void => {
    editor.update(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () => $createParagraphNode())
      }
    })
  }

  const formatHeading = (headingSize: HeadingTagType): void => {
    if (blockType !== headingSize) {
      editor.update(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          $setBlocksType(selection, () => $createHeadingNode(headingSize))
        }
      })
    }
  }

  const formatBulletList = (): void => {
    if (blockType !== 'bullet') {
      editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)
    } else {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined)
    }
  }

  const formatCheckList = (): void => {
    if (blockType !== 'check') {
      editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined)
    } else {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined)
    }
  }

  const formatNumberedList = (): void => {
    if (blockType !== 'number') {
      editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)
    } else {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined)
    }
  }

  const formatQuote = (): void => {
    if (blockType !== 'quote') {
      editor.update(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          $setBlocksType(selection, () => $createQuoteNode())
        }
      })
    }
  }

  const formatCode = (): void => {
    if (blockType !== 'code') {
      editor.update(() => {
        let selection = $getSelection()

        if ($isRangeSelection(selection)) {
          if (selection.isCollapsed()) {
            $setBlocksType(selection, () => $createCodeNode())
          } else {
            const textContent = selection.getTextContent()
            const codeNode = $createCodeNode()
            selection.insertNodes([codeNode])
            selection = $getSelection()
            if ($isRangeSelection(selection)) {
              selection.insertRawText(textContent)
            }
          }
        }
      })
    }
  }

  // Paragraph alone is not a choice — with every structural format
  // removed the control would offer a single no-op entry.
  if (formats.length === 1) return null

  return (
    <DropDown
      disabled={disabled}
      buttonClassName="toolbar-item block-controls"
      buttonIconClassName={`icon block-type ${blockType}`}
      buttonLabel={blockTypeToBlockName[blockType]}
      buttonAriaLabel="Formatting options for text style"
    >
      <DropDownItem
        className={`item ${dropDownActiveClass(blockType === 'paragraph')}`}
        onClick={formatParagraph}
      >
        <i className="icon paragraph" />
        <span className="text">Normal</span>
      </DropDownItem>
      {formats.includes('h1') && (
        <>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'h1')}`}
            onClick={() => {
              formatHeading('h1')
            }}
          >
            <i className="icon h1" />
            <span className="text">Heading 1</span>
          </DropDownItem>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'h2')}`}
            onClick={() => {
              formatHeading('h2')
            }}
          >
            <i className="icon h2" />
            <span className="text">Heading 2</span>
          </DropDownItem>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'h3')}`}
            onClick={() => {
              formatHeading('h3')
            }}
          >
            <i className="icon h3" />
            <span className="text">Heading 3</span>
          </DropDownItem>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'h4')}`}
            onClick={() => {
              formatHeading('h4')
            }}
          >
            <i className="icon h4" />
            <span className="text">Heading 4</span>
          </DropDownItem>
        </>
      )}
      {formats.includes('bullet') && (
        <>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'bullet')}`}
            onClick={formatBulletList}
          >
            <i className="icon bullet-list" />
            <span className="text">Bullet List</span>
          </DropDownItem>
          <DropDownItem
            className={`item ${dropDownActiveClass(blockType === 'number')}`}
            onClick={formatNumberedList}
          >
            <i className="icon numbered-list" />
            <span className="text">Numbered List</span>
          </DropDownItem>
        </>
      )}

      {formats.includes('check') && (
        <DropDownItem
          className={`item ${dropDownActiveClass(blockType === 'check')}`}
          onClick={formatCheckList}
        >
          <i className="icon check-list" />
          <span className="text">Check List</span>
        </DropDownItem>
      )}

      {formats.includes('quote') && (
        <DropDownItem
          className={`item ${dropDownActiveClass(blockType === 'quote')}`}
          onClick={formatQuote}
        >
          <i className="icon quote" />
          <span className="text">Quote</span>
        </DropDownItem>
      )}
      {formats.includes('code') && (
        <DropDownItem
          className={`item ${dropDownActiveClass(blockType === 'code')}`}
          onClick={formatCode}
        >
          <i className="icon code" />
          <span className="text">Code Block</span>
        </DropDownItem>
      )}
    </DropDown>
  )
}

function Divider(): React.JSX.Element {
  return <div className="divider" />
}

/**
 * Wraps the current selection in a placeholder LinkNode and opens the link
 * modal. Does nothing for a collapsed selection — an empty selection can't
 * be wrapped in a link. Shared by the toolbar link button and Cmd/Ctrl+K.
 */
export function insertPlaceholderLink(editor: LexicalEditor, activeEditor: LexicalEditor): void {
  const editorState = activeEditor.getEditorState()
  editorState.read(() => {
    const selection = $getSelection()
    if ($isRangeSelection(selection) && !selection.isCollapsed()) {
      const linkAttributes: LinkAttributes = {
        linkType: 'custom',
        url: 'https://',
      }
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, linkAttributes)
      editor.dispatchCommand(OPEN_LINK_MODAL_COMMAND, undefined)
    }
  })
}

export function ToolbarPlugin(): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const [activeEditor, setActiveEditor] = useState(editor)
  const [blockType, setBlockType] = useState<keyof typeof blockTypeToBlockName>('paragraph')
  const [rootType, setRootType] = useState<keyof typeof rootTypeToRootName>('root')
  const [selectedElementKey, setSelectedElementKey] = useState<NodeKey | null>(null)
  const [_toggleAiDrawerCommand, _setToggleAiDrawerCommand] = useState<LexicalCommand<void> | null>(
    null
  )

  const [isLink, setIsLink] = useState(false)
  const [isBold, setIsBold] = useState(false)
  const [isItalic, setIsItalic] = useState(false)
  const [isUnderline, setIsUnderline] = useState(false)
  const [isStrikethrough, setIsStrikethrough] = useState(false)
  const [isSubscript, setIsSubscript] = useState(false)
  const [isSuperscript, setIsSuperscript] = useState(false)
  const [isCode, setIsCode] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [isRTL, _setIsRTL] = useState(false)
  const [codeLanguage, setCodeLanguage] = useState<string>('')
  const [isEditable, setIsEditable] = useState(() => editor.isEditable())
  const { config: toolbarConfig } = useExtensionDependency(BylineToolbarExtension)
  const insertMenuItems = useMemo(
    () => selectToolbarItems(toolbarConfig.items, 'insert-menu'),
    [toolbarConfig.items]
  )
  const trailingToolbarItems = useMemo(
    () => selectToolbarItems(toolbarConfig.items, 'toolbar'),
    [toolbarConfig.items]
  )
  const hasLinkExtension = useOptionalExtensionDependency(LinkExtension) !== undefined
  const {
    uuid,
    config: {
      controls: { textAlignment, undoRedo, blockFormat, inlineCode, markdownToggle },
    },
  } = useEditorConfig()
  const { isMarkdown, toggleMarkdown } = useMarkdownToggle()
  // Resolved after mount so the first client render matches the server;
  // reading the platform during render mismatches on hydration.
  const isApple = useIsApplePlatform()
  // Source mode needs a CodeNode to hold the Markdown text, so the
  // control follows that capability as well as the preference.
  const canToggleMarkdown = canUseMarkdownSourceMode(editor)
  // const { openModal } = usePayloadModal()
  // const editDepth = useEditDepth()

  const $updateToolbar = useCallback(() => {
    const selection = $getSelection()
    if ($isRangeSelection(selection)) {
      const anchorNode = selection.anchor.getNode()
      let element =
        anchorNode.getKey() === 'root'
          ? anchorNode
          : $findMatchingParent(anchorNode, (e) => {
              const parent = e.getParent()
              return parent !== null && $isRootOrShadowRoot(parent)
            })

      if (element === null) {
        element = anchorNode.getTopLevelElementOrThrow()
      }

      const elementKey = element.getKey()
      const elementDOM = activeEditor.getElementByKey(elementKey)

      // Update text format
      setIsBold(selection.hasFormat('bold'))
      setIsItalic(selection.hasFormat('italic'))
      setIsUnderline(selection.hasFormat('underline'))
      setIsStrikethrough(selection.hasFormat('strikethrough'))
      setIsSubscript(selection.hasFormat('subscript'))
      setIsSuperscript(selection.hasFormat('superscript'))
      setIsCode(selection.hasFormat('code'))
      // setIsRTL($isParentElementRTL(selection))

      // Update links
      const node = getSelectedNode(selection)
      const parent = node.getParent()
      if ($isLinkNode(parent) || $isLinkNode(node)) {
        setIsLink(true)
      } else {
        setIsLink(false)
      }

      const tableNode = $findMatchingParent(node, $isTableNode)
      if ($isTableNode(tableNode)) {
        setRootType('table')
      } else {
        setRootType('root')
      }

      if (elementDOM !== null) {
        setSelectedElementKey(elementKey)
        if ($isListNode(element)) {
          const parentList = $getNearestNodeOfType<ListNode>(anchorNode, ListNode)
          const type = parentList != null ? parentList.getListType() : element.getListType()
          setBlockType(type)
        } else {
          const type = $isHeadingNode(element) ? element.getTag() : element.getType()
          if (type in blockTypeToBlockName) {
            setBlockType(type as keyof typeof blockTypeToBlockName)
          }
          if ($isCodeNode(element)) {
            const language = element.getLanguage() as keyof typeof CODE_LANGUAGE_MAP
            setCodeLanguage(language != null ? (CODE_LANGUAGE_MAP[language] ?? language) : '')
          }
        }
      }
    }
  }, [activeEditor])

  useEffect(() => {
    return editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      (_payload, newEditor) => {
        $updateToolbar()
        setActiveEditor(newEditor)
        return false
      },
      COMMAND_PRIORITY_CRITICAL
    )
  }, [editor, $updateToolbar])

  useEffect(() => {
    return mergeRegister(
      editor.registerEditableListener((editable) => {
        setIsEditable(editable)
      }),
      activeEditor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          $updateToolbar()
        })
      }),
      activeEditor.registerCommand<boolean>(
        CAN_UNDO_COMMAND,
        (payload) => {
          setCanUndo(payload)
          return false
        },
        COMMAND_PRIORITY_CRITICAL
      ),
      activeEditor.registerCommand<boolean>(
        CAN_REDO_COMMAND,
        (payload) => {
          setCanRedo(payload)
          return false
        },
        COMMAND_PRIORITY_CRITICAL
      )
    )
  }, [$updateToolbar, activeEditor, editor])

  const clearFormatting = useCallback(() => {
    activeEditor.update(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection)) {
        const anchor = selection.anchor
        const focus = selection.focus
        const nodes = selection.getNodes()

        if (anchor.key === focus.key && anchor.offset === focus.offset) {
          return
        }

        nodes.forEach((node, idx) => {
          // We split the first and last node by the selection
          // So that we don't format unselected text inside those nodes
          if ($isTextNode(node)) {
            // Use a separate variable to ensure TS does not lose the refinement
            let textNode = node
            if (idx === 0 && anchor.offset !== 0) {
              textNode = textNode.splitText(anchor.offset)[1] ?? textNode
            }
            if (idx === nodes.length - 1) {
              textNode = textNode.splitText(focus.offset)[0] ?? textNode
            }

            if (textNode.__style !== '') {
              textNode.setStyle('')
            }
            if (textNode.__format !== 0) {
              textNode.setFormat(0)
              $getNearestBlockElementAncestorOrThrow(textNode).setFormat('')
            }
          } else if ($isHeadingNode(node) || $isQuoteNode(node)) {
            node.replace($createParagraphNode(), true)
          } else if ($isDecoratorBlockNode(node)) {
            node.setFormat('')
          }
        })
      }
    })
  }, [activeEditor])

  // const linkDrawerSlug = formatDrawerSlug({
  //   slug: `rich-text-link-lexical-${uuid}`,
  //   depth: editDepth,
  // })

  const insertLink = useCallback(() => {
    if (!isLink) {
      insertPlaceholderLink(editor, activeEditor)
    } else {
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
    }
  }, [editor, isLink, activeEditor])

  // Cmd/Ctrl+K behaves exactly like the toolbar link button, so the shortcut
  // can never store a link whose attributes are not a LinkAttributes object.
  useEffect(() => {
    return activeEditor.registerCommand(
      KEY_MODIFIER_COMMAND,
      (payload) => {
        const event: KeyboardEvent = payload
        const { code, ctrlKey, metaKey } = event

        if (code === 'KeyK' && (ctrlKey || metaKey)) {
          event.preventDefault()
          if (!hasLinkExtension) {
            return false
          }
          insertLink()
          return true
        }
        return false
      },
      COMMAND_PRIORITY_NORMAL
    )
  }, [activeEditor, hasLinkExtension, insertLink])

  const onCodeLanguageSelect = useCallback(
    (value: string) => {
      activeEditor.update(() => {
        if (selectedElementKey !== null) {
          const node = $getNodeByKey(selectedElementKey)
          if ($isCodeNode(node)) {
            node.setLanguage(value)
          }
        }
      })
    },
    [activeEditor, selectedElementKey]
  )

  return (
    <div className="toolbar">
      {undoRedo && (
        <>
          <button
            disabled={!canUndo || !isEditable}
            onClick={() => {
              activeEditor.dispatchCommand(UNDO_COMMAND, undefined)
            }}
            title={isApple ? 'Undo (⌘Z)' : 'Undo (Ctrl+Z)'}
            type="button"
            className="toolbar-item spaced"
            aria-label="Undo"
          >
            <i className="format undo" />
          </button>
          <button
            disabled={!canRedo || !isEditable}
            onClick={() => {
              activeEditor.dispatchCommand(REDO_COMMAND, undefined)
            }}
            title={isApple ? 'Redo (⌘Y)' : 'Redo (Ctrl+Y)'}
            type="button"
            className="toolbar-item"
            aria-label="Redo"
          >
            <i className="format redo" />
          </button>
          <Divider />
        </>
      )}

      {blockType in blockTypeToBlockName && activeEditor === editor && (
        <>
          {blockFormat && (
            <>
              <BlockFormatDropDown
                disabled={!isEditable}
                blockType={blockType}
                rootType={rootType}
                editor={editor}
              />
              <Divider />
            </>
          )}

          {textAlignment && (
            <>
              <DropDown
                disabled={!isEditable}
                buttonLabel="Align"
                buttonIconClassName="icon left-align"
                buttonClassName="toolbar-item spaced alignment"
                buttonAriaLabel="Formatting options for text alignment"
              >
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'left')
                  }}
                  className="item"
                >
                  <i className="icon left-align" />
                  <span className="text">Left Align</span>
                </DropDownItem>
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'center')
                  }}
                  className="item"
                >
                  <i className="icon center-align" />
                  <span className="text">Center Align</span>
                </DropDownItem>
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'right')
                  }}
                  className="item"
                >
                  <i className="icon right-align" />
                  <span className="text">Right Align</span>
                </DropDownItem>
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'justify')
                  }}
                  className="item"
                >
                  <i className="icon justify-align" />
                  <span className="text">Justify Align</span>
                </DropDownItem>
                <Divider />
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)
                  }}
                  className="item"
                >
                  <i className={`icon ${isRTL ? 'indent' : 'outdent'}`} />
                  <span className="text">Outdent</span>
                </DropDownItem>
                <DropDownItem
                  onClick={() => {
                    activeEditor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)
                  }}
                  className="item"
                >
                  <i className={`icon ${isRTL ? 'outdent' : 'indent'}`} />
                  <span className="text">Indent</span>
                </DropDownItem>
              </DropDown>
              <Divider />
            </>
          )}
        </>
      )}
      {blockType === 'code' ? (
        <DropDown
          disabled={!isEditable}
          buttonClassName="toolbar-item code-language"
          buttonLabel={getLanguageFriendlyName(codeLanguage)}
          buttonAriaLabel="Select language"
        >
          {CODE_LANGUAGE_OPTIONS.map(([value, name]) => {
            return (
              <DropDownItem
                className={`item ${dropDownActiveClass(value === codeLanguage)}`}
                onClick={() => {
                  onCodeLanguageSelect(value)
                }}
                key={value}
              >
                <span className="text">{name}</span>
              </DropDownItem>
            )
          })}
        </DropDown>
      ) : (
        <>
          <button
            disabled={!isEditable}
            onClick={() => {
              activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')
            }}
            className={`toolbar-item spaced ${isBold ? 'active' : ''}`}
            title={isApple ? 'Bold (⌘B)' : 'Bold (Ctrl+B)'}
            type="button"
            aria-label={`Format text as bold. Shortcut: ${isApple ? '⌘B' : 'Ctrl+B'}`}
          >
            <i className="format bold" />
          </button>
          <button
            disabled={!isEditable}
            onClick={() => {
              activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')
            }}
            className={`toolbar-item spaced ${isItalic ? 'active' : ''}`}
            title={isApple ? 'Italic (⌘I)' : 'Italic (Ctrl+I)'}
            type="button"
            aria-label={`Format text as italics. Shortcut: ${isApple ? '⌘I' : 'Ctrl+I'}`}
          >
            <i className="format italic" />
          </button>
          <button
            disabled={!isEditable}
            onClick={() => {
              activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')
            }}
            className={`toolbar-item spaced ${isUnderline ? 'active' : ''}`}
            title={isApple ? 'Underline (⌘U)' : 'Underline (Ctrl+U)'}
            type="button"
            aria-label={`Format text to underlined. Shortcut: ${isApple ? '⌘U' : 'Ctrl+U'}`}
          >
            <i className="format underline" />
          </button>
          {inlineCode && (
            <button
              disabled={!isEditable}
              onClick={() => {
                activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')
              }}
              className={`toolbar-item spaced ${isCode ? 'active' : ''}`}
              title="Inline code"
              type="button"
              aria-label="Format text as inline code"
            >
              <i className="format code" />
            </button>
          )}
          {hasLinkExtension && (
            <button
              key="link"
              type="button"
              disabled={!isEditable}
              onClick={insertLink}
              className={`toolbar-item spaced ${isLink ? 'active' : ''}`}
              aria-label="Insert link"
              title="Insert link"
            >
              <i className="format link" />
            </button>
          )}

          <DropDown
            disabled={!isEditable}
            buttonClassName="toolbar-item spaced"
            buttonLabel=""
            buttonAriaLabel="Formatting options for additional text styles"
            buttonIconClassName="icon dropdown-more"
          >
            <DropDownItem
              onClick={() => {
                activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')
              }}
              className={`item ${dropDownActiveClass(isStrikethrough)}`}
              title="Strikethrough"
              aria-label="Format text with a strikethrough"
            >
              <i className="icon strikethrough" />
              <span className="text">Strikethrough</span>
            </DropDownItem>
            <DropDownItem
              onClick={() => {
                activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'subscript')
              }}
              className={`item ${dropDownActiveClass(isSubscript)}`}
              title="Subscript"
              aria-label="Format text with a subscript"
            >
              <i className="icon subscript" />
              <span className="text">Subscript</span>
            </DropDownItem>
            <DropDownItem
              onClick={() => {
                activeEditor.dispatchCommand(FORMAT_TEXT_COMMAND, 'superscript')
              }}
              className={`item ${dropDownActiveClass(isSuperscript)}`}
              title="Superscript"
              aria-label="Format text with a superscript"
            >
              <i className="icon superscript" />
              <span className="text">Superscript</span>
            </DropDownItem>
            <DropDownItem
              onClick={clearFormatting}
              className="item"
              title="Clear text formatting"
              aria-label="Clear all text formatting"
            >
              <i className="icon clear" />
              <span className="text">Clear Formatting</span>
            </DropDownItem>
          </DropDown>

          {activeEditor === editor && insertMenuItems.length > 0 && (
            <>
              <Divider />
              <DropDown
                disabled={!isEditable}
                buttonClassName="toolbar-item spaced"
                buttonLabel="Insert"
                buttonAriaLabel="Insert specialized editor node"
                buttonIconClassName="icon plus"
              >
                <ToolbarActiveEditorProvider editor={activeEditor}>
                  {insertMenuItems.map((item) => (
                    <Fragment key={item.id}>{item.node}</Fragment>
                  ))}
                </ToolbarActiveEditorProvider>
              </DropDown>
            </>
          )}
        </>
      )}

      <ToolbarActiveEditorProvider editor={activeEditor}>
        {trailingToolbarItems.map((item) => (
          <Fragment key={item.id}>{item.node}</Fragment>
        ))}
      </ToolbarActiveEditorProvider>

      {markdownToggle && canToggleMarkdown && (
        <>
          <Divider />
          <button
            type="button"
            disabled={!isEditable}
            onClick={toggleMarkdown}
            className={`toolbar-item spaced markdown-toggle ${isMarkdown ? 'active' : ''}`}
            title={isMarkdown ? 'Convert from Markdown' : 'Convert to Markdown'}
            aria-label={isMarkdown ? 'Convert from markdown' : 'Convert to markdown'}
            aria-pressed={isMarkdown}
          >
            <span className="markdown-toggle-label">M</span>
          </button>
        </>
      )}
    </div>
  )
}
