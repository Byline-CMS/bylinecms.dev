import type { ComponentContract } from '../@types/contract.js'

export const errorTextContract = {
  name: 'ErrorText',
  module: 'components/inputs/error-text.module.css',
  parts: {
    root: {
      description: 'A validation message under a field, in the danger colour. A `<p>`.',
      plainClass: 'byline-error-text',
      moduleClass: 'text',
      modifiers: {
        size: {
          sm: 'byline-error-text-sm',
          md: 'byline-error-text-md',
          lg: 'byline-error-text-lg',
        },
      },
    },
  },
} as const satisfies ComponentContract
