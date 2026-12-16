import type { ComponentContract } from '../@types/contract.js'

export const helpTextContract = {
  name: 'HelpText',
  module: 'components/inputs/help-text.module.css',
  parts: {
    root: {
      description: 'A hint under a field, in the muted colour. A `<p>`.',
      plainClass: 'byline-help-text',
      themingVariables: ['--help-text-color'],
      moduleClass: 'text',
      modifiers: {
        size: {
          sm: 'byline-help-text-sm',
          md: 'byline-help-text-md',
          lg: 'byline-help-text-lg',
        },
      },
    },
  },
} as const satisfies ComponentContract
