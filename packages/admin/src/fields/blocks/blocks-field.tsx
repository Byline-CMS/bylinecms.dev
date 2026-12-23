/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { type ComponentProps, Fragment, useEffect, useMemo, useState } from 'react'

import type {
  BlockAdminConfig,
  BlockLabelErrorCode,
  BlocksField as BlocksFieldType,
  Field,
  GroupField as GroupFieldType,
} from '@byline/core'
import { getAdminConfig } from '@byline/core'
import { useTranslation } from '@byline/i18n/react'
import {
  Card,
  CloseIcon,
  DraggableSortable,
  ErrorText,
  IconButton,
  Modal,
  moveItem,
  PlusIcon,
  WarningIcon,
} from '@byline/ui/react'
import cx from 'clsx'

import { defaultScalarForField } from '../../fields/field-helpers'
import { GroupField } from '../../fields/group/group-field'
import { SortableItem, StaticItem } from '../../fields/sortable-item'
import { useFieldError, useFormContext } from '../../forms/form-context'
import { useScopedDomId } from '../../forms/form-dom-scope'
import { hasExistingIdTargets } from '../../forms/nested-path'
import { moveRepeatingItems, repeatingItemId, repeatingItemPath } from '../../forms/repeating-items'
import { useUnavailableBlocks } from '../../forms/unavailable-blocks'
import {
  addedItemTarget,
  movedItemTarget,
  removedItemTarget,
} from '../../forms/view-state/structural-targets'
import { targetMarker, useRecordTarget } from '../../forms/view-state/target-markers'
import { translateValidationError } from '../../lib/translate-validation-error'
import { isBlockLabelError, renameBlock } from './block-label'
import styles from './blocks-field.module.css'

/**
 * One block's frame. A component of its own because it subscribes to the
 * error on the block's item path, which is where a save reports a problem
 * with the block itself, such as an over-long label.
 */
const BlockItem = ({
  readOnly,
  ...props
}: ComponentProps<typeof SortableItem> & { itemPath: string; readOnly: boolean }) => {
  const { t } = useTranslation('byline-admin')
  const { clearFieldError, setDraftError } = useFormContext()
  const { itemPath, onRename } = props
  const itemError = useFieldError(itemPath) ?? undefined
  const labelError = translateValidationError(t, itemError)
  const Item = readOnly ? StaticItem : SortableItem

  // A refused rename leaves text in the input that the form store has never
  // seen. Recording it as a draft error makes a save refuse instead of
  // submitting the previous label and discarding what the editor typed.
  // Settling the rename withdraws it, along with any label error a save
  // reported; an unrelated error on the block stays.
  const settleRename = () => {
    setDraftError(itemPath, null)
    if (isBlockLabelError(itemError)) clearFieldError(itemPath)
  }
  const handleRename = onRename
    ? (input: string) => {
        const code = onRename(input)
        if (code) setDraftError(itemPath, code)
        else settleRename()
        return code
      }
    : undefined
  // A block removed mid-rename takes its input with it.
  useEffect(() => () => setDraftError(itemPath, null), [itemPath, setDraftError])

  return (
    <Item {...props} labelError={labelError} onRename={handleRename} onRenameEnd={settleRename} />
  )
}

// ---------------------------------------------------------------------------
// BlocksField — renders `type: 'blocks'` fields. Children are heterogeneous
// group fields selected via a modal picker. Supports D&D.
// ---------------------------------------------------------------------------

