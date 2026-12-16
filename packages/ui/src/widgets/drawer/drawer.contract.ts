import type { ComponentContract } from '../../components/@types/contract.js'

export const drawerContract = {
  name: 'Drawer',
  module: 'widgets/drawer/drawer.module.css',
  parts: {
    backdrop: {
      description:
        'Covers the page behind the drawer. Base UI `Drawer.Backdrop`. Fades while it carries a transition attribute.',
      plainClass: 'byline-drawer-backdrop',
      moduleClass: 'backdrop',
      states: ['data-starting-style', 'data-ending-style'],
    },
    viewport: {
      description: 'Base UI swipe and scroll-lock viewport. The popup owns the fixed positioning.',
      plainClass: 'byline-drawer-viewport',
      moduleClass: 'viewport',
    },
    wrapper: {
      description:
        'The panel that slides in from the right edge, the only side the stylesheet supports. Base UI `Drawer.Popup`. The width class sets its width, and the depth class adjusts a drawer opened over another.',
      plainClass: 'byline-drawer-wrapper',
      moduleClass: 'drawer-wrapper',
      modifiers: {
        width: {
          'drawer-narrow': 'byline-drawer-narrow',
          'drawer-medium': 'byline-drawer-medium',
          'drawer-wide': 'byline-drawer-wide',
        },
        depth: {
          'drawer-depth-0': 'byline-drawer-depth-0',
          'drawer-depth-1': 'byline-drawer-depth-1',
          'drawer-depth-2': 'byline-drawer-depth-2',
        },
      },
      states: ['data-open', 'data-closed', 'data-starting-style', 'data-swiping'],
      suppliedVariables: ['--drawer-swipe-movement-x'],
    },
    container: {
      description: 'The inside of the panel.',
      plainClass: 'byline-drawer-container',
      moduleClass: 'drawer-container',
    },
    topActions: {
      description: 'A row at the top for actions such as close, aligned to the end.',
      plainClass: 'byline-drawer-top-actions',
      moduleClass: 'drawer-top-actions',
    },
    header: {
      description: 'The heading of the drawer.',
      plainClass: 'byline-drawer-header',
      moduleClass: 'drawer-header',
    },
    content: {
      description: 'The body of the drawer.',
      plainClass: 'byline-drawer-content',
      moduleClass: 'drawer-content',
    },
  },
} as const satisfies ComponentContract
