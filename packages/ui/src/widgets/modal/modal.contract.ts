import type { ComponentContract } from '../../components/@types/contract.js'

const transition = ['data-starting-style', 'data-ending-style'] as const

export const modalContract = {
  name: 'Modal',
  module: 'widgets/modal/modal.module.css',
  parts: {
    backdrop: {
      description:
        'Covers the page behind the dialog. Base UI `Dialog.Backdrop`. Fades while it carries a transition attribute.',
      plainClass: 'byline-modal-backdrop',
      moduleClass: 'backdrop',
      states: transition,
    },
    wrapper: {
      description:
        'Full-viewport box that centres the container, and the element with the dialog role. Base UI `Dialog.Popup`.',
      plainClass: 'byline-modal-wrapper',
      moduleClass: 'modal-wrapper',
      states: transition,
    },
    container: {
      description: 'The visible dialog box, inside the wrapper.',
      plainClass: 'byline-modal-container',
      moduleClass: 'modal-container',
    },
    header: {
      description: 'Heading row: an `<h2>` or `<h3>`, optionally followed by a close button.',
      plainClass: 'byline-modal-header',
      moduleClass: 'modal-header',
    },
    content: {
      description: 'The body of the dialog.',
      plainClass: 'byline-modal-content',
      moduleClass: 'modal-content',
    },
    actions: {
      description: 'Footer row of buttons, aligned to the end.',
      plainClass: 'byline-modal-actions',
      moduleClass: 'modal-actions',
    },
  },
} as const satisfies ComponentContract
