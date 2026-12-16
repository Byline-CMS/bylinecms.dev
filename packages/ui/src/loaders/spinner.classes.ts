import { createPartClasses } from '../core/part-classes.js'
import { loaderSpinnerContract } from './spinner.contract.js'
import styles from './spinner.module.css'

const part = createPartClasses(loaderSpinnerContract, styles)

/**
 * The class attribute for each LoaderSpinner part, for any framework: the plain
 * `byline-*` hook followed by the generated module class.
 *
 * Importing this module loads the LoaderSpinner stylesheet.
 */
export const loaderSpinnerClasses = {
  root: part('root'),
  blade: part('blade'),
  bladeInner: part('bladeInner'),
} as const

interface LoaderSpinnerVariableOptions {
  /** A number is taken as pixels. Left out, the stylesheet's default applies. */
  size?: number | string | undefined
  /** Any CSS colour. Left out, the stylesheet's default applies. */
  color?: string | undefined
}

/**
 * The CSS variables that size and colour the loader, to set as inline style
 * on the root. Empty when neither option is given.
 */
export function loaderSpinnerVariables({
  size,
  color,
}: LoaderSpinnerVariableOptions = {}): Record<string, string> {
  const variables: Record<string, string> = {}
  if (size != null)
    variables['--loader-spinner-size'] = typeof size === 'number' ? `${size}px` : size
  if (color) variables['--loader-spinner-color'] = color
  return variables
}
