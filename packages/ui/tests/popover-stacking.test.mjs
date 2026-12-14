import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

import postcss from 'postcss'

// The calendar's Month/Year Select opens from inside the DatePicker popover.
// Both positioners are portalled into the same stacking context, so the
// Select must resolve above the DatePicker under any `--z-index-popover`
// a host site chooses. There is no browser suite, so this resolves the
// source declarations against the token rather than reading computed style.

const src = resolve(import.meta.dirname, '..', 'src')
const read = (path) => readFileSync(resolve(src, path), 'utf8')

function declaration(path, selector, prop) {
  let value
  postcss.parse(read(path)).walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return
    rule.walkDecls(prop, (decl) => {
      value = decl.value
    })
  })
  assert.ok(value, `${path}: ${selector} declares ${prop}`)
  return value
}

// Resolves a bare integer, `var(--name)` or `calc(var(--name) +/- n)`.
// Anything else fails loudly rather than being guessed at.
function resolveZ(value, tokens) {
  const v = value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    assert.ok(name in tokens, `unknown token ${name}`)
    return String(tokens[name])
  })
  const m = v.match(/^(?:calc\(\s*(-?\d+)\s*([+-])\s*(\d+)\s*\)|(-?\d+))$/)
  assert.ok(m, `unsupported z-index expression: ${value}`)
  if (m[4] !== undefined) return Number(m[4])
  return m[2] === '+' ? Number(m[1]) + Number(m[3]) : Number(m[1]) - Number(m[3])
}

const defaultPopover = Number(declaration('styles/base/z-index.css', ':root', '--z-index-popover'))

test('the calendar Month/Year select class is applied to the Select positioner', () => {
  // z-index is inert on Base UI's static Popup; it must sit on the Positioner.
  assert.match(
    read('components/inputs/calendar.tsx'),
    /<SelectPrimitive\.Positioner\s[^>]*className=\{styles\['select-content'\]\}/
  )
})

for (const [label, popover] of [
  ['default token', defaultPopover],
  ['lowered token', 70],
]) {
  test(`calendar Month/Year select stacks above the DatePicker popover (${label})`, () => {
    const tokens = { '--z-index-popover': popover }
    const datepicker = resolveZ(
      declaration('widgets/datepicker/datepicker.module.css', '.positioner', 'z-index'),
      tokens
    )
    const select = resolveZ(
      declaration('components/inputs/calendar.module.css', '.select-content', 'z-index'),
      tokens
    )
    assert.ok(
      select > datepicker,
      `select z-index ${select} must exceed datepicker z-index ${datepicker}`
    )
  })
}
