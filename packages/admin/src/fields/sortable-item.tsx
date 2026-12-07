/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
} from 'react'

import type { BlockLabelErrorCode } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import { ChevronDownIcon, GripperVerticalIcon, useSortable } from '@byline/ui/react'
import cx from 'clsx'

import { useEditorViewState } from '../forms/view-state/editor-view-state-context'
import { targetMarker, viewportPlacement } from '../forms/view-state/target-markers'
import { translateValidationError } from '../lib/translate-validation-error'
import { DraggableContextMenu } from './draggable-context-menu'
import styles from './sortable-item.module.css'

// ---------------------------------------------------------------------------
// Item chrome for repeating-structure entries (array items, block instances):
// a header carrying the label, the add-below/remove context menu, and a
// collapse toggle, above the item's rendered fields.
//
// Two variants share the frame:
//   - `SortableItem` — adds the dnd-kit grip (drag handle). Must render
//     inside a `DraggableSortable` (it calls `useSortable`).
//   - `StaticItem`  — no grip, no dnd hook. For contexts where drag is
//     disabled but structural editing (add/remove/collapse) must remain,
//     e.g. arrays nested inside another array's items.
//
// They are separate components (not a boolean prop on one component)
// because `useSortable` is a hook — it cannot be called conditionally, and
// it throws outside a DndContext.
// ---------------------------------------------------------------------------

/**
 * Optional header extras for items that carry an editable label. Blocks pass
 * them; array items pass none and render as before.
 */
export interface ItemLabelProps {
  /** Muted text after the label, e.g. the block type beside an editor's label. */
  secondaryLabel?: ReactNode
  /** A message shown under the header, e.g. a validation error from a save. */
  labelError?: string
  /** The text the rename input starts with. */
  renameValue?: string
  /**
   * Commit a rename. Returns a validation code when the input is refused, in
   * which case the input stays open with the editor's text. Providing this
   * adds "Rename" to the item's menu.
   */
  onRename?: (input: string) => BlockLabelErrorCode | undefined
  /** Called when a rename closes, whether it was committed or cancelled. */
  onRenameEnd?: () => void
}

interface ItemFrameProps extends ItemLabelProps {
  /**
   * Item instance path; keys the collapsed state in the per-visit view-state
   * store. Optional for external callers of the public export: without it the
   * collapsed state is local only and the store is never read or written.
   */
  itemPath?: string
  label: ReactNode
  children: ReactNode
  onAddBelow?: () => void
  onRemove?: () => void
  /** Drag handle slot — rendered leading the header when provided. */
  grip?: ReactNode
  rootRef?: Ref<HTMLDivElement>
  style?: CSSProperties
  dragging?: boolean
  /** Extra root class, e.g. the static variant marker. */
  rootClassName?: string
}

