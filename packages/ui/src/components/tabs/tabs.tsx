'use client'

import type * as React from 'react'

import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import cx from 'clsx'

import { tabsClasses } from './tabs.classes.js'

const Tabs = ({
  ref,
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root> & {
  ref?: React.RefObject<HTMLDivElement>
}) => <TabsPrimitive.Root ref={ref} className={cx(tabsClasses.root, className)} {...props} />
Tabs.displayName = 'Tabs'

const TabsList = ({
  ref,
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  ref?: React.RefObject<HTMLDivElement>
}) => <TabsPrimitive.List ref={ref} className={cx(tabsClasses.list, className)} {...props} />
TabsList.displayName = 'TabsList'

const TabsTrigger = ({
  ref,
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tab> & {
  ref?: React.RefObject<HTMLButtonElement>
}) => <TabsPrimitive.Tab ref={ref} className={cx(tabsClasses.trigger, className)} {...props} />
TabsTrigger.displayName = 'TabsTrigger'

const TabsContent = ({
  ref,
  className,
  keepMounted = true,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Panel> & {
  ref?: React.RefObject<HTMLDivElement>
}) => (
  <TabsPrimitive.Panel
    ref={ref}
    keepMounted={keepMounted}
    className={cx(tabsClasses.content, className)}
    {...props}
  />
)
TabsContent.displayName = 'TabsContent'

Tabs.List = TabsList
Tabs.Trigger = TabsTrigger
Tabs.Content = TabsContent

export { Tabs }
