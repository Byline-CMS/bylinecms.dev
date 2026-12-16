import type { ComponentContract } from '../@types/contract.js'

/** Shared by the input and its adornments. */
const variant = {
  outlined: 'byline-input-outlined',
  underlined: 'byline-input-underlined',
  filled: 'byline-input-filled',
} as const

export const inputContract = {
  name: 'Input',
  module: 'components/inputs/input.module.css',
  parts: {
    wrapper: {
      description: 'Wraps the label, the field and the help or error text.',
      plainClass: 'byline-input-wrapper',
      moduleClass: 'input-wrapper',
    },
    container: {
      description: 'Holds the field and its adornments, and positions the adornments over it.',
      plainClass: 'byline-input-container',
      moduleClass: 'input-container',
    },
    root: {
      description:
        'The field: a native `<input>`. Variant, size, intent and error are classes; the adornment classes inset the text.',
      plainClass: 'byline-input',
      themingVariables: ['--input-variant-underlined'],
      moduleClass: 'input',
      // Disabled is the native attribute or, on an element that has none, `data-disabled`.
      states: ['data-disabled'],
      modifiers: {
        size: {
          sm: 'byline-input-sm',
          md: 'byline-input-md',
          lg: 'byline-input-lg',
        },
        variant,
        state: {
          error: 'byline-input-error',
        },
        intent: {
          primary: 'byline-input-primary',
          secondary: 'byline-input-secondary',
          noeffect: 'byline-input-noeffect',
          success: 'byline-input-success',
          info: 'byline-input-info',
          warning: 'byline-input-warning',
          danger: 'byline-input-danger',
        },
        // Two options, because an input can have an adornment at each end.
        startAdornmentPadding: {
          'start-adornment-padding': 'byline-input-start-adornment-padding',
        },
        endAdornmentPadding: {
          'end-adornment-padding': 'byline-input-end-adornment-padding',
        },
      },
    },
    label: {
      description:
        'The field label. A Label with one more hook: it carries the Label classes and this one, `byline-label byline-input-label`. The Label classes set its size.',
      composes: [{ component: 'Label', part: 'root' }],
      plainClass: 'byline-input-label',
      themingVariables: ['--label-color'],
      moduleClass: 'label',
    },
    helpText: {
      description:
        'The hint under the field. A HelpText with one more hook: it carries the HelpText classes and this one, `byline-help-text byline-input-help-text`. The HelpText classes set its size.',
      composes: [{ component: 'HelpText', part: 'root' }],
      plainClass: 'byline-input-help-text',
      themingVariables: ['--help-text-color'],
      moduleClass: 'help-text',
    },
    startAdornment: {
      description:
        'The slot for an adornment at the start of the field. Its variant class matches the field.',
      plainClass: 'byline-input-start-adornment',
      moduleClass: 'start-adornment',
      modifiers: { variant },
      themingVariables: ['--input-variant-underlined'],
    },
    endAdornment: {
      description:
        'The slot for an adornment at the end of the field. Its variant class matches the field.',
      plainClass: 'byline-input-end-adornment',
      moduleClass: 'end-adornment',
      modifiers: { variant },
      themingVariables: ['--input-variant-underlined'],
    },
  },
} as const satisfies ComponentContract
