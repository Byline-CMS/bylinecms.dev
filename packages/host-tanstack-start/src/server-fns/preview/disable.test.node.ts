/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  options: undefined as { method?: string } | undefined,
  middleware: vi.fn(),
  clearPreview: vi.fn(),
  adminContext: vi.fn(),
}))

// The builder records how the function was declared. `middleware` is present
// so that attaching one is recorded here, not hidden by a missing method.
vi.mock('@tanstack/react-start', () => ({
  createServerFn: (options: { method?: string }) => {
    mocks.options = options
    const builder = {
      middleware: (list: unknown[]) => {
        mocks.middleware(list)
        return builder
      },
      handler: (handler: unknown) => handler,
    }
    return builder
  },
}))
vi.mock('@byline/client/server', () => ({
  clearPreviewCookie: mocks.clearPreview,
  getAdminRequestContext: mocks.adminContext,
}))

import { disablePreviewModeFn } from './disable.js'

const call = disablePreviewModeFn as unknown as () => Promise<unknown>

beforeEach(() => {
  mocks.clearPreview.mockReset()
  mocks.adminContext.mockReset()
})

describe('disablePreviewModeFn', () => {
  it('is a POST with no middleware', () => {
    expect(mocks.options).toEqual({ method: 'POST' })
    expect(mocks.middleware).not.toHaveBeenCalled()
  })

  it('clears the cookie without resolving an admin session', async () => {
    // No session exists for this caller: resolving one would throw.
    mocks.adminContext.mockRejectedValue(new Error('no session'))
    await expect(call()).resolves.toEqual({ status: 'ok', preview: false })
    expect(mocks.clearPreview).toHaveBeenCalledOnce()
    expect(mocks.adminContext).not.toHaveBeenCalled()
  })

  it('succeeds again when preview is already off', async () => {
    await call()
    await expect(call()).resolves.toEqual({ status: 'ok', preview: false })
    expect(mocks.clearPreview).toHaveBeenCalledTimes(2)
  })
})
