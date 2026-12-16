import type { ComponentContract } from '../@types/contract.js'

export const checkboxContract = {
  name: 'Checkbox',
  module: 'components/inputs/checkbox.module.css',
  parts: {
    container: {
      description: 'Wraps the checkbox row and the help or error text under it.',
      plainClass: 'byline-checkbox-container',
      moduleClass: 'container',
    },
    component: {
      description: 'The row: the box and its label. `reverse` puts the label first.',
      plainClass: 'byline-checkbox-component',
      moduleClass: 'component',
      modifiers: {
        layout: {
          reverse: 'byline-checkbox-reverse',
        },
      },
    },
    root: {
      description:
        'The box. Base UI `Checkbox.Root`, rendered as a button; in hand-written markup, a `<label>` for a hidden native input. Checked, unchecked and disabled are data attributes.',
      plainClass: 'byline-checkbox',
      moduleClass: 'checkbox',
      modifiers: {
        size: {
          sm: 'byline-checkbox-sm',
          md: 'byline-checkbox-md',
          lg: 'byline-checkbox-lg',
        },
        variant: {
          outlined: 'byline-checkbox-outlined',
          filled: 'byline-checkbox-filled',
        },
        intent: {
          primary: 'byline-checkbox-primary',
          secondary: 'byline-checkbox-secondary',
          noeffect: 'byline-checkbox-noeffect',
          success: 'byline-checkbox-success',
          info: 'byline-checkbox-info',
          warning: 'byline-checkbox-warning',
          danger: 'byline-checkbox-danger',
        },
      },
      states: ['data-checked', 'data-indeterminate', 'data-disabled'],
    },
    indicator: {
      description:
        'Holds the check mark and shows it while checked. Base UI `Checkbox.Indicator`. While it has `data-indeterminate` it shows a dash instead, drawn by the stylesheet, so it must stay mounted in that state.',
      plainClass: 'byline-checkbox-indicator',
      moduleClass: 'indicator',
      states: ['data-checked', 'data-unchecked', 'data-indeterminate'],
    },
    icon: {
      description: 'The check mark.',
      plainClass: 'byline-checkbox-icon',
      moduleClass: 'icon',
    },
    label: {
      description:
        'The text label beside the box. Its size follows the size class on the box, so it must be a later sibling of the box, not a `<label>` wrapped around it.',
      plainClass: 'byline-checkbox-label',
      themingVariables: ['--label-color'],
      moduleClass: 'label',
    },
    errorText: {
      description:
        'The validation message under the checkbox. An ErrorText with one more hook: it carries the ErrorText classes and this one, `byline-error-text byline-checkbox-error-text`. ErrorText supplies the typography and Checkbox adds spacing.',
      composes: [{ component: 'ErrorText', part: 'root' }],
      plainClass: 'byline-checkbox-error-text',
      moduleClass: 'errorText',
    },
  },
} as const satisfies ComponentContract
