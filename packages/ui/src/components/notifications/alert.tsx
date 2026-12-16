'use client'

import type React from 'react'
import { useEffect, useState } from 'react'

import cx from 'clsx'

import { CloseIcon } from '../../icons/close-icon'
import { DangerIcon } from '../../icons/danger-icon'
import { InfoIcon } from '../../icons/info-icon'
import { SuccessIcon } from '../../icons/success-icon'
import { WarningIcon } from '../../icons/warning-icon'
import { Button } from '../button/button.js'
import { alertClasses } from './alert.classes.js'
import type { Intent } from './@types/alert.js'

export interface AlertProps {
  intent?: Intent
  icon?: boolean
  close?: boolean
  className?: string
  title?: string
  children: React.ReactNode
}

const alertIcons = {
  primary: WarningIcon,
  noeffect: null,
  secondary: InfoIcon,
  success: SuccessIcon,
  info: InfoIcon,
  warning: WarningIcon,
  danger: DangerIcon,
}

export const Alert = function Alert({
  ref,
  intent = 'success',
  icon = true,
  close = true,
  title,
  className,
  children,
  ...rest
}: AlertProps & {
  ref?: React.RefObject<HTMLDivElement>
}): React.JSX.Element | null {
  const [show, setShow] = useState(true)
  const [fade, setFade] = useState(false)

  const Icon = alertIcons[intent]

  const handleOnClose = (): void => {
    setFade(true)
    setTimeout(() => setShow(false), 400) // Match the CSS transition duration
  }

  useEffect(() => {
    if (!show) {
      // Perform any cleanup if necessary
    }
  }, [show])

  if (show === false) return null

  return (
    <div ref={ref} className={cx(alertClasses.root({ intent, fade }), className)} {...rest}>
      {title != null ? (
        <div className={alertClasses.withTitle}>
          <div className={alertClasses.header}>
            {icon && Icon != null && <Icon className={alertClasses.icon} />}
            <div className={alertClasses.title}>
              <span>{title}</span>
            </div>
            {close === true && (
              <Button
                intent={intent}
                variant="filled"
                aria-label="Close"
                className={alertClasses.close}
                type="button"
                onClick={handleOnClose}
                {...rest}
              >
                <CloseIcon height="12px" width="12px" />
              </Button>
            )}
          </div>
          <div className={alertClasses.content}>{children}</div>
        </div>
      ) : (
        <>
          {icon && Icon != null && <Icon className={alertClasses.icon} />}
          <div className={alertClasses.content}>{children}</div>
          {close === true && (
            <Button
              intent={intent}
              variant="filled"
              aria-label="Close"
              className={alertClasses.close}
              type="button"
              onClick={handleOnClose}
              {...rest}
            >
              <CloseIcon height="12px" width="12px" />
            </Button>
          )}
        </>
      )}
    </div>
  )
}
