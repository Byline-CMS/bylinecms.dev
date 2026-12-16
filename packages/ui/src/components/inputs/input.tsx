'use client'

import type React from 'react'

import cx from 'clsx'

import { ErrorText } from './error-text.jsx'
import { HelpText } from './help-text.jsx'
import { inputClasses } from './input.classes.js'
import { Label } from './label.jsx'
import type { Intent, Size, Variant } from './@types/input.js'
import type { InputAdornmentProps } from './input-adornment.jsx'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string
  name: string
  label?: string
  variant?: Variant
  inputSize?: Size
  intent?: Intent
  required?: boolean
  type?: string
  placeHolder?: string
  autoComplete?: string
  startAdornment?: React.ReactElement<InputAdornmentProps>
  endAdornment?: React.ReactElement<InputAdornmentProps>
  error?: boolean
  helpText?: string
  errorText?: string
  className?: string
  inputWrapperClassName?: string
  ref?: React.RefCallback<HTMLInputElement | null> | React.RefObject<HTMLInputElement | null>
}

export const Input = <_C extends React.ElementType = 'input'>({
  ref,
  id,
  name,
  type = 'text',
  variant = 'outlined',
  inputSize = 'md',
  intent = 'primary',
  required,
  label,
  startAdornment,
  endAdornment,
  placeHolder = '',
  autoComplete = 'off',
  error = false,
  helpText = '',
  errorText = '',
  inputWrapperClassName,
  className,
  ...rest
}: InputProps) => {
  return (
    <div className={cx(inputClasses.wrapper, inputWrapperClassName)}>
      {label != null && (
        <Label
          className={inputClasses.label}
          id={id}
          htmlFor={id}
          required={required}
          size={inputSize}
          label={label}
        />
      )}
      <div className={inputClasses.container}>
        {startAdornment != null && (
          <div className={inputClasses.startAdornment({ variant })}>{startAdornment}</div>
        )}
        <input
          ref={ref}
          id={id}
          name={name}
          type={type}
          required={required}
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
            inputClasses.root({
              variant,
              size: inputSize,
              intent,
              error,
              startAdornment: startAdornment != null,
              endAdornment: endAdornment != null,
            }),
            className
          )}
          {...rest}
        />
        {endAdornment != null && (
          <div className={inputClasses.endAdornment({ variant })}>{endAdornment}</div>
        )}
      </div>
      {error ? (
        <ErrorText id={`error-for-${id}`} size={inputSize} text={errorText ?? helpText} />
      ) : (
        helpText?.length > 0 && (
          <HelpText
            className={inputClasses.helpText}
            id={`help-for-${id}`}
            size={inputSize}
            text={helpText}
          />
        )
      )}
    </div>
  )
}
