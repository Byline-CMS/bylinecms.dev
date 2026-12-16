import type { ComponentContract } from '../@types/contract.js'

/** Shared by the list and every button in it. */
const variant = {
  dashboard: 'byline-pagination-dashboard',
  default: 'byline-pagination-default',
  classic: 'byline-pagination-classic',
} as const

/**
 * Shared by every button: which end of a joined run it closes. Two options,
 * because a button that is alone in its run closes both ends.
 */
const roundedLeft = { 'rounded-left': 'byline-pagination-rounded-left' } as const
const roundedRight = { 'rounded-right': 'byline-pagination-rounded-right' } as const

export const paginationContract = {
  name: 'Pagination',
  module: 'components/pager/pagination.module.css',
  parts: {
    root: {
      description: 'The `<nav>` around the list.',
      plainClass: 'byline-pagination-root',
      moduleClass: 'pagination-root',
    },
    items: {
      description: 'The list of buttons: a `<ul>`. Its variant class is repeated on every button.',
      plainClass: 'byline-pagination-items',
      moduleClass: 'pagination-items',
      modifiers: { variant },
    },
    numberButton: {
      description: 'A page number. `active` marks the current page.',
      plainClass: 'byline-pagination-number-button',
      moduleClass: 'number-button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: {
        variant,
        roundedLeft,
        roundedRight,
        state: {
          active: 'byline-pagination-active',
        },
      },
    },
    firstButton: {
      description: 'Goes to the first page.',
      plainClass: 'byline-pagination-first-button',
      moduleClass: 'first-button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: { variant, roundedLeft, roundedRight },
    },
    previousButton: {
      description: 'Goes to the previous page.',
      plainClass: 'byline-pagination-previous-button',
      moduleClass: 'previous-button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: { variant, roundedLeft, roundedRight },
    },
    nextButton: {
      description: 'Goes to the next page.',
      plainClass: 'byline-pagination-next-button',
      moduleClass: 'next-button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: { variant, roundedLeft, roundedRight },
    },
    lastButton: {
      description: 'Goes to the last page.',
      plainClass: 'byline-pagination-last-button',
      moduleClass: 'last-button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: { variant, roundedLeft, roundedRight },
    },
    ellipses: {
      description: 'The gap marker between runs of page numbers.',
      plainClass: 'byline-pagination-ellipses',
      moduleClass: 'ellipses',
    },
    mobileToggle: {
      description:
        'The list item around a first, previous, next or last button. Hidden on narrow screens.',
      plainClass: 'byline-pagination-mobile-toggle',
      moduleClass: 'mobile-toggle',
    },
  },
} as const satisfies ComponentContract
