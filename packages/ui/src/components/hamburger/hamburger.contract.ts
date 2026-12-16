import type { ComponentContract } from '../@types/contract.js'

export const hamburgerContract = {
  name: 'Hamburger',
  module: 'components/hamburger/hamburger.module.css',
  parts: {
    root: {
      description:
        'The menu button: a native `<button>`. The `open` class turns the bars into a cross.',
      plainClass: 'byline-hamburger',
      moduleClass: 'hamburger',
      modifiers: {
        state: {
          open: 'byline-hamburger-open',
        },
        tone: {
          onDark: 'byline-hamburger-on-dark',
          onLight: 'byline-hamburger-on-light',
        },
      },
    },
    box: {
      description: 'The fixed-size box the bars are drawn in.',
      plainClass: 'byline-hamburger-box',
      moduleClass: 'box',
    },
    inner: {
      description: 'The middle bar. The other two are its pseudo-elements.',
      plainClass: 'byline-hamburger-inner',
      moduleClass: 'inner',
    },
  },
} as const satisfies ComponentContract
