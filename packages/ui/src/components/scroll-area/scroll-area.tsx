import type React from 'react'

import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area'
import cx from 'clsx'

import { scrollAreaClasses } from './scroll-area.classes.js'

interface ScrollAreaProps extends React.ComponentProps<typeof ScrollAreaPrimitive.Root> {}

export const ScrollArea = ({ children, style, className }: ScrollAreaProps) => (
  <ScrollAreaPrimitive.Root style={style} className={cx(scrollAreaClasses.root, className)}>
    <ScrollAreaPrimitive.Viewport className={scrollAreaClasses.viewport}>
      <ScrollAreaPrimitive.Content>{children}</ScrollAreaPrimitive.Content>
    </ScrollAreaPrimitive.Viewport>
    <ScrollAreaPrimitive.Scrollbar className={scrollAreaClasses.scrollbar} orientation="vertical">
      <ScrollAreaPrimitive.Thumb className={scrollAreaClasses.thumb} />
    </ScrollAreaPrimitive.Scrollbar>
    <ScrollAreaPrimitive.Scrollbar className={scrollAreaClasses.scrollbar} orientation="horizontal">
      <ScrollAreaPrimitive.Thumb className={scrollAreaClasses.thumb} />
    </ScrollAreaPrimitive.Scrollbar>
    <ScrollAreaPrimitive.Corner className={scrollAreaClasses.corner} />
  </ScrollAreaPrimitive.Root>
)
