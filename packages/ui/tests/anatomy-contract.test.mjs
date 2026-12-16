/**
 * Anatomy contract guard. A `*.contract.ts` states what an adapter for any
 * framework must render for the component's stylesheet to apply: the parts,
 * their plain classes, and the state attributes and CSS variables the
 * behaviour layer supplies. This keeps each contract true to its stylesheet,
 * part by part and in both directions.
 */
import './helpers/css-stub.mjs'

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { test } from 'node:test'

import postcss from 'postcss'

import {
  classIndex,
  contractFiles,
  loadContract,
  parse,
  readStylesheet,
  setInKit,
  src,
  styleRules,
} from './helpers/css-modules.mjs'

const all = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[1])

/** Differences between a contract and its stylesheet, as messages. */
function mismatches(sheet, contract) {
  const { found, problems } = readStylesheet(sheet, contract)
  const out = [...problems]
  for (const [name, part] of Object.entries(contract.parts)) {
    const states = new Set(part.states ?? [])
    const supplied = new Set(part.suppliedVariables ?? [])
    const theming = new Set(part.themingVariables ?? [])
    for (const state of found[name].states)
      if (!states.has(state)) out.push(`${name}: the stylesheet reads ${state}, not documented`)
    for (const state of states)
      if (!found[name].states.has(state))
        out.push(`${name}: ${state} is documented, but no rule reads it on this part`)
    const inside = new Map((part.descendantStates ?? []).map((d) => [d.state, d.part]))
    for (const state of found[name].descendantStates)
      if (!inside.has(state))
        out.push(`${name}: the stylesheet reads ${state} on a descendant (:has), not documented`)
    for (const [state, carrier] of inside) {
      if (!Object.hasOwn(contract.parts, carrier))
        out.push(`${name}: ${state} is documented on the part "${carrier}", which does not exist`)
      else if (!found[name].descendantStates.has(state))
        out.push(
          `${name}: ${state} is documented on a descendant, but no rule reads it inside :has()`
        )
    }
    for (const variable of found[name].variables)
      if (!supplied.has(variable) && !theming.has(variable))
        out.push(`${name}: the stylesheet reads ${variable}, which nothing in the kit sets`)
    for (const variable of theming)
      if (new RegExp(`var\\(\\s*${variable}\\s*\\)`).test(sheet.toString()))
        out.push(`${name}: ${variable} is an optional hook, so it must be read with a fallback`)
    for (const variable of [...supplied, ...theming]) {
      if (!found[name].variables.has(variable))
        out.push(`${name}: ${variable} is documented, but no rule on this part reads it`)
      if (setInKit.has(variable))
        out.push(`${name}: ${variable} is documented as set from outside, but the kit sets it`)
    }
  }
  return out
}

const modalFile = resolve(src, 'widgets/modal/modal.contract.ts')
const modal = await loadContract(modalFile)
const modalCss = readFileSync(resolve(src, modal.module), 'utf8')
const without = (contract, part, key) => ({
  ...contract,
  parts: { ...contract.parts, [part]: { ...contract.parts[part], [key]: undefined } },
})

test('a state missing from one part is reported even when another part documents it', () => {
  const found = mismatches(postcss.parse(modalCss), without(modal, 'backdrop', 'states'))
  assert.deepEqual(found, [
    'backdrop: the stylesheet reads data-starting-style, not documented',
    'backdrop: the stylesheet reads data-ending-style, not documented',
  ])
})

test('a state documented on the wrong part is reported', () => {
  const moved = {
    ...without(modal, 'backdrop', 'states'),
    parts: {
      ...without(modal, 'backdrop', 'states').parts,
      container: { ...modal.parts.container, states: ['data-starting-style'] },
    },
  }
  const found = mismatches(postcss.parse(modalCss), moved)
  assert.ok(
    found.includes(
      'container: data-starting-style is documented, but no rule reads it on this part'
    )
  )
})

