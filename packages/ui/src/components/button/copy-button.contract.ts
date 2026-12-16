import type { ComponentContract } from '../@types/contract.js'

export const copyButtonContract = {
  name: 'CopyButton',
  module: 'components/button/copy-button.module.css',
  parts: {
    container: {
      description:
        'An inline-block wrapper around the button. The button itself is the tooltip trigger and the element the tooltip is positioned against.',
      plainClass: 'byline-copy-button-container',
      moduleClass: 'copy-button-container',
    },
    root: {
      description:
        'The button that copies. A Button: it carries the Button classes and this one. The size class sets its dimensions.',
      plainClass: 'byline-copy-button',
      moduleClass: 'copy-button',
      modifiers: {
        size: {
          xs: 'byline-copy-button-xs',
          sm: 'byline-copy-button-sm',
          md: 'byline-copy-button-md',
          lg: 'byline-copy-button-lg',
          xl: 'byline-copy-button-xl',
        },
      },
    },
  },
} as const satisfies ComponentContract
