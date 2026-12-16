import type { ComponentContract } from '../@types/contract.js'

/** Shared by the stop, play and directional buttons. */
const size = {
  xs: 'byline-control-button-xs',
  sm: 'byline-control-button-sm',
  md: 'byline-control-button-md',
  lg: 'byline-control-button-lg',
  xl: 'byline-control-button-xl',
} as const

export const controlButtonsContract = {
  name: 'ControlButtons',
  module: 'components/button/control-buttons.module.css',
  parts: {
    stop: {
      description: 'A round stop button, for media or a carousel. A native `<button>`.',
      plainClass: 'byline-stop-button',
      moduleClass: 'stop-button',
      modifiers: {
        size,
      },
    },
    play: {
      description: 'A round play button. A native `<button>`.',
      plainClass: 'byline-play-button',
      moduleClass: 'play-button',
      modifiers: { size },
    },
    directional: {
      description: 'A round arrow button. The direction class turns the arrow.',
      plainClass: 'byline-directional-button',
      moduleClass: 'directional-button',
      modifiers: {
        size,
        direction: {
          up: 'byline-directional-button-up',
          down: 'byline-directional-button-down',
          left: 'byline-directional-button-left',
          right: 'byline-directional-button-right',
        },
      },
    },
    icon: {
      description: 'The SVG inside a button. The adapter supplies the markup.',
      plainClass: 'byline-control-button-icon',
      moduleClass: 'icon',
    },
  },
} as const satisfies ComponentContract
