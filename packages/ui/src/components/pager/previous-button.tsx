'use client'

import React from 'react'

import cx from 'clsx'

import { ChevronLeftIcon } from '../../icons/chevron-left-icon.js'
import { usePager } from './pagination'
import { paginationClasses } from './pagination.classes.js'
import type { PagerButtonProps, RefType } from './pagination'

export const PreviousButton = ({
  ref,
  className,
  disabled,
  render,
  children,
  ...rest
}: PagerButtonProps & {
  ref?: React.RefObject<RefType>
}) => {
  const { showFirstButton, variant } = usePager()

  const sharedProps = {
    className: cx(
      paginationClasses.previousButton({
        variant,
        roundedLeft: showFirstButton == null || showFirstButton === false,
      }),
      'pagination-previous',
      className
    ),
    disabled,
    title: 'Previous',
    'data-testid': 'pagination-previous',
    ...(disabled ? { 'aria-disabled': true } : { 'aria-label': 'Previous' }),
    ...rest,
  }

  return (
    <li className={paginationClasses.mobileToggle}>
      {render ? (
        React.cloneElement(
          render,
          { ref, ...sharedProps } as React.Attributes & Record<string, unknown>,
          children
        )
      ) : (
        <button ref={ref as React.RefObject<HTMLButtonElement>} {...sharedProps}>
          {children ?? <ChevronLeftIcon width="18px" height="18px" />}
        </button>
      )}
    </li>
  )
}

PreviousButton.displayName = 'PreviousButton'
