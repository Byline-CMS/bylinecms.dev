import type { ComponentContract } from '../@types/contract.js'

export const badgeContract = {
  name: 'Badge',
  module: 'components/badge/badge.module.css',
  parts: {
    root: {
      description: 'The badge itself: a short label or count. The intent sets its colour.',
      plainClass: 'byline-badge',
      moduleClass: 'badge',
      modifiers: {
        intent: {
          primary: 'byline-badge-primary',
          secondary: 'byline-badge-secondary',
          noeffect: 'byline-badge-noeffect',
          success: 'byline-badge-success',
          info: 'byline-badge-info',
          warning: 'byline-badge-warning',
          danger: 'byline-badge-danger',
        },
      },
    },
  },
} as const satisfies ComponentContract
