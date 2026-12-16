import { createPartClasses } from '../core/part-classes.js'
import { loaderRingContract } from './ring.contract.js'
import styles from './ring.module.css'

const part = createPartClasses(loaderRingContract, styles)

/**
 * The class attribute for each LoaderRing part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the LoaderRing stylesheet.
 */
export const loaderRingClasses = {
  root: part('root'),
  arc: part('arc'),
} as const

interface LoaderRingVariableOptions {
  /** A number is taken as pixels. Left out, the stylesheet's default applies. */
  size?: number | string | undefined
  /** Any CSS colour. Left out, the stylesheet's default applies. */
  color?: string | undefined
}

/**
 * The CSS variables that size and colour the loader, to set as inline style
 * on the root. Empty when neither option is given.
 */
export function loaderRingVariables({
  size,
  color,
}: LoaderRingVariableOptions = {}): Record<string, string> {
  const variables: Record<string, string> = {}
  if (size != null) variables['--loader-ring-size'] = typeof size === 'number' ? `${size}px` : size
  if (color) variables['--loader-ring-color'] = color
  return variables
}
