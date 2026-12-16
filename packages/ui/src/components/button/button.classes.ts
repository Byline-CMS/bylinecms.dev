import { createPartClasses } from '../../core/part-classes.js'
import { buttonContract } from './button.contract.js'
import styles from './button.module.css'
import type { Intent, Size, Variant } from './@types/button.js'

export { styles as buttonStyles }

interface ButtonClassOptions {
  /** @default 'filled' */
  variant?: Variant
  /** @default 'md' */
  size?: Size
  /** @default 'primary' */
  intent?: Intent
  /** @default false */
  fullWidth?: boolean
  /** Equal width and height, for a button that holds only an icon. */
  shape?: 'square' | 'round'
}

const part = createPartClasses(buttonContract, styles)

/**
 * The class attribute for a Button, for any framework: the plain
 * `byline-button*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Button stylesheet.
 */
export function buttonClasses({
  variant = 'filled',
  size = 'md',
  intent = 'primary',
  fullWidth = false,
  shape,
}: ButtonClassOptions = {}): string {
  return part('root', { intent, variant, size, fullWidth: fullWidth && 'fullWidth', shape })
}
