import { createPartClasses } from '../../core/part-classes.js'
import { autocompleteContract } from './autocomplete.contract.js'
import styles from './autocomplete.module.css'
import type { Intent, Size, Variant } from './@types/autocomplete.js'

interface AutocompleteInputClassOptions {
  /** @default 'outlined' */
  variant?: Variant | undefined
  /** @default 'md' */
  size?: Size | undefined
  /** @default 'primary' */
  intent?: Intent | undefined
  /** The field has a validation error. @default false */
  error?: boolean | undefined
}

interface AutocompletePopupClassOptions {
  /** The size given to the input. Left out, the popup takes the default size. */
  size?: Size | undefined
}

const part = createPartClasses(autocompleteContract, styles)

/**
 * The class attribute for each Autocomplete part, for any framework: the plain
 * `byline-autocomplete-*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Autocomplete stylesheet.
 */
export const autocompleteClasses = {
  wrapper: part('wrapper'),
  input: ({
    variant = 'outlined',
    size = 'md',
    intent = 'primary',
    error = false,
  }: AutocompleteInputClassOptions = {}): string =>
    part('input', { variant, size, intent, state: error && 'error' }),
  positioner: part('positioner'),
  popup: ({ size }: AutocompletePopupClassOptions = {}): string =>
    part('popup', { popupSize: size != null ? `popup-${size}` : undefined }),
  list: part('list'),
  item: part('item'),
  groupLabel: part('groupLabel'),
  separator: part('separator'),
  empty: part('empty'),
} as const
