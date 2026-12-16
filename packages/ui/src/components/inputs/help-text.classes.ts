import { createPartClasses } from '../../core/part-classes.js'
import { helpTextContract } from './help-text.contract.js'
import styles from './help-text.module.css'
import type { Size } from './@types/input-options.js'

interface HelpTextClassOptions {
  /** Left out, the text takes the default size. */
  size?: Size | undefined
}

const part = createPartClasses(helpTextContract, styles)

/**
 * The class attribute for HelpText, for any framework: the plain
 * `byline-help-text*` hooks followed by the generated module classes.
 *
 * Importing this module loads the HelpText stylesheet.
 */
export function helpTextClasses({ size }: HelpTextClassOptions = {}): string {
  return part('root', { size })
}