export const BlocksField = ({
  field,
  defaultValue,
  path,
  contentLocale,
}: {
  field: BlocksFieldType
  defaultValue: any
  path: string
  /**
   * Active content locale, forwarded to each block item's fields so
   * localized widgets nested inside a block (e.g. a `localized` richText)
   * can render their locale badge.
   */
  contentLocale?: string
}) => {
  const { appendPatch, getFieldValue, getFieldValues, removePendingUploadsUnder, setFieldStore } =
    useFormContext()
  const { t } = useTranslation('byline-admin')
  const unavailableBlocks = useUnavailableBlocks(path)
  const fieldError = useFieldError(path)
  const htmlId = useScopedDomId(path)
  const [items, setItems] = useState<{ id: string; data: any }[]>([])
  const recordTarget = useRecordTarget()
  const [showAddBlockModal, setShowAddBlockModal] = useState(false)
  const [pendingInsertIndex, setPendingInsertIndex] = useState<number | null>(null)

  const availableBlocks = useMemo(() => field.blocks ?? [], [field.blocks])

  // Site-wide per-block admin config (`AdminConfig.blockAdmin`), resolved by
  // blockType. Registry-based on purpose: blocks are cross-collection units,
  // so their admin config applies wherever the block renders — no threading
  // from the collection admin config is needed (mirrors how FieldRenderer
  // resolves the global richText editor from admin config).
  const blockAdminByType = useMemo(() => {
    const map = new Map<string, BlockAdminConfig>()
    for (const entry of getAdminConfig().blockAdmin ?? []) {
      map.set(entry.blockType, entry)
    }
    return map
  }, [])
  const [selectedBlockName, setSelectedBlockName] = useState<string>(
    () => availableBlocks[0]?.blockType ?? ''
  )

  useEffect(() => {
    if (
      selectedBlockName == null ||
      !availableBlocks.some((b) => b.blockType === selectedBlockName)
    ) {
      setSelectedBlockName(availableBlocks[0]?.blockType ?? '')
    }
  }, [availableBlocks, selectedBlockName])

  useEffect(() => {
    // Prefer the live form-store value over `defaultValue` when seeding the
    // rendered list. The store lives in FormProvider — above the tab layout —
    // so it survives this field unmounting/remounting as the editor switches
    // tabs; `defaultValue` is only the initial seed and is empty in create
    // mode. Re-seeding from `defaultValue` on remount would drop blocks the
    // editor had already added on an earlier visit to this tab.
    const storeValue = getFieldValue(path)
    const source = Array.isArray(storeValue) ? storeValue : defaultValue
    if (Array.isArray(source)) {
      setItems(
        source.map((item: any) => ({
          id:
            item && typeof item === 'object' && '_id' in item
              ? String((item as { _id: string })._id)
              : crypto.randomUUID(),
          data: item,
        }))
      )
    } else {
      setItems([])
    }
  }, [defaultValue, getFieldValue, path])

  const handleDragEnd = ({
    moveFromIndex,
    moveToIndex,
  }: {
    moveFromIndex: number
    moveToIndex: number
  }) => {
    if (field.readOnly) return
    const currentArray = (getFieldValue(path) ?? defaultValue) as any[]
    if (!Array.isArray(currentArray)) return

    const move = moveRepeatingItems(currentArray, moveFromIndex, moveToIndex)
    if (move == null) return

    setItems((prev) => moveItem(prev, move.fromIndex, move.toIndex))
    setFieldStore(path, move.items)
    const moved = movedItemTarget(path, currentArray[move.fromIndex], move.toIndex)
    recordTarget(moved.path, moved.role)
    appendPatch({
      kind: 'array.move',
      path,
      itemId: move.itemId,
      toIndex: move.toIndex,
    })
  }

  const handleAddItem = async (forcedVariantName?: string, atIndex?: number) => {
    if (field.readOnly) return
    setShowAddBlockModal(false)
    setPendingInsertIndex(null)

    const variant =
      (forcedVariantName != null
        ? availableBlocks.find((v) => v.blockType === forcedVariantName)
        : undefined) ?? availableBlocks[0]

    if (!variant) return

    const compositeFields = (variant.fields ?? []) as Field[]

    const newId = crypto.randomUUID()
    const newItem: Record<string, any> = {
      _id: newId,
      _type: variant.blockType,
    }
    for (const f of compositeFields) {
      newItem[f.name] = await defaultScalarForField(f, getFieldValues)
    }

    if (!hasExistingIdTargets(getFieldValues(), path)) return

    const currentArray = (getFieldValue(path) ?? defaultValue) as any[]
    const insertAt = atIndex != null ? atIndex : currentArray ? currentArray.length : 0

    const newItemWrapper = { id: newId, data: newItem }
    setItems((prev) => {
      const next = [...prev]
      next.splice(insertAt, 0, newItemWrapper)
      return next
    })

    appendPatch({
      kind: 'array.insert',
      path: path,
      index: insertAt,
      item: newItem,
    })

    const newArrayValue = currentArray ? [...currentArray] : []
    newArrayValue.splice(insertAt, 0, newItem)
    setFieldStore(path, newArrayValue)
    const added = addedItemTarget(repeatingItemPath(path, newItem, insertAt), compositeFields)
    recordTarget(added.path, added.role)
  }

  const handleRemoveItem = (index: number) => {
    if (field.readOnly) return
    const currentArray = (getFieldValue(path) ?? defaultValue) as any[]
    if (!Array.isArray(currentArray) || index < 0 || index >= currentArray.length) return

    const item = currentArray[index]
    const itemPath = repeatingItemPath(path, item, index)
    const itemId = repeatingItemId(item) ?? String(index)

    setItems((prev) => prev.filter((_, i) => i !== index))
    removePendingUploadsUnder(itemPath)

    appendPatch({
      kind: 'array.remove',
      path: path,
      itemId,
    })

    const newArrayValue = [...currentArray]
    newArrayValue.splice(index, 1)
    setFieldStore(path, newArrayValue)
    const next = removedItemTarget(path, currentArray, index)
    recordTarget(next.path, next.role)
  }

  /**
   * Commit a rename from a block's header. The item is read from the form
   * store, not from this widget's render-time snapshot, so an unsaved edit to
   * one of the block's fields is kept. The store is written before the patch
   * is appended: appending notifies listeners, which then read the new label.
   */
  const handleRename = (blockId: string, input: string): BlockLabelErrorCode | undefined => {
    if (field.readOnly) return undefined
    const currentArray = (getFieldValue(path) ?? defaultValue) as any[]
    if (!Array.isArray(currentArray)) return undefined
    const index = currentArray.findIndex((item) => item?._id === blockId)
    if (index === -1) return undefined

    const outcome = renameBlock(path, currentArray[index], input)
    if (outcome.kind === 'invalid') return outcome.code
    if (outcome.kind === 'unchanged') return undefined

    const next = [...currentArray]
    next[index] = outcome.item
    setItems((prev) =>
      prev.map((wrapper) => (wrapper.id === blockId ? { ...wrapper, data: outcome.item } : wrapper))
    )
    setFieldStore(path, next)
    appendPatch(outcome.patch)
    return undefined
  }

  const handleInsertBelow = (index: number, forcedVariantName?: string) => {
    if (availableBlocks.length > 1 && forcedVariantName == null) {
      setPendingInsertIndex(index + 1)
      setShowAddBlockModal(true)
    } else {
      void handleAddItem(forcedVariantName, index + 1)
    }
  }

  const renderItem = (itemWrapper: { id: string; data: any }, index: number) => {
    const item = itemWrapper.data
    const arrayElementPath = repeatingItemPath(path, item, index)

    if (!item || typeof item !== 'object' || typeof item._type !== 'string') return null

    const subField = field.blocks?.find((b) => b.blockType === item._type)
    if (subField == null) return null

    // Extract field data (everything except _id, _type and the editorial _label)
    const { _id, _type, _label, ...fieldData } = item
    const typeLabel = subField.label ?? _type
    const editorLabel = typeof _label === 'string' && _label.trim() !== '' ? _label : undefined
    const renamable = !field.readOnly && typeof _id === 'string'

    // Render the block's children directly with arrayElementPath as the
    // path (not basePath).  FieldRenderer would append the group name
    // (e.g. "richTextBlock") producing paths like
    // "content[id=...].richTextBlock.constrainedWidth", but the flat block
    // shape stores fields directly on the item so the correct path is
    // "content[id=...].constrainedWidth".
    const body = (
      <GroupField
        key={subField.blockType}
        field={
          {
            type: 'group',
            name: subField.blockType,
            fields: subField.fields,
            readOnly: field.readOnly,
            label: undefined,
          } as GroupFieldType
        }
        defaultValue={fieldData}
        path={arrayElementPath}
        // Arrays directly inside a block are fully sortable: each
        // DraggableSortable is an independent DndContext and drag listeners
        // are grip-scoped, so the inner array's drags can't leak into the
        // block-level context (and vice versa).
        disableSorting={false}
        contentLocale={contentLocale}
        fieldAdmin={blockAdminByType.get(item._type)?.fields}
      />
    )

    return (
      <BlockItem
        key={itemWrapper.id}
        id={itemWrapper.id}
        readOnly={field.readOnly === true}
        itemPath={arrayElementPath}
        // With an editor's label, the block type follows it in muted text.
        label={editorLabel ?? typeLabel}
        secondaryLabel={editorLabel === undefined ? undefined : typeLabel}
        renameValue={editorLabel ?? ''}
        onRename={renamable ? (input) => handleRename(_id, input) : undefined}
        onAddBelow={field.readOnly ? undefined : () => handleInsertBelow(index)}
        onRemove={field.readOnly ? undefined : () => handleRemoveItem(index)}
      >
        {body}
      </BlockItem>
    )
  }

  return (
    <div className={`byline-field-blocks ${field.name}`} {...targetMarker(path, 'field')}>
      {field.label && (
        <h3 className={cx('byline-field-blocks-title', styles.title)}>{field.label}</h3>
      )}
      <DraggableSortable
        ids={items.map((i) => i.id)}
        onDragEnd={handleDragEnd}
        className={cx('byline-field-blocks-stack', styles.stack)}
      >
        {Array.from({ length: items.length + 1 }, (_, index) => (
          <Fragment key={items[index]?.id ?? 'end'}>
            {unavailableBlocks.map((issue, removedBefore) =>
              Math.min(issue.storedIndex - removedBefore, items.length) === index ? (
                <div
                  key={`${issue.storedIndex}-${issue.blockType}`}
                  role="note"
                  className={cx('byline-field-blocks-unavailable', styles.unavailable)}
                >
                  <WarningIcon width="24px" height="24px" />
                  <div>
                    <strong>
                      {t('fields.blocks.unavailableTitle', { blockType: issue.blockType })}
                    </strong>
                    <p>{t('fields.blocks.unavailableBody')}</p>
                  </div>
                </div>
              ) : null
            )}
            {index < items.length && renderItem(items[index]!, index)}
          </Fragment>
        ))}
        <div className={cx('byline-field-blocks-add-row', styles['add-row'])}>
          <IconButton
            onClick={() => {
              setPendingInsertIndex(null)
              setShowAddBlockModal(true)
            }}
            disabled={field.readOnly || !selectedBlockName}
            aria-label={t('fields.blocks.addBlockAriaLabel')}
            {...targetMarker(path, 'action:add')}
            variant="outlined"
          >
            <PlusIcon />
          </IconButton>
          {/* Text-styled button so the label is clickable too. Removed from
              the tab order (tabIndex -1) — the IconButton is the single
              keyboard/screen-reader control for this action. */}
          <button
            type="button"
            tabIndex={-1}
            disabled={field.readOnly || !selectedBlockName}
            onClick={() => {
              setPendingInsertIndex(null)
              setShowAddBlockModal(true)
            }}
            className={cx('byline-field-blocks-add-label', styles['add-label'])}
          >
            {t('fields.blocks.addBlock')}
          </button>
        </div>
      </DraggableSortable>
      <Modal
        isOpen={showAddBlockModal}
        closeOnOverlayClick={true}
        onDismiss={() => {
          setShowAddBlockModal(false)
          setPendingInsertIndex(null)
        }}
      >
        <Modal.Container style={{ maxWidth: '700px' }}>
          <Modal.Header className={cx('byline-field-blocks-modal-head', styles['modal-head'])}>
            <h3 className={cx('byline-field-blocks-modal-title', styles['modal-title'])}>
              {t('fields.blocks.modalTitle')}
            </h3>
            <IconButton
              aria-label={t('common.actions.close')}
              size="xs"
              onClick={() => {
                setShowAddBlockModal(false)
                setPendingInsertIndex(null)
              }}
            >
              <CloseIcon width="16px" height="16px" svgClassName="white-icon" />
            </IconButton>
          </Modal.Header>
          <Modal.Content className={cx('byline-field-blocks-card-cursor', styles['modal-content'])}>
            <div className={cx('byline-field-blocks-grid', styles.grid)}>
              {availableBlocks.map((b, index) => (
                <Card
                  key={b.blockType}
                  hover
                  // The card is the control: give it a role, a tab stop and the
                  // keys a button answers to, so the picker works without a mouse.
                  role="button"
                  tabIndex={0}
                  onClick={() => void handleAddItem(b.blockType, pendingInsertIndex ?? undefined)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    void handleAddItem(b.blockType, pendingInsertIndex ?? undefined)
                  }}
                  className={cx('byline-field-blocks-card', styles.card)}
                >
                  <Card.Header>
                    <div className={cx('byline-field-blocks-card-head', styles['card-head'])}>
                      <Card.Title
                        className={cx('byline-field-blocks-card-title', styles['card-title'])}
                      >
                        {b.label ?? b.blockType}
                      </Card.Title>
                      <span className={cx('byline-field-blocks-card-index', styles['card-index'])}>
                        {index + 1}
                      </span>
                    </div>
                    <code className={cx('byline-field-blocks-card-code', styles['card-code'])}>
                      {b.blockType}
                    </code>
                  </Card.Header>
                  <Card.Content>
                    <p className={cx('byline-field-blocks-card-body', styles['card-body'])}>
                      {b.helpText ?? b.label ?? b.blockType}
                    </p>
                  </Card.Content>
                </Card>
              ))}
            </div>
          </Modal.Content>
        </Modal.Container>
      </Modal>
      {fieldError && <ErrorText id={`${htmlId}-error`} text={fieldError} />}
    </div>
  )
}
