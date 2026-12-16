import { createPartClasses } from '../../core/part-classes.js'
import { inputContract } from './input.contract.js'
import inputStyles from './input.module.css'
import { textAreaContract } from './text-area.contract.js'
import styles from './text-area.module.css'
import type { Intent, Variant } from './@types/input-options.js'

interface TextAreaClassOptions {
  /** @default 'outlined' */
  variant?: Variant | undefined
  /** @default 'primary' */
  intent?: Intent | undefined
  /** The field has a validation error. @default false */
  error?: boolean | undefined
}

const input = createPartClasses(inputContract, inputStyles)
const textArea = createPartClasses(textAreaContract, styles)

/**
 * The class attribute for a `<textarea>`, for any framework. A text area is an
 * Input with a few adjustments, so this is the Input's classes for the same
 * variant and intent followed by the text area's own. The fill, border and
 * intent colours come from the Input classes.
 *
 * Importing this module loads the Input and TextArea stylesheets.
 */
export function textAreaClasses({
  variant = 'outlined',
  intent = 'primary',
  error = false,
}: TextAreaClassOptions = {}): string {
  return [
    input('root', { variant, intent, state: error && 'error' }),
    textArea('root', { variant }),
  ].join(' ')
}
