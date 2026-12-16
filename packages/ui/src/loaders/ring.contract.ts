import type { ComponentContract } from '../components/@types/contract.js'

export const loaderRingContract = {
  name: 'LoaderRing',
  module: 'loaders/ring.module.css',
  parts: {
    root: {
      description: 'The loader. Size and colour come from two optional variables set inline.',
      plainClass: 'byline-loader-ring',
      moduleClass: 'loader-ring',
      themingVariables: ['--loader-ring-size', '--loader-ring-color'],
    },
    arc: {
      description: 'One of the four animated arcs that make the ring.',
      plainClass: 'byline-loader-ring-arc',
      moduleClass: 'loader-ring-arc',
    },
  },
} as const satisfies ComponentContract
