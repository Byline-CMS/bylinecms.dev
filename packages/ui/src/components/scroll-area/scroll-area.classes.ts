import { createPartClasses } from '../../core/part-classes.js'
import { scrollAreaContract } from './scroll-area.contract.js'
import styles from './scroll-area.module.css'

const part = createPartClasses(scrollAreaContract, styles)

/**
 * The class attribute for each ScrollArea part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the ScrollArea stylesheet.
 */
export const scrollAreaClasses = {
  root: part('root'),
  viewport: part('viewport'),
  scrollbar: part('scrollbar'),
  thumb: part('thumb'),
  corner: part('corner'),
} as const
