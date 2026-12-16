import type { ComponentContract } from '../@types/contract.js'

export const dropdownContract = {
  name: 'Dropdown',
  module: 'components/dropdown/dropdown.module.css',
  parts: {
    trigger: {
      description: 'Opens the menu. Base UI `Menu.Trigger`. A hook only: no styles of its own.',
      plainClass: 'byline-dropdown-trigger',
    },
    content: {
      description:
        'The menu surface. Base UI `Menu.Popup`. It animates from the side reported in `data-side`.',
      plainClass: 'byline-dropdown-content',
      moduleClass: 'dropdown-content',
      states: ['data-side'],
    },
    subcontent: {
      description: 'The surface of a submenu. Base UI `Menu.Popup` inside a submenu.',
      plainClass: 'byline-dropdown-subcontent',
      moduleClass: 'dropdown-subcontent',
      states: ['data-side'],
    },
    item: {
      description:
        'One choice in the menu. Base UI `Menu.Item`. Highlighted while it has `data-highlighted`, and dimmed while it has `data-disabled`.',
      plainClass: 'byline-dropdown-item',
      moduleClass: 'dropdown-item',
      states: ['data-highlighted', 'data-disabled'],
    },
    separator: {
      description: 'A line between groups of items. Base UI `Menu.Separator`.',
      plainClass: 'byline-dropdown-separator',
      moduleClass: 'dropdown-separator',
    },
    group: {
      description: 'Groups related items. Base UI `Menu.Group`. A hook only.',
      plainClass: 'byline-dropdown-group',
    },
    label: {
      description: 'The label of a group. Base UI `Menu.GroupLabel`. A hook only.',
      plainClass: 'byline-dropdown-label',
    },
    subtrigger: {
      description: 'The item that opens a submenu. Base UI `Menu.SubmenuTrigger`. A hook only.',
      plainClass: 'byline-dropdown-subtrigger',
    },
  },
} as const satisfies ComponentContract
