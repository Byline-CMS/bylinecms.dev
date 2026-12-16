import type { ComponentContract } from '../@types/contract.js'

export const sectionContract = {
  name: 'Section',
  module: 'components/section/section.module.css',
  parts: {
    root: {
      description:
        'A `<section>` of a page: full width, and a positioning context for what is inside it.',
      plainClass: 'byline-section',
      moduleClass: 'section',
    },
  },
} as const satisfies ComponentContract
