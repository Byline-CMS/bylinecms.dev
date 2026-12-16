import type { ComponentContract } from '../@types/contract.js'

export const toastContract = {
  name: 'Toast',
  module: 'components/notifications/toast.module.css',
  parts: {
    viewport: {
      description:
        'The fixed region the toasts stack in. Base UI `Toast.Viewport`. The position class picks the corner.',
      plainClass: 'byline-toast-viewport',
      moduleClass: 'viewport',
      modifiers: {
        position: {
          'top-left': 'byline-toast-top-left',
          'top-right': 'byline-toast-top-right',
          'bottom-left': 'byline-toast-bottom-left',
          'bottom-right': 'byline-toast-bottom-right',
        },
      },
    },
    root: {
      description:
        'One toast. Base UI `Toast.Root`. While it is swiped away it follows the two swipe variables Base UI sets.',
      plainClass: 'byline-toast-root',
      moduleClass: 'root',
      states: ['data-starting-style', 'data-ending-style', 'data-swipe-direction'],
      suppliedVariables: ['--toast-swipe-movement-x', '--toast-swipe-movement-y'],
    },
    content: {
      description: 'The inside of a toast. Base UI `Toast.Content`.',
      plainClass: 'byline-toast-content',
      moduleClass: 'content',
    },
    header: {
      description: 'The top row: the time and the close button.',
      plainClass: 'byline-toast-header',
      moduleClass: 'header',
    },
    close: {
      description: 'The dismiss button. Base UI `Toast.Close`, rendered as a Button.',
      plainClass: 'byline-toast-close',
      moduleClass: 'close',
    },
    title: {
      description: 'The title, with the status icon. Base UI `Toast.Title`.',
      plainClass: 'byline-toast-title',
      moduleClass: 'title',
    },
    description: {
      description: 'The message. Base UI `Toast.Description`.',
      plainClass: 'byline-toast-description',
      moduleClass: 'description',
    },
    action: {
      description:
        "An optional layout row, aligned to the end. It is not the action itself: Base UI `Toast.Action` renders a button, and an adapter puts that inside this row. The kit's own toast renders none.",
      plainClass: 'byline-toast-action',
      moduleClass: 'action',
    },
  },
} as const satisfies ComponentContract
