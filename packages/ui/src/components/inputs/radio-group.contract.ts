import type { ComponentContract } from '../@types/contract.js'

export const radioGroupContract = {
  name: 'RadioGroup',
  module: 'components/inputs/radio-group.module.css',
  parts: {
    root: {
      description:
        'The group. Base UI `RadioGroup`. It has no styles of its own: the direction class lays the items out.',
      plainClass: 'byline-radio-group',
      modifiers: {
        direction: {
          column: 'byline-radio-group-column',
          row: 'byline-radio-group-row',
        },
      },
    },
    itemContainer: {
      description: 'One row: a radio button and its label.',
      plainClass: 'byline-radio-group-item-container',
      moduleClass: 'item-container',
    },
    item: {
      description:
        'The radio button. Base UI `Radio.Root`, rendered as a button. The intent sets its colour.',
      plainClass: 'byline-radio-group-item',
      moduleClass: 'item',
      modifiers: {
        intent: {
          primary: 'byline-radio-group-primary',
          secondary: 'byline-radio-group-secondary',
          noeffect: 'byline-radio-group-noeffect',
          success: 'byline-radio-group-success',
          info: 'byline-radio-group-info',
          warning: 'byline-radio-group-warning',
          danger: 'byline-radio-group-danger',
        },
      },
      states: ['data-disabled'],
    },
    indicator: {
      description: 'The dot, shown while checked. Base UI `Radio.Indicator`.',
      plainClass: 'byline-radio-group-indicator',
      moduleClass: 'indicator',
      states: ['data-checked', 'data-unchecked'],
    },
    label: {
      description: 'The text label of one radio button.',
      plainClass: 'byline-radio-group-label',
      moduleClass: 'label',
    },
  },
} as const satisfies ComponentContract
