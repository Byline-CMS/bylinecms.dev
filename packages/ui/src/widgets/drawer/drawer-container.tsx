'use client'

import type * as React from 'react'

import cx from 'clsx'

import { drawerClasses } from './drawer.classes.js'

type DrawerContainerIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface DrawerContainerProps extends DrawerContainerIntrinsicProps {
  className?: string
}

export function DrawerContainer({
  ref,
  children,
  className,
  ...rest
}: DrawerContainerProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  return (
    <div ref={ref} className={cx(drawerClasses.container, className)} {...rest}>
      {children}
    </div>
  )
}
