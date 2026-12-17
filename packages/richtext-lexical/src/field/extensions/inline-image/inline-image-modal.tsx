'use client'

/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type * as React from 'react'
import { useMemo, useState } from 'react'

import { RelationPicker } from '@byline/admin/react'
import type { MultiCollectionDefinition, StoredFileValue } from '@byline/core'
import { getAdminConfig, getCollectionDefinition, isSingleton } from '@byline/core'
import {
  Button,
  Checkbox,
  CloseIcon,
  ErrorText,
  IconButton,
  Input,
  Label,
  Modal,
  RadioGroup,
  RadioGroupItem,
  Tabs,
} from '@byline/ui/react'

import { useModalFormState } from '../../shared/useModalFormState'
import { LinkTargetFields } from '../link/link-target-fields'
import {
  fromLinkAttributes,
  type LinkTargetState,
  toLinkAttributes,
  validateLinkTarget,
} from '../link/link-target-state'
import { isAltTextValid, positionOptions } from './fields'
import { deriveImageSizes, getPreferredSize } from './utils'
import type { DocumentRelation } from '../../nodes/document-relation'
import type { Position } from './node-types'
import type { InlineImageData, InlineImageModalProps } from './types'

import './inline-image-modal.css'

interface FormState {
  documentRelation: DocumentRelation | null
  altText: string
  position: Position
  showCaption: boolean
  /** Optional click-through target — see `../link/link-target-state.ts`. */
  target: LinkTargetState
}

/**
 * Unlike a link node, an inline image is perfectly valid with no click
 * target, so the shared sub-form runs with `allowNone` and `toLinkAttributes`
 * is allowed to return undefined.
 */
const LINK_TARGET_OPTIONS = { allowNone: true } as const

function emptyState(linkable: MultiCollectionDefinition[]): FormState {
  return {
    documentRelation: null,
    altText: '',
    position: 'full',
    showCaption: false,
    target: fromLinkAttributes(undefined, linkable, LINK_TARGET_OPTIONS),
  }
}

function fromInlineImageData(
  data: InlineImageData | undefined,
  linkable: MultiCollectionDefinition[]
): FormState {
  if (!data) return emptyState(linkable)
  return {
    documentRelation: data.documentRelation ?? null,
    altText: data.altText ?? '',
    position: data.position ?? 'full',
    showCaption: data.showCaption ?? false,
    target: fromLinkAttributes(data.link, linkable, LINK_TARGET_OPTIONS),
  }
}

/**
 * Human-readable label fields a media/document collection might use, in
 * priority order. Used only to *seed* the alt-text field when the picked
 * record has no explicit `altText`. Intentionally excludes filenames — a
 * label like `IMG_2024.jpg` makes poor alt text. The user can always edit.
 */
const LABEL_FIELD_KEYS = ['title', 'name', 'subject', 'label'] as const

function deriveLabel(fields: Record<string, any>): string | undefined {
  for (const key of LABEL_FIELD_KEYS) {
    const value = fields[key]
    if (typeof value === 'string' && value.trim().length > 0) return value
  }
  return undefined
}

/**
 * Extra fields the relation picker must load (beyond its display columns)
 * so `handlePickerSelect` can seed the alt-text field: the media's own
 * `altText`, then the human-readable label fallbacks. Module-level so the
 * reference is stable across renders (it feeds the picker's fetch effect).
 */
const PICKER_EXTRA_FIELDS: string[] = ['altText', ...LABEL_FIELD_KEYS]

