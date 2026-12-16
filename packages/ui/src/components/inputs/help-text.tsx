import type React from 'react'

import cx from 'clsx'

import { helpTextClasses } from './help-text.classes.js'

interface HelpTextProps {
  id?: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  text: string
}

export function HelpText({ id, className, size, text }: HelpTextProps): React.JSX.Element {
  return (
    <p id={id} className={cx(helpTextClasses({ size }), className)}>
      {text}
    </p>
  )
}
