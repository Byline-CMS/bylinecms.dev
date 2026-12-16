/**
 * Renders the built React components and reports, per element of interest, the
 * public hooks and the module keys in its class attribute. Needs `pnpm build`.
 */
import './css-stub.mjs'

import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { createElement as h } from 'react'

import { renderToStaticMarkup } from 'react-dom/server'

const dist = resolve(import.meta.dirname, '../../dist')
const load = (path) => import(pathToFileURL(resolve(dist, path)).href)

/** Class tokens of the first element in `html`, split into hooks and module keys. */
export function splitClasses(html, map, tag = '\\w+') {
  const element = new RegExp(`<${tag}\\b[^>]*?\\sclass="([^"]*)"`)
  const tokens = (html.match(element)?.[1] ?? '').split(/\s+/).filter(Boolean)
  const keysByClass = new Map()
  // Several maps for an element that carries classes from more than one module.
  for (const [key, value] of [map].flat().flatMap(Object.entries)) {
    // A map lists some classes under two keys (`filled-weak` and `filledWeak`).
    if (!keysByClass.has(value) || key.includes('-')) keysByClass.set(value, key)
  }
  return {
    hooks: tokens.filter((t) => !keysByClass.has(t)),
    keys: tokens.filter((t) => keysByClass.has(t)).map((t) => keysByClass.get(t)),
    generated: tokens.filter((t) => keysByClass.has(t)),
  }
}

export const intents = ['primary', 'secondary', 'noeffect', 'success', 'info', 'warning', 'danger']
export const variants = ['filled', 'filled-weak', 'outlined', 'gradient', 'text']
export const sizes = ['xs', 'sm', 'md', 'lg', 'xl']

/**
 * Intent, variant and size map to independent classes, so the matrix varies one
 * at a time from the defaults rather than taking the full product.
 */
export const buttonCases = [
  {},
  ...intents.map((intent) => ({ intent })),
  ...variants.map((variant) => ({ variant })),
  ...sizes.map((size) => ({ size })),
  { fullWidth: true },
  { intent: 'danger', variant: 'outlined', size: 'lg', fullWidth: true },
]
export const iconButtonCases = [
  {},
  { square: true },
  { round: false },
  { intent: 'danger', variant: 'outlined', size: 'lg' },
]
export const badgeCases = [{}, ...intents.map((intent) => ({ intent }))]
export const textAreaVariants = ['outlined', 'filled', 'underlined']
export const textAreaCases = [
  {},
  ...textAreaVariants.map((variant) => ({ variant })),
  { intent: 'danger' },
  { error: true },
  { variant: 'filled', intent: 'success', error: true },
]
export const caseName = (props) => JSON.stringify(props)

export async function renderReact() {
  const { Button } = await load('components/button/button.js')
  const { IconButton } = await load('components/button/icon-button.js')
  const { default: buttonMap } = await load('components/button/button.module.js')
  const { default: modalMap } = await load('widgets/modal/modal.module.js')
  const modal = {
    container: (await load('widgets/modal/modal-container.js')).ModalContainer,
    header: (await load('widgets/modal/modal-header.js')).ModalHeader,
    content: (await load('widgets/modal/modal-content.js')).ModalContent,
    actions: (await load('widgets/modal/modal-actions.js')).ModalActions,
  }
  const { Badge } = await load('components/badge/badge.js')
  const { default: badgeMap } = await load('components/badge/badge.module.js')
  const { TextArea } = await load('components/inputs/text-area.js')
  const { default: inputMap } = await load('components/inputs/input.module.js')
  const { default: textAreaMap } = await load('components/inputs/text-area.module.js')
  const out = { Button: {}, IconButton: {}, Modal: {}, Badge: {}, TextArea: {} }
  for (const props of badgeCases)
    out.Badge[caseName(props)] = splitClasses(renderToStaticMarkup(h(Badge, props, 'x')), badgeMap)
  // The textarea carries classes from two modules: the Input's and its own.
  for (const props of textAreaCases)
    out.TextArea[caseName(props)] = splitClasses(
      renderToStaticMarkup(h(TextArea, { id: 'a', name: 'a', rows: 2, ...props })),
      [inputMap, textAreaMap],
      'textarea'
    )
  for (const props of buttonCases)
    out.Button[caseName(props)] = splitClasses(
      renderToStaticMarkup(h(Button, { ...props, ripple: false }, 'x')),
      buttonMap
    )
  for (const props of iconButtonCases)
    out.IconButton[caseName(props)] = splitClasses(
      renderToStaticMarkup(h(IconButton, { ...props, ripple: false }, 'x')),
      buttonMap
    )
  for (const [part, Component] of Object.entries(modal))
    out.Modal[part] = splitClasses(renderToStaticMarkup(h(Component, null, 'x')), modalMap)
  return out
}
