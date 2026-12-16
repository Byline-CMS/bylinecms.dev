import { createPartClasses } from '../../core/part-classes.js'
import { tooltipContract } from './tooltip.contract.js'
import styles from './tooltip.module.css'

const part = createPartClasses(tooltipContract, styles)

/**
 * The class attribute for each Tooltip part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Tooltip stylesheet.
 */
export const tooltipClasses = {
  root: part('root'),
  arrow: part('arrow'),
  arrowFill: part('arrowFill'),
  arrowOuterStroke: part('arrowOuterStroke'),
  arrowInnerStroke: part('arrowInnerStroke'),
} as const
