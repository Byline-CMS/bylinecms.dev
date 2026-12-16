import { createPartClasses } from '../../core/part-classes.js'
import { toastContract } from './toast.contract.js'
import styles from './toast.module.css'
import type { Position } from './@types/toast.js'

interface ToastViewportClassOptions {
  /** The corner of the screen the toasts stack in. @default 'bottom-right' */
  position?: Position | undefined
}

const part = createPartClasses(toastContract, styles)

/**
 * The class attribute for each Toast part, for any framework: the plain
 * `byline-toast-*` hook followed by the generated module class.
 *
 * Importing this module loads the Toast stylesheet.
 */
export const toastClasses = {
  viewport: ({ position = 'bottom-right' }: ToastViewportClassOptions = {}): string =>
    part('viewport', { position }),
  root: part('root'),
  content: part('content'),
  header: part('header'),
  close: part('close'),
  title: part('title'),
  description: part('description'),
  action: part('action'),
} as const