test('an undocumented adapter-supplied variable is reported on its part', () => {
  const css = `${modalCss}\n:global(.byline-modal-container) { width: var(--anchor-width); }`
  assert.deepEqual(mismatches(postcss.parse(css), modal), [
    'container: the stylesheet reads --anchor-width, which nothing in the kit sets',
  ])
  const documented = {
    ...modal,
    parts: {
      ...modal.parts,
      container: { ...modal.parts.container, suppliedVariables: ['--anchor-width'] },
      wrapper: { ...modal.parts.wrapper, suppliedVariables: ['--anchor-width'] },
    },
  }
  assert.deepEqual(mismatches(postcss.parse(css), documented), [
    'wrapper: --anchor-width is documented, but no rule on this part reads it',
  ])
})

const accordion = await loadContract(resolve(src, 'components/accordion/accordion.contract.ts'))
const accordionCss = readFileSync(resolve(src, accordion.module), 'utf8')

test('nested state selectors are attributed to the part they are nested in', () => {
  const found = mismatches(postcss.parse(accordionCss), without(accordion, 'content', 'states'))
  assert.deepEqual(found, [
    'content: the stylesheet reads data-starting-style, not documented',
    'content: the stylesheet reads data-ending-style, not documented',
  ])
})

const combo = await loadContract(resolve(src, 'components/button/combo-button.contract.ts'))
const comboCss = readFileSync(resolve(src, combo.module), 'utf8')
const comboWith = (wrapper) => ({
  ...combo,
  parts: {
    ...combo.parts,
    wrapper: {
      plainClass: combo.parts.wrapper.plainClass,
      moduleClass: 'combo-button-wrapper',
      ...wrapper,
    },
  },
})

test('a state read inside :has() belongs to a descendant, not to the part itself', () => {
  // `.wrapper:has([data-popup-open])` needs the attribute on an element inside
  // the wrapper. Documenting it as the wrapper's own state would mislead an
  // adapter into setting it there, where the selector does not match.
  const sheet = postcss.parse(comboCss)
  assert.deepEqual(mismatches(sheet, combo), [])
  assert.deepEqual(mismatches(sheet, comboWith({ states: ['data-popup-open'] })), [
    'wrapper: data-popup-open is documented, but no rule reads it on this part',
    'wrapper: the stylesheet reads data-popup-open on a descendant (:has), not documented',
  ])
  assert.deepEqual(mismatches(sheet, comboWith({})), [
    'wrapper: the stylesheet reads data-popup-open on a descendant (:has), not documented',
  ])
  assert.deepEqual(
    mismatches(
      sheet,
      comboWith({
        descendantStates: [
          { state: 'data-popup-open', part: 'missing' },
          { state: 'data-pressed', part: 'trigger' },
        ],
      })
    ),
    [
      'wrapper: data-popup-open is documented on the part "missing", which does not exist',
      'wrapper: data-pressed is documented on a descendant, but no rule reads it inside :has()',
    ]
  )
})

test('an undocumented adapter-supplied variable read by a part is reported', () => {
  const found = mismatches(
    postcss.parse(accordionCss),
    without(accordion, 'content', 'suppliedVariables')
  )
  assert.deepEqual(found, [
    'content: the stylesheet reads --accordion-panel-height, which nothing in the kit sets',
  ])
})

// The accordion animated with keyframes until it moved to a transition, and no
// rule of its stylesheet runs them now. This keeps that shape under test: the
// variable is read only inside @keyframes that a part runs.
const keyframesCss = `
@layer byline-components {
  .content,
  :global(.byline-accordion-content) {
    overflow: hidden;

    &[data-starting-style] {
      animation: accordionSlideDown 300ms;
    }

    &[data-ending-style] {
      animation: accordionSlideUp 300ms;
    }
  }

  @keyframes accordionSlideDown {
    from { height: 0; }
    to { height: var(--accordion-panel-height); }
  }

  @keyframes accordionSlideUp {
    from { height: var(--accordion-panel-height); }
    to { height: 0; }
  }
}`

test('a variable read in @keyframes is attributed to the part that runs the animation', () => {
  const content = { parts: { content: accordion.parts.content } }
  assert.deepEqual(mismatches(postcss.parse(keyframesCss), { ...accordion, ...content }), [])
  assert.deepEqual(
    mismatches(postcss.parse(keyframesCss), {
      ...accordion,
      parts: { content: without(accordion, 'content', 'suppliedVariables').parts.content },
    }),
    ['content: the stylesheet reads --accordion-panel-height, which nothing in the kit sets']
  )
})

