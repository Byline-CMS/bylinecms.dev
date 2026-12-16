import type React from 'react'

import cx from 'clsx'

import { labelClasses } from './label.classes.js'

interface LabelProps {
  className?: string
  id: string
  htmlFor: string
  label: string
  required?: boolean
  /** The size of the field the label belongs to. Left out, the label inherits its font size. */
  size?: 'sm' | 'md' | 'lg'
}

export function Label({
  className,
  id,
  htmlFor,
  label,
  required,
  size,
}: LabelProps): React.JSX.Element {
  return (
    <label
      id={`label-for-${id}`}
      htmlFor={htmlFor}
      className={cx('label', labelClasses.root({ size }), className)}
    >
      {label}
      {/* a11y: the input carries aria-required, so the visual asterisk is
          decorative — hide it from the accessible name (it would otherwise be
          read as part of the label via aria-labelledby). */}
      {required && (
        <span aria-hidden="true" className={labelClasses.required}>
          &nbsp;*
        </span>
      )}
    </label>
  )
}
