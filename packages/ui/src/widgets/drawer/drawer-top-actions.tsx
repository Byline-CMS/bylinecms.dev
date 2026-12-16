'use client'

import type * as React from 'react'

import cx from 'clsx'

import { drawerClasses } from './drawer.classes.js'

type DrawerTopActionIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface DrawerTopActionProps extends DrawerTopActionIntrinsicProps {
  className?: string
}

export const DrawerTopActions = function DrawerHeader({
  ref,
  children,
  className,
  ...rest
}: DrawerTopActionProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  const classes = cx(drawerClasses.topActions, className)
  return (
    <div style={{ whiteSpace: 'nowrap' }} ref={ref} {...rest} className={classes}>
      {children}
    </div>
  )
}
