import { createPartClasses } from '../../core/part-classes.js'
import { chipContract } from './chip.contract.js'
import styles from './chip.module.css'
import type { ChipIntent, ChipSize } from './@types/chip.js'

interface ChipClassOptions {
  /** @default 'primary' */
  intent?: ChipIntent | undefined
  /** @default 'md' */
  size?: ChipSize | undefined
  /**
   * A selected chip is filled; any other chip is outlined. This is how the
   * Chip component chooses its form: its own `variant` prop is behavioural
   * (assist, selectable, removable) and does not choose a class.
   * @default false
   */
  selected?: boolean | undefined
  /**
   * The presentational form, for an adapter that chooses it directly. Given,
   * it takes precedence over `selected`.
   */
  variant?: 'filled' | 'filled-weak' | 'outlined' | 'text' | undefined
}

const part = createPartClasses(chipContract, styles)

/**
 * The class attribute for each Chip part, for any framework: the plain
 * `byline-chip*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Chip stylesheet.
 */
export const chipClasses = {
  root: ({
    intent = 'primary',
    size = 'md',
    selected = false,
    variant = selected ? 'filled' : 'outlined',
  }: ChipClassOptions = {}): string => part('root', { variant, intent, size }),
  label: part('label'),
  icon: part('icon'),
  iconWrapper: part('iconWrapper'),
  closeIcon: part('closeIcon'),
} as const
