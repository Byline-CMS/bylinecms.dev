import { createPartClasses } from '../../core/part-classes.js'
import { buttonGroupContract } from './button-group.contract.js'
import styles from './button-group.module.css'

const part = createPartClasses(buttonGroupContract, styles)

/**
 * The class attribute for each ButtonGroup part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the ButtonGroup stylesheet.
 */
export const buttonGroupClasses = {
  root: part('root'),
} as const
