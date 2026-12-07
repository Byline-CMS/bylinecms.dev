/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import {
  type BlockLabelErrorCode,
  type BlockSetLabelPatch,
  blockLabelIssue,
  cleanBlockLabel,
} from '@byline/core'

type BlockItem = { _id: string; _type: string; _label?: string } & Record<string, unknown>

export type RenameBlockOutcome =
  | { kind: 'unchanged' }
  | { kind: 'invalid'; code: BlockLabelErrorCode }
  | { kind: 'renamed'; item: Record<string, unknown>; patch: BlockSetLabelPatch }

/**
 * The outcome of committing a rename against a block's live form value.
 *
 * `item` must be the block as the form store holds it now, so that the
 * returned item keeps edits the editor has made to the block's fields. A blank
 * input clears the label. The length rule is the one core applies on save: 80
 * characters after trimming.
 */
export function renameBlock(path: string, item: BlockItem, input: string): RenameBlockOutcome {
  const code = blockLabelIssue(input)
  if (code) return { kind: 'invalid', code }

  const label = cleanBlockLabel(input)
  if (label === cleanBlockLabel(item._label)) return { kind: 'unchanged' }

  const { _label, ...rest } = item
  return {
    kind: 'renamed',
    item: label === undefined ? rest : { ...rest, _label: label },
    patch: { kind: 'block.setLabel', path, blockId: item._id, label: label ?? null },
  }
}

const LABEL_ERROR_CODES: Record<BlockLabelErrorCode, true> = {
  'blockLabel.tooLong': true,
  'blockLabel.invalid': true,
}

/** Whether an error message on a block's item path is about its label. */
export function isBlockLabelError(message: string | undefined): message is BlockLabelErrorCode {
  return message != null && Object.hasOwn(LABEL_ERROR_CODES, message)
}
