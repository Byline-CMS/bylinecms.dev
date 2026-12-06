import type { RichTextSelectionMemory } from '@byline/admin/react'
import type { EditorConfig as LexicalEditorConfig, SerializedEditorState } from 'lexical'

import type { EditorConfig, EditorSettings } from './field/config/types'

export interface LexicalEditorProps {
  settings?: (config: EditorSettings) => EditorSettings
  lexical?: LexicalEditorConfig
}

export type EditorFieldProps = {
  name: string
  id: string
  /**
   * Accepts a plain string (EditorComponent wraps it in a Label with htmlFor/required)
   * or a pre-composed ReactNode for callers that need to inject extra elements (e.g. a
   * locale badge). When a ReactNode is passed, the caller is responsible for setting
   * htmlFor and required on any Label it renders.
   */
  label?: React.ReactNode
  description?: string
  required?: boolean
  readonly?: boolean
  placeholder?: string
  className?: string
  minHeight?: number | string
  maxHeight?: number | string
  editorConfig: EditorConfig
  defaultValue?: SerializedEditorState
  value?: SerializedEditorState
  // NOTE: Temporary feature props via React nodes.
  // These must be replaced with serializable config options that map to
  // import maps for feature components and plugins in the future.
  featureBeforeEditor?: React.ReactNode[]
  featureAfterEditor?: React.ReactNode[]
  featureChildren?: React.ReactNode[]
  onChange?: (value: SerializedEditorState) => void
  validate?: (
    value: SerializedEditorState | undefined,
    options: { required?: boolean }
  ) => string | boolean | Promise<string | boolean>
  onError?: (error: Error) => void
  lexicalEditorProps?: LexicalEditorProps
  /**
   * The field's selection memory (`useRichTextSelectionMemory`). When given,
   * the root editor records its selection and puts it back after a save.
   */
  selectionMemory?: RichTextSelectionMemory
  /**
   * Filled in by the editor once mounted, for the form to call: `flush` emits
   * a change the editor is still deferring, and `writable` reports whether an
   * external write is safe now. See `RichTextFieldControl`.
   */
  fieldControl?: { current: RichTextFieldControl }
}

/** What a mounted rich-text editor offers the form beyond its value. */
export interface RichTextFieldControl {
  flush?: () => void | Promise<void>
  writable?: () => { ok: true } | { ok: false; reason: string }
  /**
   * Set by the field's owner. The editor calls it when it defers a change and
   * keeps the returned check. If the editor unmounts with that change still
   * deferred, the check says whether the field's address still names the same
   * field: the change is kept when the field merely left the screen (a tab
   * switch) and dropped when its item was removed or moved. Absent means the
   * change is kept.
   */
  captureTarget?: () => () => boolean
}

/** Reason code reported while the editor shows its Markdown source view. */
export const MARKDOWN_SOURCE_VIEW_REASON = 'markdown-source-view'
