import type { ComponentContract } from '../@types/contract.js'

export const alertContract = {
  name: 'Alert',
  module: 'components/notifications/alert.module.css',
  parts: {
    root: {
      description:
        'The alert box. The intent sets its colours; `fade` runs while it is being dismissed.',
      plainClass: 'byline-alert',
      moduleClass: 'alert',
      modifiers: {
        motion: {
          fade: 'byline-alert-fade',
        },
        intent: {
          primary: 'byline-alert-primary',
          secondary: 'byline-alert-secondary',
          noeffect: 'byline-alert-noeffect',
          success: 'byline-alert-success',
          info: 'byline-alert-info',
          warning: 'byline-alert-warning',
          danger: 'byline-alert-danger',
        },
      },
    },
    withTitle: {
      description:
        'Wraps the header and the content when the alert has a title, stacking them. Inside the root.',
      plainClass: 'byline-alert-with-title',
      moduleClass: 'alert-with-title',
    },
    icon: {
      description: 'The status icon.',
      plainClass: 'byline-alert-icon',
      moduleClass: 'icon',
    },
    close: {
      description: 'The dismiss button. A Button with one more hook.',
      plainClass: 'byline-alert-close',
      moduleClass: 'close',
    },
    header: {
      description: 'The first row of an alert that has a title: icon, title and close button.',
      plainClass: 'byline-alert-header',
      moduleClass: 'header',
    },
    title: {
      description: 'The title text.',
      plainClass: 'byline-alert-title',
      moduleClass: 'title',
    },
    content: {
      description: 'The message.',
      plainClass: 'byline-alert-content',
      moduleClass: 'content',
    },
  },
} as const satisfies ComponentContract
