import type { ComponentContract } from '../components/@types/contract.js'

export const loaderSpinnerContract = {
  name: 'LoaderSpinner',
  module: 'loaders/spinner.module.css',
  parts: {
    root: {
      description: 'The loader. Size and colour come from two optional variables set inline.',
      plainClass: 'byline-loader-spinner',
      moduleClass: 'loader-spinner',
      themingVariables: ['--loader-spinner-size', '--loader-spinner-color'],
    },
    blade: {
      description: 'One of the twelve positions around the spinner.',
      plainClass: 'byline-loader-spinner-blade',
      moduleClass: 'loader-spinner-blade',
    },
    bladeInner: {
      description: 'The visible bar inside a blade, which fades in turn.',
      plainClass: 'byline-loader-spinner-blade-inner',
      moduleClass: 'loader-spinner-blade-inner',
    },
  },
} as const satisfies ComponentContract
