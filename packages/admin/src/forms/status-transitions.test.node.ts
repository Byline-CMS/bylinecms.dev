/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { defineWorkflow, type WorkflowStatus } from '@byline/core'
import { createFormatter } from '@byline/i18n'
import { adminTranslations } from '@byline/i18n/admin'
import type { UseTranslationReturn } from '@byline/i18n/react'
import { describe, expect, it } from 'vitest'

import { computeStatusTransitions, transitionVerb } from './status-transitions'

const draft: WorkflowStatus = { name: 'draft', label: 'Draft' }
const review: WorkflowStatus = { name: 'review', label: 'Review' }
const published: WorkflowStatus = { name: 'published', label: 'Published' }
const flow = [draft, review, published]

describe('computeStatusTransitions', () => {
  it('falls back to nextStatus when there is no workflow or no current status', () => {
    expect(computeStatusTransitions(undefined, undefined, published)).toEqual({
      primaryStatus: published,
      secondaryStatuses: [],
      isTerminal: false,
    })
    expect(computeStatusTransitions('draft', [], published)).toEqual({
      primaryStatus: published,
      secondaryStatuses: [],
      isTerminal: false,
    })
    expect(computeStatusTransitions(undefined, flow, published)).toEqual({
      primaryStatus: published,
      secondaryStatuses: [],
      isTerminal: false,
    })
  })

  it('exposes no transitions for a single-status workflow', () => {
    expect(computeStatusTransitions('draft', [draft], undefined)).toEqual({
      primaryStatus: undefined,
      secondaryStatuses: [],
      isTerminal: false,
    })
  })

  it('falls back to nextStatus when the current status is not in the workflow', () => {
    expect(computeStatusTransitions('archived', flow, review)).toEqual({
      primaryStatus: review,
      secondaryStatuses: [],
      isTerminal: false,
    })
  })

  it('at the first step: primary is the forward step, no back-steps', () => {
    const result = computeStatusTransitions('draft', flow, review)
    expect(result.primaryStatus).toBe(review)
    expect(result.isTerminal).toBe(false)
    // Forward step is the primary, so it is filtered out of the dropdown.
    expect(result.secondaryStatuses).toEqual([])
  })

  it('in the middle: primary is forward, dropdown offers reset-to-first', () => {
    const result = computeStatusTransitions('review', flow, published)
    expect(result.primaryStatus).toBe(published)
    expect(result.isTerminal).toBe(false)
    // Reset-to-first (draft) is surfaced; the forward step (published) is the
    // primary and filtered out. The "back one step" is draft itself here, so
    // it is not duplicated.
    expect(result.secondaryStatuses).toEqual([draft])
  })

  it('at the terminal step: primary is the current status, back-steps in dropdown', () => {
    const result = computeStatusTransitions('published', flow, undefined)
    expect(result.primaryStatus).toBe(published)
    expect(result.isTerminal).toBe(true)
    // Both reset-to-first (draft) and back-one-step (review) are offered.
    expect(result.secondaryStatuses).toEqual([draft, review])
  })

  it('terminal back-one-step is omitted when the previous is already the first', () => {
    const twoStep = [draft, published]
    const result = computeStatusTransitions('published', twoStep, undefined)
    expect(result.isTerminal).toBe(true)
    // Only reset-to-first (draft); no separate back-one-step since prev === first.
    expect(result.secondaryStatuses).toEqual([draft])
  })
})

/** The admin namespace's real translator for one bundled locale. */
const translator = (locale: string): UseTranslationReturn['t'] => {
  const formatter = createFormatter({
    bundle: adminTranslations({ locales: [locale, 'en'] }),
    activeLocale: locale,
    defaultLocale: 'en',
  })
  return ((key: string, values?: Record<string, string | number>) =>
    formatter.t('byline-admin', key, values)) as UseTranslationReturn['t']
}

describe('transitionVerb', () => {
  const en = translator('en')
  const byName = (statuses: WorkflowStatus[], name: string) =>
    statuses.find((s) => s.name === name) as WorkflowStatus

  it('gives defineWorkflow({}) an action verb, not a status label, for every required status', () => {
    const { statuses } = defineWorkflow({})
    expect(transitionVerb(byName(statuses, 'published'), en)).toBe('Publish')
    expect(transitionVerb(byName(statuses, 'archived'), en)).toBe('Archive')
    expect(transitionVerb(byName(statuses, 'draft'), en)).toBe('Revert to Draft')
  })

  it('translates the default verbs', () => {
    const { statuses } = defineWorkflow({})
    const fr = translator('fr')
    expect(transitionVerb(byName(statuses, 'published'), fr)).toBe('Publier')
    expect(transitionVerb(byName(statuses, 'archived'), fr)).toBe('Archiver')
    expect(transitionVerb(byName(statuses, 'draft'), fr)).toBe('Revenir à Draft')
  })

  it('keeps an explicit verb, including on a required status', () => {
    const { statuses } = defineWorkflow({ published: { verb: 'Go live' } })
    expect(transitionVerb(byName(statuses, 'published'), en)).toBe('Go live')
  })

  it('uses a renamed required label inside the translated draft verb', () => {
    const { statuses } = defineWorkflow({ draft: { label: 'Working copy' } })
    expect(transitionVerb(byName(statuses, 'draft'), en)).toBe('Revert to Working copy')
  })

  it('leaves custom statuses on the label, then name, fallback', () => {
    expect(transitionVerb({ name: 'needs_review', label: 'Needs Review' }, en)).toBe('Needs Review')
    expect(transitionVerb({ name: 'needs_review' }, en)).toBe('needs_review')
    expect(transitionVerb({ name: 'needs_review', verb: 'Request review' }, en)).toBe(
      'Request review'
    )
  })
})
