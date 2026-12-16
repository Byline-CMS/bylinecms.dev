import type React from 'react'

import cx from 'clsx'

import { containerClasses } from './container.classes.js'

type ContainerIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface ContainerProps extends ContainerIntrinsicProps {}

export const Container = function Container({
  ref,
  className,
  children,
  ...rest
}: ContainerProps & {
  ref?: React.RefObject<HTMLDivElement>
}): React.JSX.Element {
  return (
    <div ref={ref} {...rest} className={cx(containerClasses.root, className)}>
      {children}
    </div>
  )
}
