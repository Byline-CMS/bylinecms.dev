'use client'

import type React from 'react'

import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar'

import { avatarClasses } from './avatar.classes.js'

export interface AvatarProps {
  /** Shown when there is no `src`, or while the image loads or if it fails. */
  initials: string
  /** Image URL. When omitted, no request is made and the initials show at once. */
  src?: string
  /** Text alternative for the image. Defaults to `initials`. */
  alt?: string
}

export const Avatar = ({ initials, src, alt = initials }: AvatarProps): React.JSX.Element => {
  return (
    <AvatarPrimitive.Root className={avatarClasses.root}>
      {src ? <AvatarPrimitive.Image src={src} alt={alt} className={avatarClasses.image} /> : null}
      <AvatarPrimitive.Fallback className={avatarClasses.fallback} delay={src ? 600 : 0}>
        <span className={avatarClasses.text}>{initials}</span>
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
