// https://github.com/JoshK2/react-spinners-css
import type React from 'react'

import cx from 'clsx'

import { loaderEllipsisClasses, loaderEllipsisVariables } from './ellipses.classes.js'
import type { LoaderProps } from './@types/index.js'

export function LoaderEllipsis({
  color,
  size,
  className,
  style,
  ...rest
}: LoaderProps): React.JSX.Element {
  const ellipsisStyle: React.CSSProperties = {
    ...style,
    ...loaderEllipsisVariables({ size, color }),
  }

  const circles = [...Array(4)].map((_, index) => (
    <div
      // biome-ignore lint/suspicious/noArrayIndexKey: <explanation>
      key={index}
      className={loaderEllipsisClasses.dot}
    />
  ))

  return (
    <div className={cx(loaderEllipsisClasses.root, className)} style={ellipsisStyle} {...rest}>
      {circles}
    </div>
  )
}
