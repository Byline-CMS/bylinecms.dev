import type React from 'react'

import cx from 'clsx'

import { errorTextClasses } from './error-text.classes.js'

interface ErrorTextProps {
  id: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  text: string
}

export function ErrorText({ id, className, size, text }: ErrorTextProps): React.JSX.Element {
  return (
    <p id={id} className={cx('error-text', errorTextClasses({ size }), className)}>
      {text}
    </p>
  )
}
