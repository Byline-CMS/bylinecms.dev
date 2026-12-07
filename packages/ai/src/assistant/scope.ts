/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import type { AiAssistTarget } from '../assist/types'

/** The quick selections the panel offers above its target tree. */
export type ScopePreset = 'field' | 'document' | 'empty' | 'localized'

/**
 * The target paths a preset selects, in form order.
 *
 * - `field`: the one field at `fieldPath`, when it is a target.
 * - `document`: every target.
 * - `empty`: targets with no content.
 * - `localized`: localized targets that have content, which is what a
 *   translation of the document covers.
 */
export function targetsForPreset(
  targets: readonly AiAssistTarget[],
  preset: ScopePreset,
  fieldPath?: string
): string[] {
  switch (preset) {
    case 'field':
      return targets.filter((target) => target.path === fieldPath).map((target) => target.path)
    case 'document':
      return targets.map((target) => target.path)
    case 'empty':
      return targets.filter((target) => target.empty).map((target) => target.path)
    case 'localized':
      return targets
        .filter((target) => target.localized && !target.empty)
        .map((target) => target.path)
  }
}

export type ScopeNode =
  | { kind: 'field'; path: string; target: AiAssistTarget }
  | { kind: 'group'; path: string; label: string; detail?: string; children: ScopeNode[] }

/**
 * Arranges targets as a tree for the panel: a field inside block or array
 * items sits under one group per enclosing item, outermost first. Order is
 * form order. Whether a group is checked, unchecked or mixed is derived by
 * the interface from the selected paths; it is not stored here.
 */
export function buildScopeTree(targets: readonly AiAssistTarget[]): ScopeNode[] {
  const roots: ScopeNode[] = []
  const groups = new Map<string, Extract<ScopeNode, { kind: 'group' }>>()
  for (const target of targets) {
    let siblings = roots
    for (const step of target.trail) {
      let group = groups.get(step.path)
      if (!group) {
        group = {
          kind: 'group',
          path: step.path,
          label: step.label,
          ...(step.detail === undefined ? {} : { detail: step.detail }),
          children: [],
        }
        groups.set(step.path, group)
        siblings.push(group)
      }
      siblings = group.children
    }
    siblings.push({ kind: 'field', path: target.path, target })
  }
  return roots
}

/** Every field path beneath a node, in order. */
export function scopeNodePaths(node: ScopeNode): string[] {
  return node.kind === 'field' ? [node.path] : node.children.flatMap(scopeNodePaths)
}
