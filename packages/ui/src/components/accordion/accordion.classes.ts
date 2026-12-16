import { createPartClasses } from '../../core/part-classes.js'
import { accordionContract } from './accordion.contract.js'
import styles from './accordion.module.css'

const part = createPartClasses(accordionContract, styles)

/**
 * The class attribute for each Accordion part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Accordion stylesheet.
 */
export const accordionClasses = {
  root: part('root'),
  item: part('item'),
  header: part('header'),
  trigger: part('trigger'),
  content: part('content'),
} as const