test('a modifier used on a part that does not document it is reported', async () => {
  const pagination = await loadContract(resolve(src, 'components/pager/pagination.contract.ts'))
  const css = readFileSync(resolve(src, pagination.module), 'utf8')
  assert.deepEqual(mismatches(postcss.parse(css), pagination), [], 'shared modifiers documented')
  const narrowed = {
    ...pagination,
    parts: {
      ...pagination.parts,
      firstButton: { ...pagination.parts.firstButton, modifiers: undefined },
    },
  }
  const found = mismatches(postcss.parse(css), narrowed)
  assert.ok(found.length > 0)
  assert.ok(
    found.every((m) => m.startsWith('firstButton: .byline-pagination-')),
    found.join('\n')
  )
  assert.ok(found.some((m) => m.includes('.byline-pagination-rounded-left is used on this part')))
})

test('an optional theming variable read without a fallback is reported', () => {
  const css = ':global(.byline-modal-container) { color: var(--modal-colour); }'
  const contract = {
    ...modal,
    parts: {
      container: { ...modal.parts.container, themingVariables: ['--modal-colour'] },
    },
  }
  assert.deepEqual(mismatches(postcss.parse(css), contract), [
    'container: --modal-colour is an optional hook, so it must be read with a fallback',
  ])
})

test('a part composes only parts that exist', async () => {
  const contracts = await Promise.all(contractFiles().map(loadContract))
  const byName = new Map(contracts.map((c) => [c.name, c]))
  let composed = 0
  for (const contract of contracts)
    for (const [partName, part] of Object.entries(contract.parts))
      for (const target of part.composes ?? []) {
        composed++
        assert.ok(
          byName.get(target.component)?.parts[target.part],
          `${contract.name} ${partName} composes ${target.component} ${target.part}, which does not exist`
        )
      }
  assert.ok(composed > 0, 'Checkbox composes ErrorText')
})

for (const file of contractFiles()) {
  const name = relative(src, file)
  test(`${name} matches its stylesheet`, async () => {
    const contract = await loadContract(file)
    assert.ok(contract, 'exports a contract object')
    const sheet = parse(resolve(src, contract.module))
    const { partOf } = classIndex(contract)
    const plainInCss = new Set(
      styleRules(sheet).flatMap((r) => r.selectors.flatMap((s) => all(s, /\.(byline-[\w-]+)/g)))
    )
    const hookOnly = new Set(
      Object.values(contract.parts)
        .filter((part) => part.moduleClass == null)
        .map((part) => part.plainClass)
    )
    assert.deepEqual(
      [...partOf.keys()].filter((c) => !plainInCss.has(c) && !hookOnly.has(c)),
      [],
      'every documented plain class is styled, unless its part is a hook only'
    )
    assert.deepEqual(
      [...plainInCss].filter((c) => !partOf.has(c)),
      [],
      'every plain class in the stylesheet is documented'
    )
    assert.deepEqual(mismatches(sheet, contract), [])
  })
}

test('every part of every contract says what it is', async () => {
  for (const file of contractFiles()) {
    const contract = await loadContract(file)
    for (const [name, part] of Object.entries(contract.parts))
      assert.ok(
        typeof part.description === 'string' && part.description.length >= 10,
        `${contract.name}.${name} has no description`
      )
  }
})

test('Avatar fallback accepts a host colour and defaults to the active surface on cards', async () => {
  const avatar = await loadContract(resolve(src, 'components/avatar/avatar.contract.ts'))
  const fallback = avatar.parts.fallback
  assert.ok(fallback.themingVariables.includes('--avatar-fallback-background'))
  const rules = styleRules(parse(resolve(src, avatar.module)))
  const rule = rules.find(
    (r) =>
      r.selectors.includes('.avatar-fallback') &&
      r.selectors.includes(':global(.byline-avatar-fallback)')
  )
  assert.ok(rule, 'Avatar styles the module and plain fallback together')
  assert.ok(
    rule.some(
      (node) =>
        node.prop === 'background-color' &&
        node.value === 'var(--avatar-fallback-background, var(--surface-item-active))'
    )
  )
})
