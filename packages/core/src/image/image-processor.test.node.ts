/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { extractImageMeta, isBypassMimeType } from './image-processor.js'

// A 1x1 transparent GIF.
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

describe('extractImageMeta', () => {
  it('reads a GIF as a raster image, not as an SVG', async () => {
    expect(isBypassMimeType('image/gif')).toBe(true)
    expect(await extractImageMeta(GIF, 'image/gif')).toEqual({
      width: 1,
      height: 1,
      format: 'gif',
    })
  })

  it('reads SVG dimensions from its attributes', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"></svg>')
    expect(await extractImageMeta(svg, 'image/svg+xml')).toEqual({
      width: 24,
      height: 12,
      format: 'svg',
    })
  })

  it('reads a PNG through the same path', async () => {
    const png = await sharp({
      create: { width: 3, height: 2, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer()
    expect(await extractImageMeta(png, 'image/png')).toEqual({ width: 3, height: 2, format: 'png' })
  })

  it('returns nulls for bytes that are not an image', async () => {
    expect(await extractImageMeta(Buffer.from('not an image'), 'image/png')).toEqual({
      width: null,
      height: null,
      format: null,
    })
  })
})
