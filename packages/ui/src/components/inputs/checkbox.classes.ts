import { createPartClasses } from '../../core/part-classes.js'
import { checkboxContract } from './checkbox.contract.js'
import styles from './checkbox.module.css'
import type { Intent, Size, Variant } from './@types/checkbox-options.js'

interface CheckboxClassOptions {
  /** @default 'outlined' */
  variant?: Variant | undefined
  /** @default 'md' */
  size?: Size | undefined
  /** @default 'primary' */
  intent?: Intent | undefined
}

interface CheckboxComponentClassOptions {
  /** The label comes before the box. @default false */
  reverse?: boolean | undefined
}

const part = createPartClasses(checkboxContract, styles)

/**
 * The class attribute for each Checkbox part, for any framework: the plain
 * `byline-checkbox*` hooks followed by the generated module classes.
 *
 * `errorText` is the Checkbox's own hook for a part that is an ErrorText: use
 * it beside `errorTextClasses()`.
 *
 * Importing this module loads the Checkbox stylesheet.
 */
export const checkboxClasses = {
  container: part('container'),
  component: ({ reverse = false }: CheckboxComponentClassOptions = {}): string =>
    part('component', { layout: reverse && 'reverse' }),
  root: ({
    variant = 'outlined',
    size = 'md',
    intent = 'primary',
  }: CheckboxClassOptions = {}): string => part('root', { variant, size, intent }),
  indicator: part('indicator'),
  icon: part('icon'),
  label: part('label'),
  errorText: part('errorText'),
} as const
