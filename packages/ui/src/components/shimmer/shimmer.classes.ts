import { createPartClasses } from '../../core/part-classes.js'
import { shimmerContract } from './shimmer.contract.js'
import styles from './shimmer.module.css'

interface ShimmerClassOptions {
  /** @default 'rectangular' */
  variant?: 'text' | 'rectangular' | 'circular' | undefined
}

const part = createPartClasses(shimmerContract, styles)

/**
 * The class attribute for each Shimmer part, for any framework: the plain
 * `byline-shimmer*` hooks followed by the generated module classes.
 *
 * Width, height and radius are ordinary inline styles and stay with the
 * adapter, as does the markup for several lines of text: a `container` holding
 * one `root` per line.
 *
 * Importing this module loads the Shimmer stylesheet.
 */
export const shimmerClasses = {
  root: ({ variant = 'rectangular' }: ShimmerClassOptions = {}): string =>
    part('root', { shape: variant }),
  container: part('container'),
} as const
