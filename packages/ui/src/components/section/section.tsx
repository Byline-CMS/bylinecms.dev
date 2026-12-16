import type React from 'react'

import cx from 'clsx'

import { sectionClasses } from './section.classes.js'

type SectionIntrinsicProps = React.JSX.IntrinsicElements['section']
export interface SectionProps extends SectionIntrinsicProps {}

export const Section = function Section({
  ref,
  className,
  children,
  ...rest
}: SectionProps & {
  ref?: React.RefObject<HTMLElement>
}): React.JSX.Element {
  return (
    <section className={cx(sectionClasses.root, className)} ref={ref} {...rest}>
      {children}
    </section>
  )
}
