/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import postcss, { type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

/**
 * The editor's global stylesheets load into the host page and stay there
 * after the editor unmounts, so a generic selector such as `.actions` or
 * `.toolbar` restyles host elements that happen to share the name.
 *
 * Every rule must therefore either start from a namespaced class, or carry
 * `SCOPE`, which matches only elements that are, or sit inside, an element
 * carrying `SCOPE_CLASS`. The editor shell and every portal root the editor
 * renders into `document.body` carry that class. `:where()` adds no
 * specificity, so scoping leaves the cascade inside the editor unchanged.
 */
const SCOPE_CLASS = 'byline-lexical'
const SCOPE = `:where(.${SCOPE_CLASS}, .${SCOPE_CLASS} *)`

/**
 * Class prefixes owned by the editor. Generic component names, including
 * PascalCase BEM such as `.Modal__overlay` or `.Input__input`, are not
 * exempt: a host can use them too.
 */
const NAMESPACED = /^\.(?:byline-|Lexical|lexicalRichTextEditor|InlineImageNode__|AdmonitionNode__)/

/** Host theme selectors that only wrap the real subject. */
const THEME = new Set([
  '.dark',
  '[data-theme="dark"]',
  'html[data-theme="dark"]',
  ':is([data-theme="dark"], .dark)',
])

/** Split a selector into compound selectors at top-level combinators. */
function compounds(selector: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote: string | null = null
  let current = ''
  for (const ch of selector.trim()) {
    if (quote) {
      if (ch === quote) quote = null
      current += ch
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (depth === 0 && (/\s/.test(ch) || ch === '>' || ch === '+' || ch === '~')) {
      if (current) out.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (current) out.push(current)
  return out
}

const normalise = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The first compound that is not a host theme wrapper, or null. */
function subject(selector: string): string | null {
  for (const c of compounds(selector)) {
    if (!THEME.has(normalise(c))) return c
  }
  return null
}

/** True when the selector is namespaced or already scoped. */
function isContained(selector: string): boolean {
  const s = subject(selector)
  if (s == null) return false
  return NAMESPACED.test(s) || s.includes(SCOPE)
}

const PSEUDO_ELEMENT = /::|:(?:before|after|first-line|first-letter)\b/

/** Insert `SCOPE` into the subject compound, before any pseudo-element. */
function scopeSelector(selector: string): string {
  const s = subject(selector)
  if (s == null || isContained(selector)) return selector
  const m = PSEUDO_ELEMENT.exec(s)
  const scoped = m ? `${s.slice(0, m.index)}${SCOPE}${s.slice(m.index)}` : `${s}${SCOPE}`
  const at = selector.indexOf(s)
  return selector.slice(0, at) + scoped + selector.slice(at + s.length)
}

const isThemeOnly = (rule: Rule) => rule.selectors.every((s) => subject(s) == null)

/**
 * Rules whose selectors decide containment: top-level rules, and rules
 * nested only inside host theme wrappers. A rule nested in a contained
 * parent inherits the parent's containment.
 */
function rulesToCheck(css: string, from?: string): Rule[] {
  const rules: Rule[] = []
  postcss.parse(css, { from }).walkRules((rule) => {
    const parent = rule.parent
    if (parent?.type === 'atrule' && /keyframes$/.test((parent as { name: string }).name)) return
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent as typeof p) {
      if (p.type === 'rule' && !isThemeOnly(p as Rule)) return
    }
    rules.push(rule)
  })
  return rules
}

interface Violation {
  line: number
  selector: string
}

/** Every selector that could match host markup. */
function findViolations(css: string, from?: string): Violation[] {
  const out: Violation[] = []
  for (const rule of rulesToCheck(css, from)) {
    const line = rule.source?.start?.line ?? 0
    if (isThemeOnly(rule)) {
      // A theme wrapper may only contain nested rules, never declarations.
      if (rule.nodes.some((n) => n.type === 'decl')) out.push({ line, selector: rule.selector })
      continue
    }
    for (const selector of rule.selectors) {
      if (!isContained(selector)) out.push({ line, selector })
    }
  }
  return out
}

const SRC = fileURLToPath(new URL('..', import.meta.url))

/** Every global (non-module) stylesheet the package ships. */
function globalStylesheets(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return globalStylesheets(path)
    return entry.name.endsWith('.css') && !entry.name.endsWith('.module.css') ? [path] : []
  })
}

describe('editor stylesheet containment', () => {
  it('finds the stylesheets it guards', () => {
    expect(globalStylesheets().map((f) => relative(SRC, f))).toContain('field/editor.css')
  })

  it('leaves no selector that can match host markup', () => {
    const violations = globalStylesheets().flatMap((file) =>
      findViolations(readFileSync(file, 'utf8'), file).map(
        (v) => `${relative(SRC, file)}:${v.line} ${v.selector}`
      )
    )
    expect(violations).toEqual([])
  })

  it('reports generic selectors, including inside theme wrappers', () => {
    const css = `
      .actions { position: absolute; }
      select { appearance: none; }
      .dark { .toolbar i { filter: invert(1); } }
      [data-theme="dark"] { color: red; }
    `
    expect(findViolations(css).map((v) => v.selector)).toEqual([
      '.actions',
      'select',
      '.toolbar i',
      '[data-theme="dark"]',
    ])
  })

  it('does not exempt generic component names', () => {
    const css = `
      .Actions { margin: 0; }
      .Button { margin: 0; }
      .Header__title { margin: 0; }
      .Modal__overlay { margin: 0; }
      .Input__input { margin: 0; }
    `
    expect(findViolations(css).map((v) => v.selector)).toEqual([
      '.Actions',
      '.Button',
      '.Header__title',
      '.Modal__overlay',
      '.Input__input',
    ])
  })

  it('accepts namespaced and scoped selectors', () => {
    const css = `
      .LexicalEditorTheme__quote { margin: 0; }
      .InlineImageNode__caption { margin: 0; }
      .Modal__overlay${SCOPE} .x { margin: 0; }
      .byline-richtext-notice { margin: 0; }
      .toolbar${SCOPE} .divider { margin: 0; }
      .dark { .link-editor${SCOPE} { color: red; } }
      .lexicalRichTextEditor { .anything { margin: 0; } }
    `
    expect(findViolations(css)).toEqual([])
  })

  it('scopes the subject compound before any pseudo-element', () => {
    expect(scopeSelector('.toolbar .divider')).toBe(`.toolbar${SCOPE} .divider`)
    expect(scopeSelector('.dark .toolbar i')).toBe(`.dark .toolbar${SCOPE} i`)
    expect(scopeSelector('.button::after')).toBe(`.button${SCOPE}::after`)
    expect(scopeSelector('i.code:before')).toBe(`i.code${SCOPE}:before`)
    expect(scopeSelector('.LexicalEditor__admonition')).toBe('.LexicalEditor__admonition')
  })
})

/** Every non-test source file in the package. */
function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'test-support' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : []
  })
}

/** Source text with comments removed, so prose cannot satisfy or trip a check. */
const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')

describe('scope class reachability', () => {
  // Scoped rules match only inside an element carrying the scope class.
  // Anything rendered outside the editor shell must carry it on its root.
  it('marks every editor-owned dialog container', () => {
    const unmarked = sourceFiles().flatMap((file) =>
      [...code(file).matchAll(/<Modal\.Container\b[^>]*>/g)]
        .filter((m) => !m[0].includes(SCOPE_CLASS))
        .map((m) => `${relative(SRC, file)}: ${m[0]}`)
    )
    expect(unmarked).toEqual([])
  })

  it('marks the root of every portal the editor creates', () => {
    const unmarked = sourceFiles()
      .filter((file) => /createPortal\(/.test(code(file)))
      .filter((file) => !code(file).includes(SCOPE_CLASS))
      .map((file) => relative(SRC, file))
    expect(unmarked).toEqual([])
  })

  it('marks the editor shell', () => {
    expect(readFileSync(join(SRC, 'field/editor-context.tsx'), 'utf8')).toContain(
      `className="editor-shell ${SCOPE_CLASS}"`
    )
  })
})
