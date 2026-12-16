import { createPartClasses } from '../../core/part-classes.js'
import { containerContract } from './container.contract.js'
import styles from './container.module.css'

const part = createPartClasses(containerContract, styles)

/**
 * The class attribute for each Container part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Container stylesheet.
 */
export const containerClasses = {
  root: part('root'),
} as const
