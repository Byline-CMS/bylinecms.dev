import { createPartClasses } from '../../core/part-classes.js'
import { selectContract } from './select.contract.js'
import styles from './select.module.css'
import type { Size } from '../@types/shared.js'

interface SelectPopupClassOptions {
  /** The size given to the Select. Left out, the popup takes the default size. */
  size?: Size | undefined
}

const part = createPartClasses(selectContract, styles)

/**
 * The class attribute for each Select part, for any framework: the plain
 * `byline-select-*` hook followed by the generated module class. The popup
 * takes the Select's size, so it is a function; the other parts are strings.
 *
 * The trigger is a Button: use `buttonClasses` for it.
 *
 * Importing this module loads the Select stylesheet.
 */
export const selectClasses = {
  container: part('container'),
  positioner: part('positioner'),
  popup: ({ size }: SelectPopupClassOptions = {}): string =>
    part('popup', { size: size != null ? `popup-${size}` : undefined }),
  list: part('list'),
  scrollArrow: part('scrollArrow'),
  item: part('item'),
  itemIndicator: part('itemIndicator'),
} as const
