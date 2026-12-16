import type { ComponentContract } from '../@types/contract.js'

export const tooltipContract = {
  name: 'Tooltip',
  module: 'components/tooltip/tooltip.module.css',
  parts: {
    root: {
      description:
        'The tooltip bubble. Base UI `Tooltip.Popup`. It animates from the side reported in `data-side`.',
      plainClass: 'byline-tooltip',
      moduleClass: 'tooltip',
      states: ['data-open', 'data-side'],
    },
    arrow: {
      description: 'The pointer of the bubble. Base UI `Tooltip.Arrow`, holding an SVG.',
      plainClass: 'byline-tooltip-arrow',
      moduleClass: 'tooltip-arrow',
      states: ['data-side'],
    },
    arrowFill: {
      description: 'The path of the arrow SVG that takes the bubble colour.',
      plainClass: 'byline-tooltip-arrow-fill',
      moduleClass: 'arrow-fill',
    },
    arrowOuterStroke: {
      description: 'The path of the arrow SVG that draws the outer border.',
      plainClass: 'byline-tooltip-arrow-outer-stroke',
      moduleClass: 'arrow-outer-stroke',
    },
    arrowInnerStroke: {
      description: 'The path of the arrow SVG that draws the inner border.',
      plainClass: 'byline-tooltip-arrow-inner-stroke',
      moduleClass: 'arrow-inner-stroke',
    },
  },
} as const satisfies ComponentContract
