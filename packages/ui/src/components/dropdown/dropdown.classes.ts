import { createPartClasses } from '../../core/part-classes.js'
import { dropdownContract } from './dropdown.contract.js'
import styles from './dropdown.module.css'

const part = createPartClasses(dropdownContract, styles)

/**
 * The class attribute for each Dropdown part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Dropdown stylesheet.
 */
export const dropdownClasses = {
  trigger: part('trigger'),
  content: part('content'),
  subcontent: part('subcontent'),
  item: part('item'),
  separator: part('separator'),
  group: part('group'),
  label: part('label'),
  subtrigger: part('subtrigger'),
} as const
