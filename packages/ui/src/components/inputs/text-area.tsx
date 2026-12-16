import type * as React from 'react'

import cx from 'clsx'

import { ErrorText } from './error-text.jsx'
import { HelpText } from './help-text.jsx'
import { inputClasses } from './input.classes.js'
import { Label } from './label.jsx'
import { textAreaClasses } from './text-area.classes.js'
import type { Intent, Variant } from './@types/input.js'

export interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string
  name: string
  label?: string
  required?: boolean
  variant?: Variant
  intent?: Intent
  rows: number
  placeHolder?: string
  autoComplete?: string
  error?: boolean
  helpText?: string
  errorText?: string
  className?: string
  ref?: React.RefCallback<HTMLTextAreaElement | null> | React.RefObject<HTMLTextAreaElement | null>
}

export const TextArea = function TextArea({
  ref,
  id,
  name,
  label,
  rows = 4,
  required = false,
  variant = 'outlined',
  intent = 'primary',
  placeHolder = '',
  autoComplete = 'off',
  error = false,
  helpText = '',
  errorText = '',
  className,
  ...rest
}: TextAreaProps): React.JSX.Element {
  return (
    <div className={cx('text-area-wrapper', inputClasses.wrapper)}>
      {label != null && <Label id={id} htmlFor={id} required={required} label={label} />}
      <textarea
        ref={ref}
        id={id}
        name={name}
        required={required}
        rows={rows}
        autoComplete={autoComplete}
        placeholder={placeHolder}
        aria-labelledby={label != null ? `label-for-${id}` : undefined}
        aria-invalid={error}
        aria-required={required}
        aria-errormessage={errorText}
        aria-describedby={
          error ? `error-for-${id}` : helpText.length > 0 ? `help-for-${id}` : undefined
        }
        className={cx(
          textAreaClasses({ variant, intent, error }),
          // The component's own hook, kept for hosts that target it. The intent
          // itself is styled through the composed Input classes.
          `byline-text-area-${intent}`,
          className
        )}
        {...rest}
      />
      {error ? (
        <ErrorText id={`error-for-${id}`} text={errorText ?? helpText} />
      ) : (
        helpText?.length > 0 && <HelpText id={`help-for-${id}`} text={helpText} />
      )}
    </div>
  )
}
