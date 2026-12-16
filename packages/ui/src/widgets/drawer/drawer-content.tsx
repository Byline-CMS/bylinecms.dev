'use client'

import type * as React from 'react'

import cx from 'clsx'

import { drawerClasses } from './drawer.classes.js'

type DrawerContentIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface DrawerContentProps extends DrawerContentIntrinsicProps {
  className?: string
}

export function DrawerContent({
  ref,
  children,
  className,
  ...rest
}: DrawerContentProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  return (
    <div ref={ref} {...rest} className={cx(drawerClasses.content, className)}>
      {children}
    </div>
  )
}
