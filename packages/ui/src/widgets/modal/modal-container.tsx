'use client'

import type * as React from 'react'

import cx from 'clsx'

import { modalClasses } from './modal.classes.js'

type ModalContainerIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface ModalContainerProps extends ModalContainerIntrinsicProps {
  className?: string
}

export const ModalContainer = function ModalContainer({
  ref,
  children,
  className,
  ...rest
}: ModalContainerProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  return (
    <div ref={ref} className={cx(modalClasses.container, className)} {...rest}>
      {children}
    </div>
  )
}
