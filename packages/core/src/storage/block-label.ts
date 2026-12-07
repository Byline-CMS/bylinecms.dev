/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * The editorial label of a block: a short name an editor gives one block so
 * that collapsed blocks can be told apart. A block item carries it as the
 * reserved `_label` key beside `_id` and `_type`. It is identity metadata,
 * not content — it is stored in the block's `store_meta` row, shared by every
 * content locale, and never indexed, exported or translated.
 *
 * One rule applies to every writer (the admin rename input, patches and
 * full-document writes): trim first, a blank label means no label, and a
 * trimmed label may be at most {@link BLOCK_LABEL_MAX_LENGTH} characters.
 */
export const BLOCK_LABEL_MAX_LENGTH = 80

/**
 * Stable codes for a label that fails validation. Core emits the code, never
 * text; Byline's admin translates it.
 */
const BLOCK_LABEL_ERROR_CODES = {
  TOO_LONG: 'blockLabel.tooLong',
  INVALID: 'blockLabel.invalid',
} as const

export type BlockLabelErrorCode =
  (typeof BLOCK_LABEL_ERROR_CODES)[keyof typeof BLOCK_LABEL_ERROR_CODES]

/** The trimmed label, or `undefined` when the value is not a string or is blank. */
export function cleanBlockLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** The stable code for a raw `_label` value, or `undefined` when it is acceptable. */
export function blockLabelIssue(value: unknown): BlockLabelErrorCode | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') return BLOCK_LABEL_ERROR_CODES.INVALID
  return value.trim().length > BLOCK_LABEL_MAX_LENGTH ? BLOCK_LABEL_ERROR_CODES.TOO_LONG : undefined
}

/** Developer-facing English for a code. For boot diagnostics only. */
export function describeBlockLabelIssue(code: BlockLabelErrorCode): string {
  return code === BLOCK_LABEL_ERROR_CODES.TOO_LONG
    ? `block label must be ${BLOCK_LABEL_MAX_LENGTH} characters or fewer`
    : 'block label must be text'
}

/** The `store_meta` payload for a block row: `{ label }`, or `null` when there is no label. */
export function encodeBlockMeta(label: string | undefined): { label: string } | null {
  return label === undefined ? null : { label }
}

/**
 * The label held in a `store_meta` payload. Every other key is ignored, as is
 * a label that is not a non-blank string.
 */
export function decodeBlockMeta(meta: unknown): string | undefined {
  if (meta == null || typeof meta !== 'object' || Array.isArray(meta)) return undefined
  return cleanBlockLabel((meta as { label?: unknown }).label)
}
