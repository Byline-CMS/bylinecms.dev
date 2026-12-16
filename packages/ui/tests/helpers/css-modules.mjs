import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import postcss from 'postcss'

export const root = resolve(import.meta.dirname, '../..')
export const src = resolve(root, 'src')

export const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })

export const parse = (file) => postcss.parse(readFileSync(file, 'utf8'), { from: file })

// Fresh expressions on every use: a shared /g regex keeps `lastIndex` between
// `.test()` calls and would answer differently for the same selector.
const globalWrapper = () => /:global\(((?:[^()]|\([^()]*\))*)\)/g
const className = () => /\.([A-Za-z_][\w-]*)/g

/** True when the selector names a module class, i.e. a class outside `:global()`. */
export const isModuleSelector = (selector) =>
  className().test(selector.replace(globalWrapper(), ''))

/**
 * A rule's selectors with CSS nesting resolved against its ancestors, so
 * `.content, :global(.x) { &[data-open] {} }` yields `.content[data-open]` and
 * `:global(.x)[data-open]`.
 */
export function resolvedSelectors(rule) {
  const own = rule.selectors
  if (rule.parent?.type !== 'rule') return own
  return resolvedSelectors(rule.parent).flatMap((parent) =>
    own.map((child) => (child.includes('&') ? child.replaceAll('&', parent) : `${parent} ${child}`))
  )
}

/** Style rules of a sheet, excluding keyframe steps. */
export function styleRules(sheet) {
  const rules = []
  sheet.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return
    rules.push(rule)
  })
  return rules
}

/** The exported contract object of a `*.contract.ts` file. */
export async function loadContract(file) {
  const exported = await import(pathToFileURL(file).href)
  return Object.values(exported).find((value) => value?.parts && value?.module)
}

export const contractFiles = () => files(src).filter((f) => f.endsWith('.contract.ts'))

/**
 * What a contract says about its classes:
 *   plainOf     module class key -> plain class
 *   partOf      plain class -> the part it is the class of, or the first part
 *               that documents it as a modifier
 *   rootParts   plain class -> part name, for part classes only
 *   modifierOn  modifier plain class -> the parts that document it. A modifier
 *               can be shared: a size or variant class used on several parts.
 */
export function classIndex(contract) {
  const plainOf = new Map()
  const partOf = new Map()
  const rootParts = new Map()
  const modifierOn = new Map()
  for (const [partName, part] of Object.entries(contract.parts)) {
    if (part.moduleClass != null) plainOf.set(part.moduleClass, part.plainClass)
    partOf.set(part.plainClass, partName)
    rootParts.set(part.plainClass, partName)
  }
  for (const [partName, part] of Object.entries(contract.parts))
    for (const option of Object.values(part.modifiers ?? {}))
      for (const [moduleClass, plainClass] of Object.entries(option)) {
        plainOf.set(moduleClass, plainClass)
        if (!partOf.has(plainClass)) partOf.set(plainClass, partName)
        if (!modifierOn.has(plainClass)) modifierOn.set(plainClass, new Set())
        modifierOn.get(plainClass).add(partName)
      }
  return { plainOf, partOf, rootParts, modifierOn }
}

const COMPOUND_SPLIT = /(\s*[>+~]\s*|\s+)/
const simpleSelectors = (compound) =>
  compound.match(/\.[\w-]+|\[[^\]]*\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|[\w-]+|\*|&/g) ?? []

/**
 * A selector in a form two equivalent selectors share: `:global()` unwrapped,
 * whitespace normalised, classes sorted within each compound, and a part's own
 * class dropped where the compound also names one of that part's modifiers
 * (`.byline-button.byline-button-square` and `.byline-button-square`
 * are the same hook: the modifier is only used on its part).
 */
export function canonical(selector, { rootParts, modifierOn }) {
  return selector
    .replace(globalWrapper(), '$1')
    .trim()
    .split(COMPOUND_SPLIT)
    .map((piece) => {
      if (COMPOUND_SPLIT.test(piece) || piece === '')
        return piece.trim() === '' ? ' ' : piece.trim()
      const simple = simpleSelectors(piece)
      let classes = simple.filter((s) => s.startsWith('.')).map((s) => s.slice(1))
      const rest = simple.filter((s) => !s.startsWith('.'))
      const hasModifierOf = (rootClass) =>
        classes.some((c) => modifierOn.get(c)?.has(rootParts.get(rootClass)))
      classes = classes.filter((c) => !(rootParts.has(c) && hasModifierOf(c))).sort()
      return [...classes.map((c) => `.${c}`), ...rest].join('')
    })
    .join('')
}

/**
 * The plain-class selector a module selector should be paired with: every
 * module class replaced by the plain class the contract gives it. Returns the
 * unmapped class names instead when the contract does not cover one.
 */
export function expectedPlain(selector, { plainOf }) {
  const unmapped = []
  const outside = []
  // Keep `:global()` groups as they are; translate only what is outside them.
  const kept = selector.replace(globalWrapper(), (match) => {
    outside.push(match)
    return `@@${outside.length - 1}@@`
  })
  const translated = kept.replace(className(), (match, name) => {
    if (plainOf.has(name)) return `.${plainOf.get(name)}`
    unmapped.push(name)
    return match
  })
  const restored = translated.replace(/@@(\d+)@@/g, (_, i) => outside[Number(i)])
  return { selector: restored, unmapped }
}

/**
 * Module selectors of a sheet that have no equivalent plain-class selector in
 * the same rule, as `{ line, selector, reason }`.
 */
