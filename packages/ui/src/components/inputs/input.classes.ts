import { createPartClasses } from '../../core/part-classes.js'
import { inputContract } from './input.contract.js'
import styles from './input.module.css'
import type { Intent, Size, Variant } from './@types/input-options.js'

interface InputClassOptions {
  /** @default 'outlined' */
  variant?: Variant | undefined
  /** @default 'md' */
  size?: Size | undefined
  /** @default 'primary' */
  intent?: Intent | undefined
  /** The field has a validation error. @default false */
  error?: boolean | undefined
  /** An adornment sits at the start of the field, so the text is inset. @default false */
  startAdornment?: boolean | undefined
  /** An adornment sits at the end of the field, so the text is inset. @default false */
  endAdornment?: boolean | undefined
}

interface InputAdornmentSlotClassOptions {
  /** The variant of the input the adornment sits in. @default 'outlined' */
  variant?: Variant | undefined
}

const part = createPartClasses(inputContract, styles)

/**
 * The class attribute for each Input part, for any framework: the plain
 * `byline-input*` hooks followed by the generated module classes.
 *
 * `label` and `helpText` are the Input's own hooks for parts that are a Label
 * and a HelpText: use them beside `labelClasses.root({ size })` and
 * `helpTextClasses()`.
 *
 * Importing this module loads the Input stylesheet.
 */
export const inputClasses = {
  wrapper: part('wrapper'),
  container: part('container'),
  root: ({
    variant = 'outlined',
    size = 'md',
    intent = 'primary',
    error = false,
    startAdornment = false,
    endAdornment = false,
  }: InputClassOptions = {}): string =>
    part('root', {
      variant,
      size,
      intent,
      startAdornmentPadding: startAdornment && 'start-adornment-padding',
      endAdornmentPadding: endAdornment && 'end-adornment-padding',
      state: error && 'error',
    }),
  label: part('label'),
  helpText: part('helpText'),
  startAdornment: ({ variant = 'outlined' }: InputAdornmentSlotClassOptions = {}): string =>
    part('startAdornment', { variant }),
  endAdornment: ({ variant = 'outlined' }: InputAdornmentSlotClassOptions = {}): string =>
    part('endAdornment', { variant }),
} as const
