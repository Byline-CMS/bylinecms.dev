'use client'

import type * as React from 'react'
import { useContext } from 'react'

import cx from 'clsx'

import { labelHeading } from '../../utils/label-heading.js'
import { modalClasses } from './modal.classes.js'
import { ModalContext } from './modal-context.js'

type ModalHeaderIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface ModalHeaderProps extends ModalHeaderIntrinsicProps {
  className?: string
}

export const ModalHeader = function ModalHeader({
  ref,
  children,
  className,
  ...rest
}: ModalHeaderProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  const { headingId } = useContext(ModalContext)
  const classes = cx(modalClasses.header, 'prose', className)
  return (
    <div style={{ overflowWrap: 'anywhere' }} ref={ref} {...rest} className={classes}>
      {headingId == null ? children : labelHeading(children, headingId)}
    </div>
  )
}
