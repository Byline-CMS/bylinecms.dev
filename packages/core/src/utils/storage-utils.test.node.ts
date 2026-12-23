/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import {
  findAmbiguousUploadFields,
  getDistinctUploadFields,
  getUploadFields,
  hasUploadField,
  isUploadField,
  resolveUploadFieldByName,
} from './storage-utils.js'
import type { Field } from '../@types/field-types.js'

const upload = { mimeTypes: ['application/pdf'], maxFileSize: 1024 }

const coverField: Field = { name: 'cover', label: 'Cover', type: 'image', upload }

const nestedFileField: Field = { name: 'publicationFile', label: 'File', type: 'file', upload }

describe('isUploadField', () => {
  it('is true for image/file fields with an upload block', () => {
    expect(isUploadField(coverField)).toBe(true)
    expect(isUploadField(nestedFileField)).toBe(true)
  })

  it('is false for image/file fields without an upload block', () => {
    expect(isUploadField({ name: 'pic', label: 'Pic', type: 'image' })).toBe(false)
    expect(isUploadField({ name: 'doc', label: 'Doc', type: 'file' })).toBe(false)
  })

  it('is false for non-media fields', () => {
    expect(isUploadField({ name: 'title', label: 'Title', type: 'text' })).toBe(false)
  })
})

describe('getUploadFields', () => {
  it('returns top-level upload fields', () => {
    const fields: Field[] = [{ name: 'title', label: 'Title', type: 'text' }, coverField]
    expect(getUploadFields({ fields }).map((f) => f.name)).toEqual(['cover'])
  })

  it('recurses into group / array / blocks structure fields', () => {
    const fields: Field[] = [
      coverField,
      {
        name: 'files',
        label: 'Files',
        type: 'array',
        fields: [
          {
            name: 'filesGroup',
            type: 'group',
            fields: [nestedFileField, { name: 'label', label: 'Label', type: 'text' }],
          },
        ],
      },
      {
        name: 'content',
        label: 'Content',
        type: 'blocks',
        blocks: [
          {
            blockType: 'photo',
            label: 'Photo',
            fields: [{ name: 'photo', label: 'Photo', type: 'image', upload }],
          },
        ],
      },
    ]

    expect(getUploadFields({ fields }).map((f) => f.name)).toEqual([
      'cover',
      'publicationFile',
      'photo',
    ])
  })

  it('skips nested image/file fields without an upload block', () => {
    const fields: Field[] = [
      {
        name: 'gallery',
        label: 'Gallery',
        type: 'group',
        fields: [{ name: 'pic', label: 'Pic', type: 'image' }],
      },
    ]
    expect(getUploadFields({ fields })).toEqual([])
  })
})

describe('hasUploadField', () => {
  it('detects upload fields at any nesting depth', () => {
    const fields: Field[] = [
      {
        name: 'files',
        label: 'Files',
        type: 'array',
        fields: [{ name: 'filesGroup', type: 'group', fields: [nestedFileField] }],
      },
    ]
    expect(hasUploadField({ fields })).toBe(true)
    expect(hasUploadField({ fields: [{ name: 'title', label: 'Title', type: 'text' }] })).toBe(
      false
    )
  })
})

describe('upload field resolution', () => {
  const pdf: Field = {
    name: 'file',
    label: 'File',
    type: 'file',
    upload: { mimeTypes: ['application/pdf'] },
  }
  const photo: Field = {
    name: 'file',
    label: 'File',
    type: 'image',
    upload: { mimeTypes: ['image/*'] },
  }
  const plain: Field = { name: 'file', label: 'File', type: 'file' }
  const blocks = (name: string, ...blockDefs: { blockType: string; fields: Field[] }[]): Field =>
    ({
      name,
      label: name,
      type: 'blocks',
      blocks: blockDefs.map((b) => ({ ...b, label: b.blockType })),
    }) as Field

  it('reports declaration paths through groups, arrays and block types', () => {
    const fields: Field[] = [
      { name: 'hero', label: 'Hero', type: 'group', fields: [photo] },
      blocks('content', { blockType: 'download', fields: [pdf] }),
    ]
    expect(findAmbiguousUploadFields({ fields })).toEqual([
      { name: 'file', paths: ['hero.file', 'content.download.file'] },
    ])
  })

  it('reports two different upload fields that share a name, with both paths', () => {
    const fields: Field[] = [
      blocks(
        'content',
        { blockType: 'download', fields: [pdf] },
        { blockType: 'photo', fields: [photo] }
      ),
    ]
    expect(findAmbiguousUploadFields({ fields })).toEqual([
      { name: 'file', paths: ['content.download.file', 'content.photo.file'] },
    ])
  })

  it('does not report one field definition reached through two paths', () => {
    const download = { blockType: 'download', fields: [pdf] }
    const fields: Field[] = [blocks('content', download), blocks('sidebar', download)]
    expect(findAmbiguousUploadFields({ fields })).toEqual([])
    expect(getDistinctUploadFields({ fields })).toEqual([pdf])
    expect(getUploadFields({ fields })).toHaveLength(2)
  })

  it('does not count a same-named field that takes no uploads', () => {
    const fields: Field[] = [
      { name: 'meta', label: 'Meta', type: 'group', fields: [plain] },
      blocks('content', { blockType: 'download', fields: [pdf] }),
    ]
    expect(findAmbiguousUploadFields({ fields })).toEqual([])
    // The upload-capable field is selected even though a plain field with
    // the same name is declared first.
    expect(resolveUploadFieldByName({ fields }, 'file')).toBe(pdf)
  })

  it('returns undefined for a name no upload field has', () => {
    expect(resolveUploadFieldByName({ fields: [plain] }, 'file')).toBeUndefined()
    expect(resolveUploadFieldByName({ fields: [pdf] }, 'other')).toBeUndefined()
  })
})
