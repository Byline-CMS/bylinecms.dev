import { createPartClasses } from '../../core/part-classes.js'
import { errorTextContract } from './error-text.contract.js'
import styles from './error-text.module.css'
import type { Size } from './@types/input-options.js'

interface ErrorTextClassOptions {
  /** Left out, the text takes the default size. */
  size?: Size | undefined
}

const part = createPartClasses(errorTextContract, styles)

/**
 * The class attribute for ErrorText, for any framework: the plain
 * `byline-error-text*` hooks followed by the generated module classes.
 *
 * Importing this module loads the ErrorText stylesheet.
 */
export function errorTextClasses({ size }: ErrorTextClassOptions = {}): string {
  return part('root', { size })
}
