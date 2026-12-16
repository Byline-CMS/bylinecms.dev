import type { ComponentContract } from '../@types/contract.js'

export const shimmerContract = {
  name: 'Shimmer',
  module: 'components/shimmer/shimmer.module.css',
  parts: {
    root: {
      description:
        'One placeholder block with the moving highlight. The shape class makes it a rectangle, a line of text or a circle; width, height and radius are inline styles.',
      plainClass: 'byline-shimmer',
      moduleClass: 'shimmer',
      modifiers: {
        shape: {
          rectangular: 'byline-shimmer-rectangular',
          text: 'byline-shimmer-text',
          circular: 'byline-shimmer-circular',
        },
      },
    },
    container: {
      description: 'Stacks several text lines, each a `root`.',
      plainClass: 'byline-shimmer-container',
      moduleClass: 'shimmerContainer',
    },
  },
} as const satisfies ComponentContract
