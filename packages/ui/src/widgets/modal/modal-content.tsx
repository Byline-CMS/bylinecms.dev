'use client'

import type * as React from 'react'

import cx from 'clsx'

import { modalClasses } from './modal.classes.js'

type ModalContentIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface ModalContentProps extends ModalContentIntrinsicProps {
  className?: string
}

export const ModalContent = function ModalContent({
  ref,
  children,
  className,
  ...rest
}: ModalContentProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  return (
    <div ref={ref} {...rest} className={cx(modalClasses.content, className)}>
      {children}
    </div>
  )
}
