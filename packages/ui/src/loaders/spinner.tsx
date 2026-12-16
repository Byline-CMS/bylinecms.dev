// https://github.com/JoshK2/react-spinners-css
import type React from 'react'

import cx from 'clsx'

import { loaderSpinnerClasses, loaderSpinnerVariables } from './spinner.classes.js'
import type { LoaderProps } from './@types/index.js'

export function LoaderSpinner({
  color,
  size,
  className,
  style,
  ...rest
}: LoaderProps): React.JSX.Element {
  const circles = [...Array(12)].map((_, index) => {
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: <explanation>
      <div key={index} className={loaderSpinnerClasses.blade}>
        <div className={loaderSpinnerClasses.bladeInner} />
      </div>
    )
  })

  const spinnerStyle: React.CSSProperties = { ...style, ...loaderSpinnerVariables({ size, color }) }

  return (
    <div className={cx(loaderSpinnerClasses.root, className)} style={spinnerStyle} {...rest}>
      {circles}
    </div>
  )
}
