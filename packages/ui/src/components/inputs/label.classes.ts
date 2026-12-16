import { createPartClasses } from '../../core/part-classes.js'
import { labelContract } from './label.contract.js'
import styles from './label.module.css'
import type { Size } from './@types/input-options.js'

interface LabelClassOptions {
  /**
   * The size of the field the label belongs to. Left out, the label inherits
   * its font size.
   */
  size?: Size | undefined
}

const part = createPartClasses(labelContract, styles)

/**
 * The class attribute for each Label part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Label stylesheet.
 */
export const labelClasses = {
  root: ({ size }: LabelClassOptions = {}): string => part('root', { size }),
  required: part('required'),
} as const
