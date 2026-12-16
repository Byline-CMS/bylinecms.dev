'use client'

import type React from 'react'

import { Radio } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import cx from 'clsx'

import { radioGroupClasses } from './radio-group.classes.js'
import type { Intent } from '../@types/shared'

export interface RadioGroupValue {
  id: string
  value: string
  label: string
}

export const RadioGroupItem = ({
  intent = 'primary',
  className,
  id,
  value,
  label,
  ref: forwardedRef,
  ...props
}: Omit<React.ComponentProps<typeof Radio.Root>, 'value'> & {
  intent?: Intent
  className?: string
  id: string
  value: string
  label: string
  ref?: React.RefObject<HTMLDivElement>
}) => {
  return (
    <div ref={forwardedRef} className={radioGroupClasses.itemContainer}>
      <Radio.Root
        {...props}
        className={radioGroupClasses.item({ intent })}
        value={value}
        id={id}
        nativeButton
        render={<button type="button" />}
      >
        <Radio.Indicator className={radioGroupClasses.indicator} />
      </Radio.Root>
      <label className={radioGroupClasses.label} htmlFor={id}>
        {label}
      </label>
    </div>
  )
}

export const RadioGroup = ({
  ref: forwardedRef,
  className,
  direction = 'column',
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive> & {
  direction?: 'row' | 'column'
  className?: string
  children: React.ReactNode
  ref?: React.RefObject<HTMLDivElement>
}) => (
  <RadioGroupPrimitive
    ref={forwardedRef}
    className={cx(radioGroupClasses.root({ direction }), className)}
    {...props}
  >
    {children}
  </RadioGroupPrimitive>
)
