import type { ComponentContract } from '../@types/contract.js'

export const autocompleteContract = {
  name: 'Autocomplete',
  module: 'components/inputs/autocomplete.module.css',
  parts: {
    wrapper: {
      description: 'Wraps the label, the input and the help or error text.',
      plainClass: 'byline-autocomplete-wrapper',
      moduleClass: 'autocomplete-wrapper',
    },
    input: {
      description:
        'The text field. Base UI `Autocomplete.Input`. Variant, size, intent and error are classes, as on Input.',
      plainClass: 'byline-autocomplete-input',
      themingVariables: ['--input-variant-underlined'],
      moduleClass: 'input',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: {
        size: {
          sm: 'byline-autocomplete-input-sm',
          md: 'byline-autocomplete-input-md',
          lg: 'byline-autocomplete-input-lg',
        },
        variant: {
          outlined: 'byline-autocomplete-input-outlined',
          underlined: 'byline-autocomplete-input-underlined',
          filled: 'byline-autocomplete-input-filled',
        },
        state: {
          error: 'byline-autocomplete-input-error',
        },
        intent: {
          primary: 'byline-autocomplete-input-primary',
          secondary: 'byline-autocomplete-input-secondary',
          noeffect: 'byline-autocomplete-input-noeffect',
          success: 'byline-autocomplete-input-success',
          info: 'byline-autocomplete-input-info',
          warning: 'byline-autocomplete-input-warning',
          danger: 'byline-autocomplete-input-danger',
        },
      },
    },
    positioner: {
      description: 'Places the popup against the input. Base UI `Autocomplete.Positioner`.',
      plainClass: 'byline-autocomplete-positioner',
      moduleClass: 'positioner',
    },
    popup: {
      description:
        'The surface that lists the suggestions. Base UI `Autocomplete.Popup`. Its size class follows the input.',
      plainClass: 'byline-autocomplete-popup',
      moduleClass: 'popup',
      modifiers: {
        popupSize: {
          'popup-sm': 'byline-autocomplete-popup-sm',
          'popup-md': 'byline-autocomplete-popup-md',
          'popup-lg': 'byline-autocomplete-popup-lg',
        },
      },
      suppliedVariables: ['--anchor-width', '--available-height', '--available-width'],
    },
    list: {
      description: 'The list of suggestions. Base UI `Autocomplete.List`.',
      plainClass: 'byline-autocomplete-list',
      moduleClass: 'list',
      states: ['data-empty'],
      suppliedVariables: ['--available-height'],
    },
    item: {
      description:
        'One suggestion. Base UI `Autocomplete.Item`. Highlighted while it has `data-highlighted`.',
      plainClass: 'byline-autocomplete-item',
      moduleClass: 'autocomplete-item',
      states: ['data-disabled', 'data-highlighted'],
    },
    groupLabel: {
      description: 'The heading of a group of suggestions. Base UI `Autocomplete.GroupLabel`.',
      plainClass: 'byline-autocomplete-group-label',
      moduleClass: 'group-label',
    },
    separator: {
      description: 'A line between groups. Base UI `Autocomplete.Separator`.',
      plainClass: 'byline-autocomplete-separator',
      moduleClass: 'separator',
    },
    empty: {
      description: 'The message shown when nothing matches. Base UI `Autocomplete.Empty`.',
      plainClass: 'byline-autocomplete-empty',
      moduleClass: 'empty',
    },
  },
} as const satisfies ComponentContract
