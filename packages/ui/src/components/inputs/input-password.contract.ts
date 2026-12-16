import type { ComponentContract } from '../@types/contract.js'

export const inputPasswordContract = {
  name: 'InputPassword',
  module: 'components/inputs/input-password.module.css',
  parts: {
    toggle: {
      description:
        'The button that shows or hides the password, placed as the end adornment of the Input.',
      plainClass: 'byline-input-password-toggle',
      moduleClass: 'toggle',
    },
  },
} as const satisfies ComponentContract
