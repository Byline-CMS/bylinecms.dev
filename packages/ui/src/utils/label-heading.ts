import * as React from 'react'

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

/**
 * Give a dialog's heading the id that the dialog points `aria-labelledby` at.
 *
 * The heading is found rather than declared, so no caller has to change: every
 * header in the admin is written as a heading element optionally followed by a
 * close button. Only the first heading is labelled, and only direct children
 * are searched — a header deep enough to hide its heading is better served by
 * the dialog's explicit `ariaLabel`.
 *
 * The header owns the heading's `id` for this reason; an id set by a caller is
 * replaced, because the dialog's name depends on this one resolving.
 */
export function labelHeading(children: React.ReactNode, headingId: string): React.ReactNode {
  let labelled = false
  return React.Children.map(children, (child) => {
    if (labelled || !React.isValidElement(child)) return child
    if (typeof child.type !== 'string' || !HEADING_TAGS.has(child.type)) return child
    labelled = true
    return React.cloneElement(child as React.ReactElement<{ id?: string }>, { id: headingId })
  })
}
