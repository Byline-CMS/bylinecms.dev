import type { ComponentContract } from '../@types/contract.js'

export const scrollAreaContract = {
  name: 'ScrollArea',
  module: 'components/scroll-area/scroll-area.module.css',
  parts: {
    root: {
      description: 'The scroll area. Base UI `ScrollArea.Root`.',
      plainClass: 'byline-scroll-area',
      moduleClass: 'root',
    },
    viewport: {
      description: 'The element that scrolls. Base UI `ScrollArea.Viewport`.',
      plainClass: 'byline-scroll-area-viewport',
      moduleClass: 'viewport',
    },
    scrollbar: {
      description:
        'A scrollbar track. Base UI `ScrollArea.Scrollbar`. `data-orientation` says whether it is the vertical or the horizontal one.',
      plainClass: 'byline-scroll-area-scrollbar',
      moduleClass: 'scrollbar',
      states: ['data-orientation'],
    },
    thumb: {
      description: 'The draggable part of a scrollbar. Base UI `ScrollArea.Thumb`.',
      plainClass: 'byline-scroll-area-thumb',
      moduleClass: 'thumb',
    },
    corner: {
      description: 'The square where the two scrollbars meet. Base UI `ScrollArea.Corner`.',
      plainClass: 'byline-scroll-area-corner',
      moduleClass: 'corner',
    },
  },
} as const satisfies ComponentContract
