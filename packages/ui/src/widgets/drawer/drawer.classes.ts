import { createPartClasses } from '../../core/part-classes.js'
import { drawerContract } from './drawer.contract.js'
import styles from './drawer.module.css'

interface DrawerWrapperClassOptions {
  /** @default 'narrow' */
  width?: 'narrow' | 'medium' | 'wide' | undefined
  /**
   * How many drawers are open beneath this one: 0 for the first. Each level
   * insets the drawer a little further; levels past the deepest the
   * stylesheet styles add nothing.
   * @default 0
   */
  depth?: number | undefined
}

const part = createPartClasses(drawerContract, styles)

const depths = ['drawer-depth-0', 'drawer-depth-1', 'drawer-depth-2'] as const

/**
 * The class attribute for each Drawer part, for any framework: the plain
 * `byline-drawer-*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Drawer stylesheet.
 */
export const drawerClasses = {
  backdrop: part('backdrop'),
  viewport: part('viewport'),
  wrapper: ({ width = 'narrow', depth = 0 }: DrawerWrapperClassOptions = {}): string =>
    part('wrapper', { width: `drawer-${width}`, depth: depths[depth] }),
  container: part('container'),
  topActions: part('topActions'),
  header: part('header'),
  content: part('content'),
} as const
