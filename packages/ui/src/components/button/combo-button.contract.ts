import type { ComponentContract } from '../@types/contract.js'

export const comboButtonContract = {
  name: 'ComboButton',
  module: 'components/button/combo-button.module.css',
  parts: {
    wrapper: {
      description:
        'Holds the main button and the trigger side by side and draws one focus ring around both.',
      plainClass: 'byline-combo-button-wrapper',
      moduleClass: 'combo-button-wrapper',
      descendantStates: [{ state: 'data-popup-open', part: 'trigger' }],
    },
    button: {
      description: 'The main action. A Button: it carries the Button classes and this one.',
      plainClass: 'byline-combo-button-button',
      moduleClass: 'combo-button-button',
    },
    trigger: {
      description:
        'Opens the menu. Base UI `Menu.Trigger`, which sets `data-popup-open` on it while the menu is open; the wrapper reads that to keep its ring.',
      plainClass: 'byline-combo-button-trigger',
      moduleClass: 'combo-button-trigger',
    },
    options: {
      description: 'The menu the trigger opens. A Dropdown content with one more hook.',
      plainClass: 'byline-combo-button-options',
      moduleClass: 'combo-button-options',
    },
    optionsItem: {
      description: 'The row inside one menu item: an optional icon and the label.',
      plainClass: 'byline-combo-button-options-item',
      moduleClass: 'combo-button-options-item',
    },
    optionsItemIcon: {
      description:
        'The icon slot of a row. Present on every row when any option has an icon, so the labels line up.',
      plainClass: 'byline-combo-button-options-item-icon',
      moduleClass: 'combo-button-options-item-icon',
    },
    optionsItemLabel: {
      description: 'The text of a row.',
      plainClass: 'byline-combo-button-options-item-label',
      moduleClass: 'combo-button-options-item-label',
    },
  },
} as const satisfies ComponentContract
