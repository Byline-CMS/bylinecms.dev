import { createPartClasses } from '../../core/part-classes.js'
import { timelineContract } from './timeline.contract.js'
import styles from './timeline.module.css'

const part = createPartClasses(timelineContract, styles)

/**
 * The class attribute for each Timeline part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Timeline stylesheet.
 */
export const timelineClasses = {
  wrapper: part('wrapper'),
  root: part('root'),
  item: part('item'),
  icon: part('icon'),
  heading: part('heading'),
  date: part('date'),
  content: part('content'),
} as const
