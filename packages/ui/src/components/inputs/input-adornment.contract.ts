import type { ComponentContract } from '../@types/contract.js'

export const inputAdornmentContract = {
  name: 'InputAdornment',
  module: 'components/inputs/input-adornment.module.css',
  parts: {
    root: {
      description: 'An icon or a control placed inside an Input, at its start or its end.',
      plainClass: 'byline-input-adornment',
      moduleClass: 'adornment',
      modifiers: {
        position: {
          start: 'byline-input-adornment-start',
          end: 'byline-input-adornment-end',
        },
      },
    },
  },
} as const satisfies ComponentContract
