import type { ComponentContract } from '../@types/contract.js'

export const containerContract = {
  name: 'Container',
  module: 'components/container/container.module.css',
  parts: {
    root: {
      description: 'Centres page content and limits its width at each breakpoint.',
      plainClass: 'byline-container',
      moduleClass: 'container',
    },
  },
} as const satisfies ComponentContract
