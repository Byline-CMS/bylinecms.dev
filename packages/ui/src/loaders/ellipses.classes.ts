import { createPartClasses } from '../core/part-classes.js'
import { loaderEllipsisContract } from './ellipses.contract.js'
import styles from './ellipses.module.css'

const part = createPartClasses(loaderEllipsisContract, styles)

/**
 * The class attribute for each LoaderEllipsis part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the LoaderEllipsis stylesheet.
 */
export const loaderEllipsisClasses = {
  root: part('root'),
  dot: part('dot'),
} as const

interface LoaderEllipsisVariableOptions {
  /** A number is taken as pixels. Left out, the stylesheet's default applies. */
  size?: number | string | undefined
  /** Any CSS colour. Left out, the stylesheet's default applies. */
  color?: string | undefined
}

/**
 * The CSS variables that size and colour the loader, to set as inline style
 * on the root. Empty when neither option is given.
 */
export function loaderEllipsisVariables({
  size,
  color,
}: LoaderEllipsisVariableOptions = {}): Record<string, string> {
  const variables: Record<string, string> = {}
  if (size != null)
    variables['--loader-ellipsis-size'] = typeof size === 'number' ? `${size}px` : size
  if (color) variables['--loader-ellipsis-color'] = color
  return variables
}
