'use client'

import type React from 'react'

import cx from 'clsx'

import { usePager } from './pagination'
import { paginationClasses } from './pagination.classes.js'

export function Ellipses(): React.JSX.Element {
  const { variant } = usePager()
  return (
    // TODO - extract ellipses component
    <li className="flex">
      <div className={cx(paginationClasses.ellipses, 'pagination-ellipses')}>...</div>
    </li>
  )
}
