import { createPartClasses } from '../../core/part-classes.js'
import { paginationContract } from './pagination.contract.js'
import styles from './pagination.module.css'
import type { Variant } from './@types/index.js'

interface PaginationClassOptions {
  /** @default 'default' */
  variant?: Variant | undefined
}

interface PaginationButtonClassOptions extends PaginationClassOptions {
  /** The button closes the left end of the joined run. @default false */
  roundedLeft?: boolean | undefined
  /** The button closes the right end of the joined run. @default false */
  roundedRight?: boolean | undefined
}

interface PaginationNumberButtonClassOptions extends PaginationButtonClassOptions {
  /** The button is the current page. @default false */
  active?: boolean | undefined
}

const part = createPartClasses(paginationContract, styles)

const choices = ({
  variant = 'default',
  roundedLeft = false,
  roundedRight = false,
}: PaginationButtonClassOptions) =>
  ({
    variant,
    roundedLeft: roundedLeft && 'rounded-left',
    roundedRight: roundedRight && 'rounded-right',
  }) as const

/**
 * The class attribute for each Pagination part, for any framework: the plain
 * `byline-pagination-*` hooks followed by the generated module classes.
 * The list and every button take the same `variant`.
 *
 * Importing this module loads the Pagination stylesheet.
 */
export const paginationClasses = {
  root: part('root'),
  items: ({ variant = 'default' }: PaginationClassOptions = {}): string =>
    part('items', { variant }),
  numberButton: ({ active = false, ...options }: PaginationNumberButtonClassOptions = {}): string =>
    part('numberButton', { ...choices(options), state: active && 'active' }),
  firstButton: (options: PaginationButtonClassOptions = {}): string =>
    part('firstButton', choices(options)),
  previousButton: (options: PaginationButtonClassOptions = {}): string =>
    part('previousButton', choices(options)),
  nextButton: (options: PaginationButtonClassOptions = {}): string =>
    part('nextButton', choices(options)),
  lastButton: (options: PaginationButtonClassOptions = {}): string =>
    part('lastButton', choices(options)),
  ellipses: part('ellipses'),
  mobileToggle: part('mobileToggle'),
} as const
