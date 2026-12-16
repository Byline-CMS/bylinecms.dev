import { createPartClasses } from '../../core/part-classes.js'
import { copyButtonContract } from './copy-button.contract.js'
import styles from './copy-button.module.css'
import type { Size } from './@types/button.js'

interface CopyButtonClassOptions {
  /** @default 'sm' */
  size?: Size | undefined
}

const part = createPartClasses(copyButtonContract, styles)

/**
 * The class attribute for each CopyButton part, for any framework. The root
 * is a Button: these classes go beside `buttonClasses`.
 *
 * Importing this module loads the CopyButton stylesheet.
 */
export const copyButtonClasses = {
  container: part('container'),
  root: ({ size = 'sm' }: CopyButtonClassOptions = {}): string => part('root', { size }),
} as const
