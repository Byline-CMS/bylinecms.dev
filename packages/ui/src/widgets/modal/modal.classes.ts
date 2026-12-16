import { createPartClasses } from '../../core/part-classes.js'
import { modalContract } from './modal.contract.js'
import styles from './modal.module.css'

const part = createPartClasses(modalContract, styles)

/**
 * The class attribute for each Modal part, for any framework: the plain
 * `byline-modal-*` hook followed by the generated module class.
 *
 * Importing this module loads the Modal stylesheet.
 */
export const modalClasses = {
  backdrop: part('backdrop'),
  wrapper: part('wrapper'),
  container: part('container'),
  header: part('header'),
  content: part('content'),
  actions: part('actions'),
} as const
