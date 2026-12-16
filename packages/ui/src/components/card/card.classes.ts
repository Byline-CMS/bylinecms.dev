import { createPartClasses } from '../../core/part-classes.js'
import { cardContract } from './card.contract.js'
import styles from './card.module.css'

interface CardClassOptions {
  /** The card's background changes on hover, for a card that is a link. @default false */
  hover?: boolean | undefined
}

const part = createPartClasses(cardContract, styles)

/**
 * The class attribute for each Card part, for any framework: the plain
 * `byline-card*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Card stylesheet.
 */
export const cardClasses = {
  root: ({ hover = false }: CardClassOptions = {}): string =>
    part('root', { hover: hover && 'card-hover' }),
  header: part('header'),
  title: part('title'),
  description: part('description'),
  content: part('content'),
  footer: part('footer'),
} as const
