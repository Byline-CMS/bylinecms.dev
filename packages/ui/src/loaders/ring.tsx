// https://github.com/JoshK2/react-spinners-css
import type React from 'react'

import cx from 'clsx'

import { loaderRingClasses, loaderRingVariables } from './ring.classes.js'
import type { LoaderProps } from './@types/index.js'

export function LoaderRing({
  color,
  size,
  className,
  style,
  ...rest
}: LoaderProps): React.JSX.Element {
  const ringStyle: React.CSSProperties = { ...style, ...loaderRingVariables({ size, color }) }

  const circles = [...Array(4)].map((_, index) => {
    return (
      <div
        // biome-ignore lint/suspicious/noArrayIndexKey: <explanation>
        key={index}
        className={loaderRingClasses.arc}
      />
    )
  })

  return (
    <div className={cx(loaderRingClasses.root, className)} style={ringStyle} {...rest}>
      {circles}
    </div>
  )
}
