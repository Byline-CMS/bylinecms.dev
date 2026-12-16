'use client'

import cx from 'clsx'

import { Button } from './button'
import { buttonStyles as styles } from './button.classes.js'
import type { ButtonProps } from './button.js'

type IconButtonProps = ButtonProps & {
  square?: boolean
  round?: boolean
}

export const IconButton = ({
  square = false,
  round = true,
  variant,
  size = 'sm',
  intent,
  className,
  children,
  ...rest
}: IconButtonProps) => {
  return (
    <Button
      variant={variant}
      size={size}
      intent={intent}
      className={cx(
        'icon-button',
        variant,
        size,
        intent,
        { 'byline-button-square': square, [styles.square]: square },
        { 'byline-button-round': !square && round, [styles.round]: !square && round },
        className
      )}
      {...rest}
    >
      {children}
    </Button>
  )
}
