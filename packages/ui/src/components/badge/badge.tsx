import { useRender } from '@base-ui/react/use-render'
import cx from 'clsx'

import { badgeClasses } from './badge.classes.js'
import type { Intent } from '../@types/shared'

export type BadgeProps = useRender.ComponentProps<'div'> & {
  children: React.ReactNode
  intent?: Intent
  className?: string
  ref?: React.Ref<HTMLDivElement>
}

export const Badge = ({
  className,
  intent = 'primary',
  children,
  render,
  ref,
  ...rest
}: BadgeProps): React.JSX.Element => {
  const element = useRender({
    defaultTagName: 'div',
    render,
    ref,
    props: {
      ...rest,
      className: cx(badgeClasses({ intent }), className),
      children,
    },
  })

  return element
}

Badge.displayName = 'Badge'