const ItemFrame = ({
  itemPath,
  label,
  children,
  onAddBelow,
  onRemove,
  grip,
  rootRef,
  style,
  dragging = false,
  rootClassName,
  secondaryLabel,
  labelError,
  renameValue,
  onRename,
  onRenameEnd,
}: ItemFrameProps) => {
  const { t } = useTranslation('byline-admin')
  const [draft, setDraft] = useState<string | null>(null)
  const [renameError, setRenameError] = useState<BlockLabelErrorCode | undefined>()
  const inputRef = useRef<HTMLInputElement>(null)
  const renaming = draft !== null

  // The menu that starts a rename returns focus to its trigger as it closes,
  // so the input takes focus after that has happened rather than on mount.
  useEffect(() => {
    if (!renaming) return
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [renaming])

  const closeRename = () => {
    setDraft(null)
    setRenameError(undefined)
    onRenameEnd?.()
  }
  // Enter and blur both commit. Closing unmounts the input, and `draft` is
  // null from then on, so a blur that follows Enter finds nothing to commit.
  const commitRename = () => {
    if (draft === null || !onRename) return
    const code = onRename(draft)
    if (code) setRenameError(code)
    else closeRename()
  }
  const onRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Keys typed into the label must not reach the sortable or the form.
    event.stopPropagation()
    // While an input method editor is composing, Enter accepts a candidate
    // and Escape dismisses one; neither is addressed to the rename. Some
    // browsers report the key that ends a composition only as keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      commitRename()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeRename()
    }
  }
  const errorText = renaming ? (translateValidationError(t, renameError) ?? labelError) : labelError
  const viewState = useEditorViewState()
  // Seeded once from the per-visit store. Local state stays authoritative so
  // positional (untrusted) items, which the store ignores, still toggle.
  const store = viewState && itemPath ? viewState : null
  const [collapsed, setCollapsed] = useState(() =>
    itemPath ? (store?.isCollapsed(itemPath) ?? false) : false
  )

  const toggleCollapsed = (event: MouseEvent<HTMLButtonElement>) => {
    const next = !collapsed
    setCollapsed(next)
    if (store && itemPath) {
      store.setCollapsed(itemPath, next)
      store.setTarget({
        path: itemPath,
        role: 'toggle',
        ...viewportPlacement(event.currentTarget.getBoundingClientRect()),
      })
    }
  }

  return (
    <div
      ref={rootRef}
      style={style}
      className={cx(
        'byline-sortable',
        styles.root,
        rootClassName,
        dragging && ['byline-sortable-dragging', styles.dragging],
        collapsed && ['byline-sortable-collapsed', styles.collapsed]
      )}
    >
      <div
        className={cx(
          'byline-sortable-header',
          styles.header,
          !collapsed && ['byline-sortable-header-expanded', styles['header-expanded']]
        )}
      >
        {grip}
        <div className={cx('byline-sortable-label', styles.label)}>
          {renaming ? (
            <input
              ref={inputRef}
              type="text"
              className={cx('byline-sortable-label-input', styles['label-input'])}
              value={draft}
              placeholder={t('fields.blocks.labelPlaceholder')}
              aria-label={t('fields.blocks.labelInputAriaLabel')}
              aria-invalid={errorText ? true : undefined}
              // No `maxLength`: the limit applies after trimming, so the DOM
              // attribute would cut a valid label pasted with spaces around it.
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onRenameKeyDown}
              onBlur={commitRename}
              onPointerDown={(event) => event.stopPropagation()}
            />
          ) : (
            <>
              <span className={cx('byline-sortable-label-text', styles['label-text'])}>
                {label}
              </span>
              {secondaryLabel != null && (
                <span className={cx('byline-sortable-label-secondary', styles['label-secondary'])}>
                  {secondaryLabel}
                </span>
              )}
            </>
          )}
        </div>
        <DraggableContextMenu
          itemPath={itemPath}
          onAddBelow={onAddBelow}
          onRemove={onRemove}
          onRename={onRename ? () => setDraft(renameValue ?? '') : undefined}
        />
        <button
          type="button"
          className={cx('byline-sortable-toggle', styles.toggle)}
          onClick={toggleCollapsed}
          {...(itemPath ? targetMarker(itemPath, 'toggle') : {})}
          aria-label={
            collapsed
              ? t('fields.sortable.expandAriaLabel')
              : t('fields.sortable.collapseAriaLabel')
          }
        >
          <ChevronDownIcon
            className={cx(
              'byline-sortable-toggle-icon',
              styles['toggle-icon'],
              collapsed && ['byline-sortable-toggle-icon-rotated', styles['toggle-icon-rotated']]
            )}
          />
        </button>
      </div>
      {/* On its own line: the header keeps the label on one line and clips
          what does not fit, which would hide a message placed beside it. */}
      {errorText && (
        <p role="alert" className={cx('byline-sortable-label-error', styles['label-error'])}>
          {errorText}
        </p>
      )}
      <div
        className={cx(
          'byline-sortable-content',
          styles.content,
          collapsed && ['byline-sortable-content-hidden', styles['content-hidden']]
        )}
      >
        {children}
      </div>
    </div>
  )
}

export const SortableItem = ({
  id,
  itemPath,
  label,
  children,
  onAddBelow,
  onRemove,
  ...labelProps
}: {
  id: string
  itemPath?: string
  label: ReactNode
  children: ReactNode
  onAddBelow?: () => void
  onRemove?: () => void
} & ItemLabelProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    transition: {
      duration: 250,
      easing: 'cubic-bezier(0, 0.2, 0.2, 1)',
    },
  })

  const style = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    transition,
    zIndex: isDragging ? 10 : 'auto',
  }

  return (
    <ItemFrame
      itemPath={itemPath}
      label={label}
      onAddBelow={onAddBelow}
      onRemove={onRemove}
      {...labelProps}
      rootRef={setNodeRef}
      style={style}
      dragging={isDragging}
      grip={
        <button
          type="button"
          className={cx('byline-sortable-grip', styles.grip)}
          {...attributes}
          {...listeners}
          {...(itemPath ? targetMarker(itemPath, 'grip') : {})}
        >
          <GripperVerticalIcon className={cx('byline-sortable-grip-icon', styles['grip-icon'])} />
        </button>
      }
    >
      {children}
    </ItemFrame>
  )
}

export const StaticItem = ({
  itemPath,
  label,
  children,
  onAddBelow,
  onRemove,
  ...labelProps
}: {
  itemPath?: string
  label: ReactNode
  children: ReactNode
  onAddBelow?: () => void
  onRemove?: () => void
} & ItemLabelProps) => (
  <ItemFrame
    itemPath={itemPath}
    label={label}
    onAddBelow={onAddBelow}
    onRemove={onRemove}
    {...labelProps}
    rootClassName="byline-sortable-static"
  >
    {children}
  </ItemFrame>
)
