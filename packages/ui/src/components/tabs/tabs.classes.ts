import { createPartClasses } from '../../core/part-classes.js'
import { tabsContract } from './tabs.contract.js'
import styles from './tabs.module.css'

const part = createPartClasses(tabsContract, styles)

/**
 * The class attribute for each Tabs part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the Tabs stylesheet.
 */
export const tabsClasses = {
  root: part('root'),
  list: part('list'),
  trigger: part('trigger'),
  content: part('content'),
} as const
