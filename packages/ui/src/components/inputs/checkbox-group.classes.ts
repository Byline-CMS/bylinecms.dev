import { createPartClasses } from '../../core/part-classes.js'
import { checkboxGroupContract } from './checkbox-group.contract.js'
import styles from './checkbox-group.module.css'

const part = createPartClasses(checkboxGroupContract, styles)

/**
 * The class attribute for each CheckboxGroup part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the CheckboxGroup stylesheet.
 */
export const checkboxGroupClasses = {
  root: part('root'),
} as const
