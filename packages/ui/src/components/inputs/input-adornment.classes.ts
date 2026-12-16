import { createPartClasses } from '../../core/part-classes.js'
import { inputAdornmentContract } from './input-adornment.contract.js'
import styles from './input-adornment.module.css'

interface InputAdornmentClassOptions {
  /** @default 'start' */
  position?: 'start' | 'end' | undefined
}

const part = createPartClasses(inputAdornmentContract, styles)

/**
 * The class attribute for an InputAdornment, for any framework: the plain
 * `byline-input-adornment*` hooks followed by the generated module classes.
 *
 * Importing this module loads the InputAdornment stylesheet.
 */
export function inputAdornmentClasses({
  position = 'start',
}: InputAdornmentClassOptions = {}): string {
  return part('root', { position })
}
