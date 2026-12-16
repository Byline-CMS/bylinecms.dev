'use client'

import type * as React from 'react'

import cx from 'clsx'

import { modalClasses } from './modal.classes.js'

type ModalActionsIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface ModalActionsProps extends ModalActionsIntrinsicProps {
  className?: string
}

export const ModalActions = function ModalActions({
  ref,
  children,
  className,
  ...rest
}: ModalActionsProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  return (
    <div ref={ref} {...rest} className={cx(modalClasses.actions, className)}>
      {children}
    </div>
  )
}
