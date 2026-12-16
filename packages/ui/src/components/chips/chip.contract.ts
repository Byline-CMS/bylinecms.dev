import type { ComponentContract } from '../@types/contract.js'

export const chipContract = {
  name: 'Chip',
  module: 'components/chips/chip.module.css',
  parts: {
    root: {
      description:
        'The chip itself: a `<button>`, or another element given the button role. The variant class sets its form, and a selected chip is the filled one.',
      plainClass: 'byline-chip',
      moduleClass: 'chip',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: {
        size: {
          xs: 'byline-chip-xs',
          sm: 'byline-chip-sm',
          md: 'byline-chip-md',
          lg: 'byline-chip-lg',
          xl: 'byline-chip-xl',
        },
        variant: {
          filled: 'byline-chip-filled',
          'filled-weak': 'byline-chip-filled-weak',
          outlined: 'byline-chip-outlined',
          text: 'byline-chip-text',
        },
        intent: {
          primary: 'byline-chip-primary',
          secondary: 'byline-chip-secondary',
          noeffect: 'byline-chip-noeffect',
          success: 'byline-chip-success',
          info: 'byline-chip-info',
          warning: 'byline-chip-warning',
          danger: 'byline-chip-danger',
        },
      },
    },
    label: {
      description: 'The text of the chip.',
      plainClass: 'byline-chip-label',
      moduleClass: 'label',
    },
    icon: {
      description: 'An icon inside the chip: the check of a selected chip, or the close icon.',
      plainClass: 'byline-chip-icon',
      moduleClass: 'icon',
    },
    iconWrapper: {
      description: 'Holds a leading or trailing icon.',
      plainClass: 'byline-chip-icon-wrapper',
      moduleClass: 'iconWrapper',
    },
    closeIcon: {
      description: 'The icon of the remove button on a removable chip. Used with the `icon` class.',
      plainClass: 'byline-chip-close-icon',
      moduleClass: 'close-icon',
    },
  },
} as const satisfies ComponentContract
