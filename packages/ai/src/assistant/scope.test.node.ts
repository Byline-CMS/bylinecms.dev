/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { describe, expect, it } from 'vitest'

import { buildScopeTree, scopeNodePaths, targetsForPreset } from './scope'
import type { AiAssistTarget } from '../assist/types'

const target = (
  path: string,
  extra: Partial<AiAssistTarget> = {},
  trail: AiAssistTarget['trail'] = []
): AiAssistTarget => ({
  path,
  fieldType: 'text',
  label: path,
  localized: false,
  empty: false,
  trail,
  ...extra,
})

const first = { path: 'content[id=a]', label: 'Quote: First' }
const second = { path: 'content[id=b]', label: 'Quote: Second' }
const nested = { path: 'content[id=b].items[id=n]', label: 'Item' }

const targets: AiAssistTarget[] = [
  target('title', { localized: true }),
  target('summary', { localized: true, empty: true }),
  target('slugNote', { empty: true }),
  target('content[id=a].text', { localized: true }, [first]),
  target('content[id=a].credit', {}, [first]),
  target('content[id=b].text', { empty: true }, [second]),
  target('content[id=b].items[id=n].note', {}, [second, nested]),
  target('footer'),
]

describe('targetsForPreset', () => {
  it('document preset selects every eligible target', () => {
    expect(targetsForPreset(targets, 'document')).toEqual(targets.map((t) => t.path))
  })

  it('empty preset selects only empty targets', () => {
    expect(targetsForPreset(targets, 'empty')).toEqual([
      'summary',
      'slugNote',
      'content[id=b].text',
    ])
  })

  it('localized preset selects localized targets with content', () => {
    expect(targetsForPreset(targets, 'localized')).toEqual(['title', 'content[id=a].text'])
  })

  it('field preset selects the one field, and nothing for a path that is not a target', () => {
    expect(targetsForPreset(targets, 'field', 'footer')).toEqual(['footer'])
    expect(targetsForPreset(targets, 'field', 'missing')).toEqual([])
    expect(targetsForPreset(targets, 'field')).toEqual([])
  })
})

describe('buildScopeTree', () => {
  it('groups block fields under their item', () => {
    const tree = buildScopeTree(targets)
    expect(tree.map((node) => [node.kind, node.path])).toEqual([
      ['field', 'title'],
      ['field', 'summary'],
      ['field', 'slugNote'],
      ['group', 'content[id=a]'],
      ['group', 'content[id=b]'],
      ['field', 'footer'],
    ])
    const [, , , a, b] = tree
    expect(a).toMatchObject({ label: 'Quote: First' })
    expect(a && scopeNodePaths(a)).toEqual(['content[id=a].text', 'content[id=a].credit'])
    // A nested item is a group inside its enclosing item's group.
    expect(b?.kind === 'group' && b.children.map((node) => [node.kind, node.path])).toEqual([
      ['field', 'content[id=b].text'],
      ['group', 'content[id=b].items[id=n]'],
    ])
    expect(b && scopeNodePaths(b)).toEqual(['content[id=b].text', 'content[id=b].items[id=n].note'])
    // Every target appears exactly once, in form order.
    expect(tree.flatMap(scopeNodePaths)).toEqual(targets.map((t) => t.path))
  })
})

describe('buildScopeTree — editorial block labels', () => {
  it('carries a trail step detail onto its group node, and omits it otherwise', () => {
    const labelled = { path: 'content[id=a]', label: 'Intro', detail: 'Quote' }
    const [a, b] = buildScopeTree([
      target('content[id=a].text', {}, [labelled]),
      target('content[id=b].text', {}, [second]),
    ])
    expect(a).toMatchObject({ kind: 'group', label: 'Intro', detail: 'Quote' })
    expect(b && 'detail' in b).toBe(false)
  })
})
