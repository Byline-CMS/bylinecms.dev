import type { ComponentContract } from '../@types/contract.js'

export const buttonContract = {
  name: 'Button',
  module: 'components/button/button.module.css',
  parts: {
    root: {
      description:
        'The button itself: a native `<button>`, or an `<a>` styled as one. Disabled state is the native `disabled` attribute.',
      plainClass: 'byline-button',
      moduleClass: 'button',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: {
        intent: {
          primary: 'byline-button-primary',
          secondary: 'byline-button-secondary',
          noeffect: 'byline-button-noeffect',
          success: 'byline-button-success',
          info: 'byline-button-info',
          warning: 'byline-button-warning',
          danger: 'byline-button-danger',
        },
        variant: {
          filled: 'byline-button-filled',
          'filled-weak': 'byline-button-filled-weak',
          outlined: 'byline-button-outlined',
          gradient: 'byline-button-gradient',
          text: 'byline-button-text',
        },
        size: {
          xs: 'byline-button-xs',
          sm: 'byline-button-sm',
          md: 'byline-button-md',
          lg: 'byline-button-lg',
          xl: 'byline-button-xl',
        },
        shape: {
          square: 'byline-button-square',
          round: 'byline-button-round',
        },
        fullWidth: {
          fullWidth: 'byline-button-full-width',
        },
      },
    },
  },
} as const satisfies ComponentContract
