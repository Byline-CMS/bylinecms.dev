import type React from 'react'

import cx from 'clsx'

import { inputAdornmentClasses } from './input-adornment.classes.js'

type InputAdornmentIntrinsicProps = React.JSX.IntrinsicElements['div']
export interface InputAdornmentProps extends InputAdornmentIntrinsicProps {
  className?: string
  position?: 'start' | 'end'
  margins?: boolean
  children: React.ReactNode
}

export function InputAdornment({
  position = 'start',
  margins = true,
  className,
  children,
  ...rest
}: InputAdornmentProps): React.JSX.Element {
  return (
    <div className={cx(inputAdornmentClasses({ position }), className)} {...rest}>
      {children}
    </div>
  )
}
