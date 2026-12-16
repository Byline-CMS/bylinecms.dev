import { createPartClasses } from '../../core/part-classes.js'
import { hamburgerContract } from './hamburger.contract.js'
import styles from './hamburger.module.css'

interface HamburgerClassOptions {
  /** The menu the button controls is open. @default false */
  open?: boolean | undefined
  /**
   * `onDark` and `onLight` fix the bar colour for the surface behind the
   * button; `auto` follows the theme.
   * @default 'auto'
   */
  colorScheme?: 'auto' | 'onDark' | 'onLight' | undefined
}

const part = createPartClasses(hamburgerContract, styles)

/**
 * The class attribute for each Hamburger part, for any framework: the plain
 * `byline-hamburger*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Hamburger stylesheet.
 */
export const hamburgerClasses = {
  root: ({ open = false, colorScheme = 'auto' }: HamburgerClassOptions = {}): string =>
    part('root', { state: open && 'open', tone: colorScheme !== 'auto' && colorScheme }),
  box: part('box'),
  inner: part('inner'),
} as const
