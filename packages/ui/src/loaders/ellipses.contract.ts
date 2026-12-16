import type { ComponentContract } from '../components/@types/contract.js'

export const loaderEllipsisContract = {
  name: 'LoaderEllipsis',
  module: 'loaders/ellipses.module.css',
  parts: {
    root: {
      description: 'The loader. Size and colour come from two optional variables set inline.',
      plainClass: 'byline-loader-ellipsis',
      moduleClass: 'loader-ellipsis',
      themingVariables: ['--loader-ellipsis-size', '--loader-ellipsis-color'],
    },
    dot: {
      description: 'One of the four animated dots.',
      plainClass: 'byline-loader-ellipsis-dot',
      moduleClass: 'loader-ellipsis-dot',
    },
  },
} as const satisfies ComponentContract
