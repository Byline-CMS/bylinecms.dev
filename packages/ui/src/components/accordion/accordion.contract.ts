import type { ComponentContract } from '../@types/contract.js'

export const accordionContract = {
  name: 'Accordion',
  module: 'components/accordion/accordion.module.css',
  parts: {
    root: {
      description: 'Groups the items. Base UI `Accordion.Root`. A hook only: no styles of its own.',
      plainClass: 'byline-accordion-root',
    },
    item: {
      description: 'One collapsible section. Base UI `Accordion.Item`.',
      plainClass: 'byline-accordion-item',
      moduleClass: 'item',
    },
    header: {
      description: 'The heading that wraps the trigger. Base UI `Accordion.Header`.',
      plainClass: 'byline-accordion-header',
      moduleClass: 'header',
    },
    trigger: {
      description: 'The button that opens and closes its item. Base UI `Accordion.Trigger`.',
      plainClass: 'byline-accordion-trigger',
      moduleClass: 'trigger',
    },
    content: {
      description:
        'The collapsible panel. Base UI `Accordion.Panel`. Its height moves between the published panel height and zero with a transition, so the behaviour layer must publish the height, set `data-starting-style` for the first frame of an open and `data-ending-style` while it closes.',
      plainClass: 'byline-accordion-content',
      moduleClass: 'content',
      states: ['data-starting-style', 'data-ending-style'],
      suppliedVariables: ['--accordion-panel-height'],
    },
  },
} as const satisfies ComponentContract
