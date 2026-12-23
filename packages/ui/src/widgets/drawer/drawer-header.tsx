'use client'

import type * as React from 'react'
import { useContext } from 'react'

import cx from 'clsx'

import { labelHeading } from '../../utils/label-heading.js'
import { drawerClasses } from './drawer.classes.js'
import { DrawerLabelContext } from './drawer-context'

type DrawerHeaderIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface DrawerHeaderProps extends DrawerHeaderIntrinsicProps {
  className?: string
}

export const DrawerHeader = function DrawerHeader({
  ref,
  children,
  className,
  ...rest
}: DrawerHeaderProps & {
  ref?: React.RefObject<HTMLDivElement>
}) {
  const { headingId } = useContext(DrawerLabelContext)
  const classes = cx(drawerClasses.header, className)
  return (
    <div style={{ overflowWrap: 'anywhere' }} ref={ref} {...rest} className={classes}>
      {headingId == null ? children : labelHeading(children, headingId)}
    </div>
  )
}
