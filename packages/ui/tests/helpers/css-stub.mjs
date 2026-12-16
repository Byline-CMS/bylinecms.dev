/**
 * Lets node import kit modules that import CSS.
 *
 *   - `*.module.css` (source) resolves to a map whose values are `module:<key>`,
 *     so a test can see which module keys a recipe selected. The map has the
 *     keys the compiler would give it and no others: a class whose rules are
 *     all empty has none, and reading it yields `undefined`, as it does in the
 *     built package. A build check compares these keys with the compiled maps.
 *   - any other `.css` (the compiled sheets imported by dist class maps)
 *     resolves to an empty module.
 *   - a relative `./x.js` specifier with no file falls back to `./x.ts`, the way
 *     the bundler resolves the kit's source imports.
 */
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

import postcss from 'postcss'

export const MODULE_KEY_PREFIX = 'module:'

const camel = (key) => key.replace(/-+([a-z0-9])/gi, (_, letter) => letter.toUpperCase())

/**
 * The keys of a module's compiled map: its local classes that have
 * declarations, and its local keyframe names, which the compiler hashes and
 * exports in the same map.
 */
export function moduleKeys(file) {
  const keys = new Set()
  const sheet = postcss.parse(readFileSync(file, 'utf8'), { from: file })
  sheet.walkAtRules(/keyframes$/, (rule) => {
    if (!/^:?global\(/.test(rule.params)) keys.add(rule.params.trim())
  })
  sheet.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return
    if (!rule.some((node) => node.type === 'decl')) return
    for (const selector of rule.selectors) {
      const local = selector.replace(/:global\(((?:[^()]|\([^()]*\))*)\)/g, '')
      for (const [, name] of local.matchAll(/\.([A-Za-z_][\w-]*)/g)) keys.add(name)
    }
  })
  return [...keys]
}

/** Kebab-case classes are also listed under a camel-case key, as the compiler does. */
const moduleMap = (file) => {
  const entries = moduleKeys(file).flatMap((key) => {
    const value = MODULE_KEY_PREFIX + key
    return camel(key) === key
      ? [[key, value]]
      : [
          [key, value],
          [camel(key), value],
        ]
  })
  return `export default ${JSON.stringify(Object.fromEntries(entries))}`
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('.css')) {
      const url = new URL(specifier, context.parentURL).href
      return { url, shortCircuit: true, format: 'module' }
    }
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL) {
      const js = new URL(specifier, context.parentURL)
      if (js.protocol === 'file:' && !existsSync(fileURLToPath(js))) {
        const ts = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
        if (existsSync(fileURLToPath(ts))) return nextResolve(ts.href, context)
      }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.module.css'))
      return { format: 'module', source: moduleMap(fileURLToPath(url)), shortCircuit: true }
    if (url.endsWith('.css')) return { format: 'module', source: 'export {}', shortCircuit: true }
    return nextLoad(url, context)
  },
})
