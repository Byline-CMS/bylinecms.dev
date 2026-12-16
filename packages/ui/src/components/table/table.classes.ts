import { createPartClasses } from '../../core/part-classes.js'
import { tableContract } from './table.contract.js'
import styles from './table.module.css'

const part = createPartClasses(tableContract, styles)

/**
 * The class attribute for each Table part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Table stylesheet.
 */
export const tableClasses = {
  container: part('container'),
  scroller: part('scroller'),
  root: part('root'),
  body: part('body'),
  header: part('header'),
  row: part('row'),
  headingCell: part('headingCell'),
  cell: part('cell'),
  footer: part('footer'),
} as const