export const InlineImageModal: React.FC<InlineImageModalProps> = ({
  isOpen,
  collection,
  data: dataFromProps,
  onSubmit,
  onClose,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [altError, setAltError] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  // Which tab is showing. Validation can move this: an error on a hidden
  // panel would otherwise be invisible, and the user would just see Save
  // do nothing.
  const [activeTab, setActiveTab] = useState<'image' | 'link'>('image')

  const linkable = useMemo<MultiCollectionDefinition[]>(
    () =>
      getAdminConfig().collections.filter(
        (collection): collection is MultiCollectionDefinition =>
          !isSingleton(collection) && collection.linksInEditor === true
      ),
    []
  )

  const [state, setState] = useModalFormState<FormState>(
    isOpen,
    () => fromInlineImageData(dataFromProps, linkable),
    () => {
      setAltError(null)
      setImageError(null)
      setLinkError(null)
      setActiveTab('image')
    }
  )

  const targetDefinition = getCollectionDefinition(collection)
  const targetDef: MultiCollectionDefinition | null =
    targetDefinition != null && !isSingleton(targetDefinition) ? targetDefinition : null

  // The image StoredFileValue lives inside the picked media doc's denormalised
  // `documentRelation.document.image` field — see `handlePickerSelect` below.
  const pickedImage: StoredFileValue | null = useMemo(() => {
    const img = state.documentRelation?.document?.image as StoredFileValue | undefined
    return img ?? null
  }, [state.documentRelation])

  const pickedThumbUrl: string | null = useMemo(() => {
    if (!pickedImage?.storageUrl) return null
    if (pickedImage.mimeType === 'image/svg+xml') return pickedImage.storageUrl
    const thumbVariant = pickedImage.variants?.find((v) => v.name === 'thumbnail')
    return thumbVariant?.storageUrl ?? pickedImage.storageUrl
  }, [pickedImage])

  const pickedTitle: string | null = useMemo(() => {
    const title = state.documentRelation?.document?.title
    return typeof title === 'string' && title.length > 0 ? title : null
  }, [state.documentRelation])

  const handlePickerSelect = (selection: {
    targetDocumentId: string
    targetCollectionId: string
    record?: Record<string, any>
  }) => {
    setPickerOpen(false)
    const fields = selection.record?.fields ?? {}
    const image = fields.image as StoredFileValue | undefined
    const title = typeof fields.title === 'string' ? fields.title : undefined
    // Treat a present-but-blank `altText` as absent so the title fallback
    // below still applies.
    const altTextFromMedia =
      typeof fields.altText === 'string' && fields.altText.trim().length > 0
        ? fields.altText
        : undefined
    const derivedLabel = deriveLabel(fields)
    const sizes = image ? deriveImageSizes(image) : []

    setState((s) => {
      const document: Record<string, any> = {}
      if (title) document.title = title
      if (altTextFromMedia) document.altText = altTextFromMedia
      if (image) document.image = image
      if (sizes.length > 0) document.sizes = sizes

      return {
        ...s,
        documentRelation: {
          targetDocumentId: selection.targetDocumentId,
          targetCollectionId: selection.targetCollectionId,
          targetCollectionPath: collection,
          document: Object.keys(document).length > 0 ? document : undefined,
        },
        // Pre-fill alt-text on first pick when the form's alt-text is still
        // empty: prefer the media's own `altText`, then fall back to a
        // human-readable label (title / name / subject / label). Editorial
        // wins over the source record once the user starts typing.
        altText: s.altText.length > 0 ? s.altText : (altTextFromMedia ?? derivedLabel ?? ''),
      }
    })
    setImageError(null)
  }

  const handleSave = () => {
    if (!state.documentRelation || !pickedImage) {
      setImageError('Pick an image')
      setActiveTab('image')
      return
    }
    if (!isAltTextValid(state.altText)) {
      setAltError('Alt text is required')
      setActiveTab('image')
      return
    }
    const linkProblem = validateLinkTarget(state.target)
    if (linkProblem != null) {
      setLinkError(linkProblem)
      setActiveTab('link')
      return
    }

    const preferred = getPreferredSize(state.position, pickedImage)
    // Always persist the full `documentRelation` envelope (`{ title,
    // altText, image, sizes }` embedded at picker-select time). The
    // server-side write-time walker refreshes this on save; the
    // editor reads it back to render the inline image without a
    // round-trip.
    const data: InlineImageData = {
      documentRelation: state.documentRelation,
      src: preferred?.url ?? pickedImage.storageUrl ?? '',
      altText: state.altText.trim(),
      position: state.position,
      width: preferred?.width,
      height: preferred?.height,
      showCaption: state.showCaption,
      // Always present, so `InlineImageNode.update()` sees the key and can
      // CLEAR an existing link when the editor chooses "No link".
      link: toLinkAttributes(state.target),
    }
    onSubmit(data)
    onClose()
  }

  if (!isOpen) return null

  return (
    <>
      <Modal isOpen={isOpen} onDismiss={onClose} closeOnOverlayClick={false}>
        <Modal.Container className="byline-lexical" style={{ maxWidth: '520px', width: '100%' }}>
          <Modal.Header className="flex items-center justify-between pt-4 mb-2">
            <h3 className="m-0 text-xl">Inline image</h3>
            <IconButton aria-label="Close" size="xs" onClick={onClose}>
              <CloseIcon width="15px" height="15px" svgClassName="white-icon" />
            </IconButton>
          </Modal.Header>
          <Modal.Content>
            {/*
              Two tabs rather than one long column. The link sub-form adds a
              collection select, a picker row and a checkbox, which together
              pushed the modal past the viewport on shorter screens. Tabs keep
              the dialog a fixed, predictable height.

              `Tabs.Content` keeps both panels mounted, so switching away and
              back does not discard a half-filled form — and `handleSave`
              switches `activeTab` to whichever panel holds a validation
              error, so Save never appears to do nothing.
            */}
            <Tabs
              className="inline-image-modal-tabs"
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as 'image' | 'link')}
            >
              <Tabs.List className="mb-4">
                <Tabs.Trigger value="image">Image</Tabs.Trigger>
                <Tabs.Trigger value="link">Link</Tabs.Trigger>
              </Tabs.List>

              <Tabs.Content value="image">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Image</span>
                    <div className="inline-image-modal-picker">
                      {pickedThumbUrl ? (
                        <img
                          src={pickedThumbUrl}
                          alt={pickedTitle ?? ''}
                          className="inline-image-modal-thumb"
                        />
                      ) : (
                        <div className="inline-image-modal-thumb-placeholder">—</div>
                      )}
                      <div className="inline-image-modal-picker-details">
                        {pickedTitle && (
                          <span className="inline-image-modal-title">{pickedTitle}</span>
                        )}
                        <Button
                          size="sm"
                          className="inline-image-modal-change-btn"
                          variant="outlined"
                          intent="noeffect"
                          type="button"
                          onClick={() => setPickerOpen(true)}
                        >
                          {state.documentRelation
                            ? 'Change image…'
                            : `Pick ${targetDef?.labels.singular ?? 'image'}…`}
                        </Button>
                      </div>
                    </div>
                    {imageError && <ErrorText id="image-error" text={imageError} />}
                  </div>

                  <Input
                    id="inline-image-alt"
                    name="altText"
                    label="Alt text"
                    required
                    placeholder="Describe the image for screen readers"
                    value={state.altText}
                    error={altError != null}
                    errorText={altError ?? undefined}
                    onChange={(e) => {
                      setAltError(null)
                      setState((s) => ({ ...s, altText: e.target.value }))
                    }}
                  />

                  <div className="flex flex-col gap-2 mb-3">
                    <Label
                      htmlFor="inline-image-position"
                      id="inline-image-position-label"
                      className="text-sm font-medium"
                      label="Position"
                    />
                    <RadioGroup
                      id="inline-image-position"
                      name="position"
                      aria-labelledby="inline-image-position-label"
                      direction="row"
                      value={state.position ?? 'full'}
                      onValueChange={(value) =>
                        setState((s) => ({ ...s, position: value as Position }))
                      }
                    >
                      {positionOptions.map((opt) => (
                        <RadioGroupItem
                          key={String(opt.value)}
                          id={`inline-image-position-${opt.value}`}
                          value={String(opt.value)}
                          label={opt.label}
                        />
                      ))}
                    </RadioGroup>
                  </div>

                  <Checkbox
                    id="inline-image-caption"
                    name="showCaption"
                    label="Show caption"
                    checked={state.showCaption}
                    onCheckedChange={(checked) =>
                      setState((s) => ({ ...s, showCaption: checked === true }))
                    }
                  />
                </div>
              </Tabs.Content>

              <Tabs.Content value="link" className="inline-image-modal-link-panel">
                <p className="mt-0 mb-3 text-sm text-accent-400">
                  Give the image a click target. Leave this as “No link” for a plain image.
                </p>
                <LinkTargetFields
                  idPrefix="inline-image-link"
                  state={state.target}
                  onChange={(target) => {
                    setLinkError(null)
                    setState((s) => ({ ...s, target }))
                  }}
                  linkable={linkable}
                  allowNone
                  error={linkError}
                  legend="Link to"
                />
              </Tabs.Content>
            </Tabs>
          </Modal.Content>
          <Modal.Actions className="flex gap-3">
            <Button
              size="sm"
              intent="noeffect"
              type="button"
              onClick={onClose}
              className="min-w-[70px]"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              intent="primary"
              type="button"
              onClick={handleSave}
              className="min-w-[70px]"
            >
              Save
            </Button>
          </Modal.Actions>
        </Modal.Container>
      </Modal>

      <RelationPicker
        targetCollectionPath={collection}
        targetDefinition={targetDef}
        extraSelectFields={PICKER_EXTRA_FIELDS}
        isOpen={pickerOpen}
        onSelect={handlePickerSelect}
        onDismiss={() => setPickerOpen(false)}
      />
    </>
  )
}
