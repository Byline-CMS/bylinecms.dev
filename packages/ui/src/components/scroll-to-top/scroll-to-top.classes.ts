import { createPartClasses } from '../../core/part-classes.js'
import { scrollToTopContract } from './scroll-to-top.contract.js'
import styles from './scroll-to-top.module.css'

interface ScrollToTopClassOptions {
  /** The page has scrolled far enough for the button to show. @default false */
  shown?: boolean | undefined
}

const part = createPartClasses(scrollToTopContract, styles)

/**
 * The class attribute for a ScrollToTop button, for any framework: the plain
 * `byline-scroll-to-top*` hooks followed by the generated module classes.
 * An adapter toggles between the two results as the page scrolls.
 *
 * Importing this module loads the ScrollToTop stylesheet.
 */
export function scrollToTopClasses({ shown = false }: ScrollToTopClassOptions = {}): string {
  return part('root', { visibility: shown && 'scroll-to-top-shown' })
}
