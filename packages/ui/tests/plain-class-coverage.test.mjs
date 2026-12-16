/**
 * Plain-class support guard.
 *
 * Hand-written markup that uses only the documented `byline-*` classes must
 * be styled like a kit component. So every rule that matches through a module
 * class also needs a selector, in the same rule, that matches through the plain
 * classes the component's contract documents for those module classes, in the
 * same state and context.
 *
 * Covers every module that has a `*.contract.ts`.
 */
import './helpers/css-stub.mjs'

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { test } from 'node:test'

import postcss from 'postcss'

import {
  canonical,
  classIndex,
  contractFiles,
  isModuleSelector,
  loadContract,
  plainClassGaps,
  src,
  strayPlainSelectors,
} from './helpers/css-modules.mjs'

/** Module-only selectors that are allowed, each with a reason. */
const allowlist = [] // { module: 'components/…', selector: '…', reason: '…' }

const read = (module) => readFileSync(resolve(src, module), 'utf8')
const gapsIn = (css, contract) =>
  plainClassGaps(postcss.parse(css), contract)
    .filter(
      (gap) => !allowlist.some((a) => a.module === contract.module && a.selector === gap.selector)
    )
    .map((gap) => `${contract.module}:${gap.line}  ${gap.selector}  (${gap.reason})`)

const button = await loadContract(resolve(src, 'components/button/button.contract.ts'))
const modal = await loadContract(resolve(src, 'widgets/modal/modal.contract.ts'))

test('classifying a selector is repeatable', () => {
  for (let i = 0; i < 4; i++) {
    assert.equal(isModuleSelector('.root'), true)
    assert.equal(isModuleSelector(':global(.byline-button)'), false)
    assert.equal(isModuleSelector(':global(.dark) .backdrop'), true)
  }
})

test('equivalent selectors share a canonical form, different ones do not', () => {
  const index = classIndex(button)
  const same = (a, b) => assert.equal(canonical(a, index), canonical(b, index))
  const differ = (a, b) => assert.notEqual(canonical(a, index), canonical(b, index))
  same(':global(.byline-button):disabled', '.byline-button:disabled')
  same('.byline-button.byline-button-square', ':global(.byline-button-square)')
  same(':global(.dark .byline-button)', ':global(.dark) .byline-button')
  differ('.byline-button-primary', '.byline-button-secondary')
  differ('.byline-button:hover', '.byline-button')
  differ('.dark .byline-button', '.byline-button')
})

test('a swapped public hook is reported', () => {
  const swapped = read(button.module)
    .replaceAll('byline-button-primary', 'byline-button-TEMP')
    .replaceAll('byline-button-secondary', 'byline-button-primary')
    .replaceAll('byline-button-TEMP', 'byline-button-secondary')
  const gaps = gapsIn(swapped, button)
  assert.ok(gaps.length >= 2, 'both swapped intents are reported')
  assert.ok(gaps.some((gap) => gap.includes('expected .byline-button-primary')))
  assert.ok(gaps.some((gap) => gap.includes('expected .byline-button-secondary')))
})

test('a state rule without its plain-class selector is reported', () => {
  const css = read(modal.module).replace(
    /,\s*:global\(\.byline-modal-backdrop\)\[data-starting-style\],\s*:global\(\.byline-modal-backdrop\)\[data-ending-style\]/,
    ''
  )
  assert.notEqual(css, read(modal.module), 'the fixture edit applied')
  const gaps = gapsIn(css, modal)
  assert.equal(gaps.length, 2)
  assert.ok(gaps[0].includes('.backdrop[data-starting-style]'))
})

test('a module class the contract does not document is reported', () => {
  const gaps = gapsIn('.mystery, :global(.byline-button-mystery) { color: red }', button)
  assert.equal(gaps.length, 1)
  assert.ok(gaps[0].includes('no plain class documented for .mystery'))
})

test('a plain selector that uses an undocumented class is reported', () => {
  const toast =
    '.viewport.top-right .root, :global(.byline-toast-viewport.top-right .byline-toast-root) { opacity: 0 }'
  const contract = {
    module: 'toast',
    parts: {
      viewport: {
        plainClass: 'byline-toast-viewport',
        moduleClass: 'viewport',
        modifiers: { position: { 'top-right': 'byline-toast-top-right' } },
      },
      root: { plainClass: 'byline-toast-root', moduleClass: 'root' },
    },
  }
  const stray = strayPlainSelectors(postcss.parse(toast), contract)
  assert.equal(stray.length, 1)
  assert.match(stray[0].selector, /byline-toast-viewport\.top-right/)
})

for (const file of contractFiles()) {
  const contract = await loadContract(file)
  test(`${contract.module}: every module rule has its documented plain-class selector`, () => {
    const gaps = gapsIn(read(contract.module), contract)
    assert.deepEqual(gaps, [], `in ${relative(src, file)}:\n${gaps.join('\n')}`)
  })
  test(`${contract.module}: every plain-class selector has a module counterpart`, () => {
    const stray = strayPlainSelectors(postcss.parse(read(contract.module)), contract).map(
      (s) => `${contract.module}:${s.line}  ${s.selector}`
    )
    assert.deepEqual(
      stray,
      [],
      `plain selectors that match no module selector:\n${stray.join('\n')}`
    )
  })
}