export function plainClassGaps(sheet, contract) {
  const index = classIndex(contract)
  const gaps = []
  for (const rule of styleRules(sheet)) {
    const selectors = resolvedSelectors(rule)
    const plain = new Set(
      selectors.filter((s) => !isModuleSelector(s)).map((s) => canonical(s, index))
    )
    for (const selector of selectors.filter(isModuleSelector)) {
      const expected = expectedPlain(selector, index)
      const line = rule.source?.start?.line
      if (expected.unmapped.length > 0)
        gaps.push({
          line,
          selector,
          reason: `no plain class documented for .${expected.unmapped.join(', .')}`,
        })
      else if (!plain.has(canonical(expected.selector, index)))
        gaps.push({ line, selector, reason: `expected ${expected.selector} in the same rule` })
    }
  }
  return gaps
}

/**
 * Plain-class selectors that match no module selector in their rule, as
 * `{ line, selector }`. These style hand-written markup differently from the
 * component, usually through a class that is not a documented hook
 * (`.byline-toast-viewport.top-right` for `.viewport.top-right`).
 */
export function strayPlainSelectors(sheet, contract) {
  const index = classIndex(contract)
  const stray = []
  for (const rule of styleRules(sheet)) {
    const selectors = resolvedSelectors(rule)
    const expected = new Set(
      selectors
        .filter(isModuleSelector)
        .map((s) => expectedPlain(s, index))
        .filter((e) => e.unmapped.length === 0)
        .map((e) => canonical(e.selector, index))
    )
    for (const selector of selectors)
      if (
        !isModuleSelector(selector) &&
        /\.byline-/.test(selector) &&
        !expected.has(canonical(selector, index))
      )
        stray.push({ line: rule.source?.start?.line, selector })
  }
  return stray
}

/** Attributes that select a theme context, not a part's state. */
export const contextAttributes = new Set(['data-theme'])

const all = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[1])
const unwrap = (selector) => selector.replace(/:global\(((?:[^()]|\([^()]*\))*)\)/g, '$1')
const compounds = (selector) =>
  unwrap(selector)
    .split(/\s*[>+~]\s*|\s+/)
    .filter(Boolean)

/** Every custom property any kit stylesheet sets. */
export const setInKit = new Set()
for (const file of files(src).filter((f) => f.endsWith('.css')))
  parse(file).walkDecls(/^--/, (decl) => setInKit.add(decl.prop))

/**
 * What a stylesheet actually asks of each part: `states` and `variables` by
 * part name, plus problems that belong to no part.
 */
export function readStylesheet(sheet, contract) {
  const { rootParts, modifierOn } = classIndex(contract)
  const found = Object.fromEntries(
    Object.keys(contract.parts).map((name) => [
      name,
      { states: new Set(), descendantStates: new Set(), variables: new Set() },
    ])
  )
  const problems = []
  // Variables read inside each @keyframes, charged to the parts that run it.
  const keyframeVariables = new Map()
  sheet.walkAtRules(/keyframes$/, (atRule) => {
    const variables = new Set()
    atRule.walkDecls((decl) => {
      for (const variable of all(decl.value, /var\(\s*(--[\w-]+)/g)) variables.add(variable)
    })
    keyframeVariables.set(atRule.params.trim(), variables)
  })
  for (const rule of styleRules(sheet)) {
    const plain = resolvedSelectors(rule).filter((s) => !isModuleSelector(s))
    const touched = new Set()
    for (const selector of plain)
      for (const compound of compounds(selector)) {
        // The parts a compound is about: the ones whose own class it names, or,
        // where it names only modifiers, the parts those modifiers are used on.
        const classes = all(compound, /\.([\w-]+)/g)
        const named = classes.map((c) => rootParts.get(c)).filter(Boolean)
        const parts = new Set(
          named.length > 0 ? named : classes.flatMap((c) => [...(modifierOn.get(c) ?? [])])
        )
        for (const part of named)
          for (const c of classes)
            if (modifierOn.has(c) && !modifierOn.get(c).has(part))
              problems.push(
                `${part}: .${c} is used on this part, but the contract documents it on ${[...modifierOn.get(c)].join(', ')} only`
              )
        for (const part of parts) touched.add(part)
        // An attribute inside `:has()` is asked of an element within the part,
        // not of the part: `.wrapper:has([data-popup-open])`.
        const has = /:has\(((?:[^()]|\([^()]*\))*)\)/g
        const within = all(compound, has).join(' ')
        const own = compound.replace(has, '')
        for (const attribute of all(own, /\[(data-[\w-]+)/g)) {
          if (parts.size > 0) for (const part of parts) found[part].states.add(attribute)
          else if (!contextAttributes.has(attribute))
            problems.push(`${attribute} is read outside any part: ${selector}`)
        }
        for (const attribute of all(within, /\[(data-[\w-]+)/g)) {
          if (parts.size > 0) for (const part of parts) found[part].descendantStates.add(attribute)
          else problems.push(`${attribute} is read outside any part: ${selector}`)
        }
      }
    rule.each((node) => {
      if (node.type !== 'decl') return
      const read = all(node.value, /var\(\s*(--[\w-]+)/g)
      if (/^animation(-name)?$/.test(node.prop))
        for (const [name, variables] of keyframeVariables)
          if (new RegExp(`(^|[\\s,])${name}([\\s,]|$)`).test(node.value)) read.push(...variables)
      for (const variable of read) {
        if (setInKit.has(variable)) continue
        if (touched.size === 0) problems.push(`${variable} is read outside any part`)
        for (const part of touched) found[part].variables.add(variable)
      }
    })
  }
  return { found, problems }
}
