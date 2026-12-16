import { createPartClasses } from '../../core/part-classes.js'
import { alertContract } from './alert.contract.js'
import styles from './alert.module.css'
import type { Intent } from './@types/alert.js'

interface AlertClassOptions {
  /** @default 'success' */
  intent?: Intent | undefined
  /** The alert is fading out before it is removed. @default false */
  fade?: boolean | undefined
}

const part = createPartClasses(alertContract, styles)

/**
 * The class attribute for each Alert part, for any framework: the plain
 * `byline-alert*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Alert stylesheet.
 */
export const alertClasses = {
  root: ({ intent = 'success', fade = false }: AlertClassOptions = {}): string =>
    part('root', { intent, motion: fade && 'fade' }),
  withTitle: part('withTitle'),
  icon: part('icon'),
  close: part('close'),
  header: part('header'),
  title: part('title'),
  content: part('content'),
} as const
