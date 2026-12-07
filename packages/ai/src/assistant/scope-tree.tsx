/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { useEffect, useRef } from 'react'

import { type ScopeNode, scopeNodePaths } from './scope'

interface ScopeTreeProps {
  nodes: ScopeNode[]
  selected: ReadonlySet<string>
  disabled: boolean
  idPrefix: string
  onToggle: (paths: string[], checked: boolean) => void
}

/**
 * A tick box that can also show the mixed state of a group whose fields are
 * partly selected. The mixed state exists only as a DOM property.
 */
function TickBox({
  id,
  checked,
  mixed,
  disabled,
  onChange,
}: {
  id: string
  checked: boolean
  mixed: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed
  }, [mixed])
  return (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      className="byline-ai-assistant__tick"
      checked={checked}
      aria-checked={mixed ? 'mixed' : checked}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
  )
}

function Node({
  node,
  selected,
  disabled,
  idPrefix,
  onToggle,
}: Omit<ScopeTreeProps, 'nodes'> & { node: ScopeNode }) {
  const id = `${idPrefix}-${node.path}`
  if (node.kind === 'field') {
    return (
      <li className="byline-ai-assistant__tree-item">
        <TickBox
          id={id}
          checked={selected.has(node.path)}
          mixed={false}
          disabled={disabled}
          onChange={(checked) => onToggle([node.path], checked)}
        />
        <label htmlFor={id} data-ai-assistant-target={node.path}>
          {node.target.label}
        </label>
      </li>
    )
  }
  const paths = scopeNodePaths(node)
  const count = paths.filter((path) => selected.has(path)).length
  const all = count === paths.length && paths.length > 0
  return (
    <li className="byline-ai-assistant__tree-group">
      <div className="byline-ai-assistant__tree-item">
        <TickBox
          id={id}
          checked={all}
          mixed={count > 0 && !all}
          disabled={disabled}
          // A mixed group selects everything beneath it, as an unchecked one does.
          onChange={() => onToggle(paths, !all)}
        />
        <label
          htmlFor={id}
          className="byline-ai-assistant__tree-group-label"
          title={node.detail === undefined ? undefined : `${node.label} · ${node.detail}`}
        >
          <span className="byline-ai-assistant__tree-label">{node.label}</span>
          {node.detail !== undefined && (
            <span className="byline-ai-assistant__tree-detail">{node.detail}</span>
          )}
        </label>
      </div>
      <ul className="byline-ai-assistant__tree">
        {node.children.map((child) => (
          <Node
            key={child.path}
            node={child}
            selected={selected}
            disabled={disabled}
            idPrefix={idPrefix}
            onToggle={onToggle}
          />
        ))}
      </ul>
    </li>
  )
}

/** The fields the assistant may write to, with a tick box each. */
export function ScopeTree({ nodes, ...rest }: ScopeTreeProps) {
  return (
    <ul className="byline-ai-assistant__tree byline-ai-assistant__tree--root">
      {nodes.map((node) => (
        <Node key={node.path} node={node} {...rest} />
      ))}
    </ul>
  )
}
