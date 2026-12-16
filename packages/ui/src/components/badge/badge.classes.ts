import { createPartClasses } from '../../core/part-classes.js'
import { badgeContract } from './badge.contract.js'
import styles from './badge.module.css'
import type { Intent } from '../@types/shared.js'

interface BadgeClassOptions {
  /** @default 'primary' */
  intent?: Intent | undefined
}

const part = createPartClasses(badgeContract, styles)

/**
 * The class attribute for a Badge, for any framework: the plain
 * `byline-badge*` hooks followed by the generated module classes.
 *
 * Importing this module loads the Badge stylesheet.
 */
export function badgeClasses({ intent = 'primary' }: BadgeClassOptions = {}): string {
  return part('root', { intent })
}
