import type { ComponentContract } from '../@types/contract.js'

export const scrollToTopContract = {
  name: 'ScrollToTop',
  module: 'components/scroll-to-top/scroll-to-top.module.css',
  parts: {
    root: {
      description:
        'A fixed button that scrolls the page to the top. Hidden until the `shown` class is added, once the page has scrolled.',
      plainClass: 'byline-scroll-to-top',
      moduleClass: 'scroll-to-top',
      modifiers: {
        visibility: {
          'scroll-to-top-shown': 'byline-scroll-to-top-shown',
        },
      },
    },
  },
} as const satisfies ComponentContract
