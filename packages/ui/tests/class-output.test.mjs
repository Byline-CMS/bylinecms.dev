/**
 * Checks that hold for every `*.classes.ts` helper, whatever its shape, read
 * against the component's contract:
 *
 *   - it exports a class helper paired with its own contract and stylesheet;
 *   - a part map has exactly the contract's parts; a single function is the
 *     recipe for the `root` part;
 *   - every part's output carries its plain hook and generated class, emits
 *     only hooks and module keys the contract documents for that part (or for
 *     a part it composes), and never the text `undefined`;
 *   - every documented hook of a part can be produced by the helper;
 *   - no component reads a class map directly once its helper exists;
 *   - (build) every element of every recorded scene keeps the hooks and module
 *     keys it had before the component moved to its helper.
 */
import './helpers/css-stub.mjs'

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { contractFiles, files, loadContract, root, setInKit, src } from './helpers/css-modules.mjs'
import { MODULE_KEY_PREFIX } from './helpers/css-stub.mjs'
import { helperCases, variableCases } from './helpers/helper-cases.mjs'
import {
  badgeCases,
  buttonCases,
  caseName,
  renderReact,
  sizes,
  textAreaCases,
} from './helpers/render-dist.mjs'
import { renderScenes } from './helpers/scenes.mjs'

const source = (path) => readFileSync(resolve(src, path), 'utf8')
const load = (path) => import(pathToFileURL(resolve(src, path)).href)
const dist = resolve(root, 'dist')
const builtCSS = () =>
  files(dist)
    .filter((f) => f.endsWith('_module.css'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
const buildCheck = { skip: process.env.CSS_BUILD_CHECK !== '1' }
const baseline = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'fixtures/class-output.json'), 'utf8')
)
const helpers = files(src).filter((f) => f.endsWith('.classes.ts'))
const contracts = new Map()
for (const file of contractFiles()) {
  const contract = await loadContract(file)
  contracts.set(contract.name, contract)
}

const tokens = (classes) => classes.split(/\s+/).filter(Boolean)
const isKey = (token) => token.startsWith(MODULE_KEY_PREFIX)
const missing = (expected, actual) => expected.filter((item) => !actual.includes(item))
const ownHooks = (part) => [
  part.plainClass,
  ...Object.values(part.modifiers ?? {}).flatMap(Object.values),
]
const ownKeys = (part) => [
  ...(part.moduleClass ? [part.moduleClass] : []),
  ...Object.values(part.modifiers ?? {}).flatMap(Object.keys),
]
/** The part and every part it composes. */
const withComposed = (part) => [
  part,
  ...(part.composes ?? []).map((c) => contracts.get(c.component).parts[c.part]),
]

for (const file of helpers) {
  const name = basename(file, '.classes.ts')
  test(`${relative(src, file)}: matches its contract`, async () => {
    const exported = await import(pathToFileURL(file).href)
    const pick = (suffix) => {
      const names = Object.keys(exported).filter((key) => key.endsWith(suffix))
      assert.equal(names.length, 1, `one export ending in ${suffix}, found ${names}`)
      return exported[names[0]]
    }
    const helper = pick('Classes')
    const contract = await loadContract(file.replace('.classes.ts', '.contract.ts'))
    const { default: styles } = await import(pathToFileURL(resolve(src, contract.module)).href)

    const shape = typeof helper === 'function' ? { root: helper } : helper
    if (typeof helper === 'function')
      assert.ok(contract.parts.root, 'a recipe is for the root part')
    else assert.deepEqual(Object.keys(shape), Object.keys(contract.parts), 'one entry per part')

    for (const [partName, value] of Object.entries(shape)) {
      const part = contract.parts[partName]
      const label = `${name}.${partName}`
      const parts = withComposed(part)
      const allowedHooks = parts.flatMap(ownHooks)
      const allowedKeys = parts.flatMap(ownKeys)
      let outputs
      if (typeof value === 'function') {
        const cases = helperCases[label]
        assert.ok(cases, `${label} is a function: add its cases to tests/helpers/helper-cases.mjs`)
        outputs = [value(), value({}), ...cases.map((options) => value(options))]
      } else {
        assert.equal(typeof value, 'string', `${label} is a string or a function`)
        assert.equal(helperCases[label], undefined, `${label} is a string and takes no cases`)
        outputs = [value]
      }
      const produced = new Set()
      for (const classes of outputs) {
        assert.ok(!/undefined|null|false|\[object/.test(classes), `${label}: ${classes}`)
        const hooks = tokens(classes).filter((token) => !isKey(token))
        const keys = tokens(classes)
          .filter(isKey)
          .map((token) => token.slice(MODULE_KEY_PREFIX.length))
        assert.ok(hooks.includes(part.plainClass), `${label} has ${part.plainClass}: ${classes}`)
        if (part.moduleClass != null && Object.hasOwn(styles, part.moduleClass))
          assert.ok(keys.includes(part.moduleClass), `${label} has its generated class: ${classes}`)
        assert.deepEqual(missing(hooks, allowedHooks), [], `${label}: undocumented hook`)
        assert.deepEqual(missing(keys, allowedKeys), [], `${label}: undocumented module key`)
        assert.equal(new Set(hooks).size, hooks.length, `${label}: no repeated hook`)
        for (const hook of hooks) produced.add(hook)
      }
      assert.deepEqual(
        missing(ownHooks(part), [...produced]),
        [],
        `${label}: documented hooks the helper cannot produce`
      )
    }
  })
}

for (const file of helpers) {
  const name = basename(file, '.classes.ts')
  test(`${relative(src, file)}: returns only documented CSS variables`, async () => {
    const exported = await import(pathToFileURL(file).href)
    const names = Object.keys(exported).filter((key) => key.endsWith('Variables'))
    if (names.length === 0) {
      assert.equal(variableCases[name], undefined, `${name} has variable cases but no function`)
      return
    }
    assert.equal(names.length, 1)
    const variables = exported[names[0]]
    const contract = await loadContract(file.replace('.classes.ts', '.contract.ts'))
    const documented = Object.values(contract.parts).flatMap((part) => [
      ...(part.suppliedVariables ?? []),
      ...(part.themingVariables ?? []),
    ])
    const cases = variableCases[name]
    assert.ok(cases, `${name}: add its cases to variableCases in tests/helpers/helper-cases.mjs`)
    const produced = new Set()
    for (const options of [undefined, {}, ...cases]) {
      const result = variables(options)
      for (const [key, value] of Object.entries(result)) {
        assert.match(key, /^--[a-z][a-z0-9-]*$/, `${name}: ${key}`)
        assert.equal(typeof value, 'string', `${name}: ${key} is a string`)
        assert.ok(value !== '' && !/undefined|null|NaN/.test(value), `${name}: ${key}: ${value}`)
        // A token the kit defines (`--ring-color`) is the kit's to reassign and
        // is not listed in a contract; anything else must be.
        assert.ok(
          documented.includes(key) || setInKit.has(key),
          `${name}: ${key} is neither in the contract nor a kit token`
        )
        produced.add(key)
      }
    }
    assert.ok(produced.size > 0, `${name}: the cases set no variable`)
  })
}

test('variable helpers return exactly the variables their options ask for', async () => {
  for (const [file, fn, name] of [
    ['loaders/ellipses.classes.ts', 'loaderEllipsisVariables', 'ellipsis'],
    ['loaders/ring.classes.ts', 'loaderRingVariables', 'ring'],
    ['loaders/spinner.classes.ts', 'loaderSpinnerVariables', 'spinner'],
  ]) {
    const variables = (await load(file))[fn]
    const size = `--loader-${name}-size`
    const color = `--loader-${name}-color`
    assert.deepEqual(variables(), {}, `${fn}()`)
    assert.deepEqual(variables({}), {}, `${fn}({})`)
    assert.deepEqual(variables({ size: undefined, color: undefined }), {})
    assert.deepEqual(variables({ color: '' }), {}, 'an empty colour sets nothing')
    assert.deepEqual(variables({ size: 24 }), { [size]: '24px' }, 'a number is pixels')
    assert.deepEqual(variables({ size: 0 }), { [size]: '0px' }, 'zero is a size')
    assert.deepEqual(variables({ size: '2rem' }), { [size]: '2rem' }, 'a string is used as given')
    assert.deepEqual(variables({ color: 'red' }), { [color]: 'red' }, 'colour alone')
    assert.deepEqual(
      variables({ size: '1.5em', color: 'var(--primary-500)' }),
      { [size]: '1.5em', [color]: 'var(--primary-500)' },
      'both'
    )
  }
  const { comboButtonVariables } = await load('components/button/combo-button.classes.ts')
  assert.deepEqual(comboButtonVariables(), { '--ring-color': 'var(--ring-primary)' })
  assert.deepEqual(comboButtonVariables({}), { '--ring-color': 'var(--ring-primary)' })
  for (const intent of ['primary', 'secondary', 'noeffect', 'success', 'info', 'warning', 'danger'])
    assert.deepEqual(comboButtonVariables({ intent }), { '--ring-color': `var(--ring-${intent})` })
})

test('components pass their own part hooks to the shared children they render', () => {
  const input = source('components/inputs/input.tsx')
  assert.ok(input.includes('className={inputClasses.label}'), 'React Input label')
  assert.ok(input.includes('className={inputClasses.helpText}'), 'React Input help text')
  assert.ok(
    source('components/inputs/checkbox.tsx').includes('className={checkboxClasses.errorText}'),
    'React Checkbox error text'
  )
})

test('rendered parts carry their parent hook and the disabled state', buildCheck, async () => {
  const { createElement: h } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const kit = await import(pathToFileURL(resolve(src, '../dist/react.js')).href)
  const render = (element) => renderToStaticMarkup(element)
  const classOf = (html, tag) =>
    (html.match(new RegExp(`<${tag}\\b[^>]*?\\sclass="([^"]*)"`)) ?? [])[1]

  const input = render(h(kit.Input, { id: 'i', name: 'i', label: 'L', helpText: 'help' }))
  for (const hook of ['byline-label', 'byline-input-label'])
    assert.ok(classOf(input, 'label').split(' ').includes(hook), `Input label has ${hook}`)
  for (const hook of ['byline-help-text', 'byline-input-help-text'])
    assert.ok(classOf(input, 'p').split(' ').includes(hook), `Input help text has ${hook}`)

  // A label takes the size of its field; on its own it has no size class.
  for (const size of ['sm', 'md', 'lg']) {
    const sized = render(h(kit.Input, { id: 'i', name: 'i', label: 'L', inputSize: size }))
    assert.ok(classOf(sized, 'label').split(' ').includes(`byline-label-${size}`), `Input ${size}`)
    const auto = render(
      h(kit.Autocomplete, { id: 'a', label: 'L', items: [], inputSize: size }, () => null)
    )
    assert.ok(
      classOf(auto, 'label').split(' ').includes(`byline-label-${size}`),
      `Autocomplete ${size}`
    )
  }
  assert.ok(classOf(input, 'label').split(' ').includes('byline-label-md'), 'Input defaults to md')
  const bare = render(h(kit.Label, { id: 'l', htmlFor: 'l', label: 'L' }))
  assert.ok(!/byline-label-(sm|md|lg)/.test(bare), 'a Label on its own has no size class')
  const textArea = render(h(kit.TextArea, { id: 't', name: 't', rows: 2, label: 'L' }))
  assert.ok(!/byline-label-(sm|md|lg)/.test(textArea), 'a TextArea has no size to pass')

  const checkbox = render(
    h(kit.Checkbox, { id: 'c', name: 'c', label: 'L', error: true, errorText: 'bad' })
  )
  for (const hook of ['byline-error-text', 'byline-checkbox-error-text'])
    assert.ok(classOf(checkbox, 'p').split(' ').includes(hook), `Checkbox error text has ${hook}`)

  // A chip rendered as another element has no native `disabled`; its disabled
  // styles match `data-disabled`.
  const tagOf = (html) => html.match(/^<[^>]*>/)[0]
  const span = tagOf(render(h(kit.Chip, { disabled: true, render: h('span') }, 'x')))
  assert.match(span, /^<span\b/)
  assert.match(span, /\sdata-disabled=""/)
  assert.match(span, /\saria-disabled="true"/)
  assert.match(span, /\sclass="[^"]*\bdisabled\b/)
  assert.ok(!/\sdisabled=""/.test(span), 'no native attribute on a span')
  const button = tagOf(render(h(kit.Chip, { disabled: true }, 'x')))
  assert.match(button, /\sdisabled=""/, 'a button keeps the native attribute')
  assert.match(button, /\sdata-disabled=""/)
  for (const enabled of [h(kit.Chip, null, 'x'), h(kit.Chip, { render: h('span') }, 'x')])
    assert.ok(!/data-disabled/.test(tagOf(render(enabled))), 'no data-disabled when enabled')
})

test('an Alert renders for every intent, with or without an icon for it', buildCheck, async () => {
  const { createElement: h } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { Alert } = await import(pathToFileURL(resolve(src, '../dist/react.js')).href)
  for (const intent of ['primary', 'secondary', 'noeffect', 'success', 'info', 'warning', 'danger'])
    for (const title of [undefined, 'Title']) {
      const html = renderToStaticMarkup(h(Alert, { intent, title }, 'message'))
      assert.match(html, new RegExp(`byline-alert-${intent}\\b`), `${intent} renders`)
      // `noeffect` is neutral and has no status icon; every other intent has one.
      assert.equal(html.includes('byline-alert-icon'), intent !== 'noeffect', `${intent} icon`)
      assert.ok(html.includes('byline-alert-close'), `${intent} keeps its close button`)
    }
})

test('helper cases name parts that exist', () => {
  const names = helpers.map((file) => basename(file, '.classes.ts'))
  for (const label of Object.keys(helperCases))
    assert.ok(names.includes(label.split('.')[0]), `${label}: no such helper`)
})

test('no component reads a class map directly once its helper exists', () => {
  const withHelper = new Set(helpers.map((file) => file.replace(/\.classes\.ts$/, '.module.css')))
  const sources = files(src).filter(
    (f) => /\.(tsx?)$/.test(f) && !/\.(classes|contract|stories)\.tsx?$/.test(f)
  )
  for (const file of sources) {
    const code = readFileSync(file, 'utf8')
    for (const [, specifier] of code.matchAll(/from\s+['"]([^'"]+\.module\.css)['"]/g))
      assert.ok(
        !withHelper.has(resolve(dirname(file), specifier)),
        `${relative(src, file)} imports ${specifier}; use its class helper`
      )
  }
})

test(
  'rendered components keep the hooks and module keys recorded for them',
  buildCheck,
  async () => {
    const rendered = await renderScenes()
    assert.equal(baseline.revision, 'ef19ff98')
    assert.deepEqual(Object.keys(rendered).sort(), Object.keys(baseline.scenes).sort())
    const css = builtCSS()
    for (const [name, before] of Object.entries(baseline.scenes)) {
      const after = rendered[name]
      assert.ok(after, `scene ${name} still renders`)
      assert.deepEqual(
        after.map((element) => element.tag),
        before.map((element) => element.tag),
        `${name}: same elements`
      )
      before.forEach((element, index) => {
        const now = after[index]
        const where = `${name} <${element.tag}> #${index} (${now.hooks.join(' ')})`
        assert.deepEqual(missing(element.hooks, now.hooks), [], `${where}: lost a hook`)
        assert.deepEqual(missing(element.keys, now.keys), [], `${where}: lost a module key`)
        assert.ok(!now.hooks.some((hook) => /undefined|null|false/.test(hook)), where)
        now.generated.forEach((generated) => {
          assert.ok(css.includes(`.${generated}`), `${where}: .${generated} is in no stylesheet`)
        })
      })
    }
  }
)

// Keep this inventory independent of discovery. Removing a helper and its
// contract together must fail, even for a component with no SSR output.
const expected = [
  'components/accordion/accordion',
  'components/avatar/avatar',
  'components/badge/badge',
  'components/button/button',
  'components/button/button-group',
  'components/button/combo-button',
  'components/button/control-buttons',
  'components/button/copy-button',
  'components/card/card',
  'components/chips/chip',
  'components/container/container',
  'components/dropdown/dropdown',
  'components/hamburger/hamburger',
  'components/inputs/autocomplete',
  'components/inputs/checkbox',
  'components/inputs/checkbox-group',
  'components/inputs/error-text',
  'components/inputs/help-text',
  'components/inputs/input',
  'components/inputs/input-adornment',
  'components/inputs/input-password',
  'components/inputs/label',
  'components/inputs/radio-group',
  'components/inputs/select',
  'components/inputs/text-area',
  'components/notifications/alert',
  'components/notifications/toast',
  'components/pager/pagination',
  'components/scroll-area/scroll-area',
  'components/scroll-to-top/scroll-to-top',
  'components/section/section',
  'components/shimmer/shimmer',
  'components/table/table',
  'components/tabs/tabs',
  'components/tooltip/tooltip',
  'loaders/ellipses',
  'loaders/ring',
  'loaders/spinner',
  'widgets/datepicker/datepicker',
  'widgets/drawer/drawer',
  'widgets/modal/modal',
  'widgets/timeline/timeline',
]

test('the inventory matches every contract, helper and corresponding stylesheet', async () => {
  for (const suffix of ['.contract.ts', '.classes.ts']) {
    const stems = files(src)
      .filter((file) => file.endsWith(suffix))
      .map((file) => relative(src, file).slice(0, -suffix.length))
      .sort()
    assert.deepEqual(stems, expected, suffix)
  }
  for (const stem of expected) {
    const contract = await loadContract(resolve(src, `${stem}.contract.ts`))
    assert.equal(contract.module, `${stem}.module.css`)
  }
  assert.equal(contracts.size, expected.length)
})

test('Byline keeps its portal hooks and Drawer viewport', async () => {
  const { drawerClasses } = await load('widgets/drawer/drawer.classes.ts')
  assert.equal(drawerClasses.viewport, 'byline-drawer-viewport module:viewport')
  assert.match(
    source('widgets/drawer/drawer.tsx'),
    /<BaseDrawer.Viewport className=\{drawerClasses.viewport\}>/
  )
  assert.match(
    source('components/notifications/toast.tsx'),
    /cx\('byline-toast', toastClasses.root\)/
  )
})

test('built contracts and class maps agree with their sources', buildCheck, async () => {
  for (const stem of expected) {
    const contract = await loadContract(resolve(src, `${stem}.contract.ts`))
    assert.deepEqual(await loadContract(resolve(dist, `${stem}.contract.js`)), contract, stem)
    const { default: stub } = await import(pathToFileURL(resolve(src, contract.module)).href)
    const { default: compiled } = await import(
      pathToFileURL(resolve(dist, `${stem}.module.js`)).href
    )
    assert.deepEqual(Object.keys(stub).sort(), Object.keys(compiled).sort(), stem)
  }
})
const split = (classes) => ({
  hooks: tokens(classes).filter((t) => !t.startsWith(MODULE_KEY_PREFIX)),
  keys: tokens(classes)
    .filter((t) => t.startsWith(MODULE_KEY_PREFIX))
    .map((t) => t.slice(MODULE_KEY_PREFIX.length)),
})
test('buttonClasses keeps the recorded hooks and module keys', async () => {
  const { buttonClasses } = await load('components/button/button.classes.ts')
  for (const props of buttonCases) {
    const before = baseline.react.Button[caseName(props)]
    const after = split(buttonClasses(props))
    assert.deepEqual(missing(before.hooks, after.hooks), [], `hooks for ${caseName(props)}`)
    assert.deepEqual(missing(before.keys, after.keys), [], `module keys for ${caseName(props)}`)
  }
})

test('buttonClasses emits only documented hooks, and a hook for every choice', async () => {
  const { buttonClasses } = await load('components/button/button.classes.ts')
  const { buttonContract } = await load('components/button/button.contract.ts')
  const { plainClass, modifiers } = buttonContract.parts.root
  const documented = [plainClass, ...Object.values(modifiers).flatMap(Object.values)]
  for (const props of [...buttonCases, { shape: 'square' }, { shape: 'round' }]) {
    const { hooks } = split(buttonClasses(props))
    assert.ok(hooks.includes(plainClass))
    assert.deepEqual(missing(hooks, documented), [], `undocumented hook for ${caseName(props)}`)
  }
  assert.ok(split(buttonClasses({ fullWidth: true })).hooks.includes('byline-button-full-width'))
  assert.ok(split(buttonClasses({ shape: 'square' })).hooks.includes('byline-button-square'))
  assert.deepEqual(split(buttonClasses({ shape: 'round' })).keys.slice(-1), ['round'])
})

test('modalClasses gives every part its recorded hook and module key', async () => {
  const { modalClasses } = await load('widgets/modal/modal.classes.ts')
  const { modalContract } = await load('widgets/modal/modal.contract.ts')
  assert.deepEqual(Object.keys(modalClasses), Object.keys(modalContract.parts))
  for (const [part, classes] of Object.entries(modalClasses)) {
    const before = baseline.react.Modal[part]
    const after = split(classes)
    // `prose` on the header is the React component's own addition.
    const hooks = before.hooks.filter((hook) => hook.startsWith('byline-'))
    assert.deepEqual(after.hooks, hooks, `hooks for ${part}`)
    assert.deepEqual(after.keys, before.keys, `module key for ${part}`)
    assert.equal(after.hooks[0], modalContract.parts[part].plainClass)
  }
})

test('modalClasses pairs each public hook with its module key', async () => {
  const { modalClasses } = await load('widgets/modal/modal.classes.ts')
  assert.deepEqual(
    { ...modalClasses },
    {
      backdrop: 'byline-modal-backdrop module:backdrop',
      wrapper: 'byline-modal-wrapper module:modal-wrapper',
      container: 'byline-modal-container module:modal-container',
      header: 'byline-modal-header module:modal-header',
      content: 'byline-modal-content module:modal-content',
      actions: 'byline-modal-actions module:modal-actions',
    }
  )
})

test('badgeClasses keeps the recorded output and defaults to the primary intent', async () => {
  const { badgeClasses } = await load('components/badge/badge.classes.ts')
  const { badgeContract } = await load('components/badge/badge.contract.ts')
  for (const props of badgeCases) {
    const before = baseline.react.Badge[caseName(props)]
    assert.deepEqual(split(badgeClasses(props)), before, `Badge ${caseName(props)}`)
  }
  assert.equal(badgeClasses(), badgeClasses({ intent: 'primary' }))
  assert.equal(badgeClasses({}), badgeClasses({ intent: 'primary' }))
  assert.equal(badgeClasses({ intent: undefined }), badgeClasses({ intent: 'primary' }))
  assert.equal(
    badgeClasses({ intent: 'danger' }),
    'byline-badge byline-badge-danger module:badge module:danger'
  )
  assert.deepEqual(
    Object.keys(badgeContract.parts.root.modifiers.intent),
    badgeCases.flatMap((props) => props.intent ?? [])
  )
})

test('selectClasses takes the public size and hides the popup module key', async () => {
  const { selectClasses } = await load('components/inputs/select.classes.ts')
  const { selectContract } = await load('components/inputs/select.contract.ts')
  assert.deepEqual(Object.keys(selectClasses), Object.keys(selectContract.parts))
  assert.equal(selectClasses.popup(), 'byline-select-popup module:popup')
  assert.equal(selectClasses.popup({}), 'byline-select-popup module:popup')
  for (const size of sizes)
    assert.equal(
      selectClasses.popup({ size }),
      `byline-select-popup byline-select-popup-${size} module:popup module:popup-${size}`
    )
  // The module key is not an accepted value: `size` is the public option.
  assert.equal(selectClasses.popup({ size: 'popup-sm' }), selectClasses.popup())
  for (const [part, value] of Object.entries(selectClasses)) {
    // The container was the React component's own hook before it became a part.
    const before = baseline.react.Select[part] ?? {
      hooks: ['byline-select-container'],
      keys: [],
    }
    const after = split(part === 'popup' ? value({ size: 'lg' }) : value)
    const keys = before.keys.map((key) => key.replace('<size>', 'lg'))
    assert.deepEqual(missing(before.hooks, after.hooks), [], `hooks for ${part}`)
    assert.deepEqual(after.keys, keys, `module keys for ${part}`)
    assert.equal(after.hooks[0], selectContract.parts[part].plainClass)
  }
})

test('textAreaClasses composes the Input classes and never emits "undefined"', async () => {
  const { textAreaClasses } = await load('components/inputs/text-area.classes.ts')
  const { textAreaContract } = await load('components/inputs/text-area.contract.ts')
  const { inputContract } = await load('components/inputs/input.contract.ts')
  const documented = [textAreaContract.parts.root, inputContract.parts.root].flatMap((part) => [
    part.plainClass,
    ...Object.values(part.modifiers).flatMap(Object.values),
  ])
  for (const props of textAreaCases) {
    const classes = textAreaClasses(props)
    const name = caseName(props)
    assert.ok(!/undefined|null|false/.test(classes), `${name}: ${classes}`)
    const before = baseline.react.TextArea[name]
    const after = split(classes)
    // `byline-text-area-<intent>` is not a documented hook: the intent
    // belongs to the composed Input. The React component keeps emitting it.
    const hooks = before.hooks.filter((hook) => documented.includes(hook))
    assert.deepEqual(missing(hooks, after.hooks), [], `hooks for ${name}`)
    assert.deepEqual(missing(before.keys, after.keys), [], `module keys for ${name}`)
    assert.deepEqual(missing(after.keys, before.keys), [], `no new module keys for ${name}`)
    assert.deepEqual(missing(after.hooks, documented), [], `undocumented hook for ${name}`)
    const variant = props.variant ?? 'outlined'
    const intent = props.intent ?? 'primary'
    for (const hook of [
      'byline-input',
      `byline-input-${variant}`,
      `byline-input-${intent}`,
      'byline-text-area',
      `byline-text-area-${variant}`,
    ])
      assert.ok(after.hooks.includes(hook), `${name} has ${hook}`)
    assert.equal(after.hooks.includes('byline-input-error'), props.error === true)
  }
  // The compiled text-area map has no `filled` or `outlined` key.
  assert.ok(!split(textAreaClasses({ variant: 'filled' })).keys.includes('text-area-filled'))
  assert.equal(
    textAreaClasses({ variant: 'filled' }),
    'byline-input byline-input-filled byline-input-primary module:input module:filled module:primary byline-text-area byline-text-area-filled module:text-area'
  )
})

test('helpers and contracts reach no package, in types or at run time', () => {
  // Include type imports so the shared implementation stays independent of React.
  const reach = (file, seen = new Set()) => {
    if (seen.has(file)) return seen
    seen.add(file)
    const code = readFileSync(file, 'utf8')
    for (const [, specifier] of code.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)) {
      if (specifier.endsWith('.css')) continue
      assert.ok(
        specifier.startsWith('.'),
        `${relative(src, file)} imports "${specifier}"; the class helpers reach it`
      )
      reach(resolve(dirname(file), specifier.replace(/\.js$/, '.ts')), seen)
    }
    return seen
  }
  const roots = files(src).filter((f) => /\.(classes|contract)\.ts$/.test(f))
  assert.equal(roots.length, expected.length * 2)
  for (const file of roots) reach(file)
})

test('every helper is built on the factory, and the factory is not published', () => {
  const helpers = files(src).filter((f) => f.endsWith('.classes.ts'))
  assert.equal(helpers.length, expected.length)
  for (const helper of helpers)
    assert.match(readFileSync(helper, 'utf8'), /createPartClasses\(/, relative(src, helper))
  assert.ok(!source('react.ts').includes('part-classes'), 'not exported from the React entry')
})

test('React components build their classes from the helpers', () => {
  assert.ok(source('components/badge/badge.tsx').includes('badgeClasses({ intent })'))
  const select = source('components/inputs/select.tsx')
  for (const use of [
    'className={selectClasses.positioner}',
    'className={selectClasses.popup({ size })}',
    'className={selectClasses.list}',
    'className={selectClasses.scrollArrow}',
    'cx(selectClasses.item, className)',
    'className={selectClasses.itemIndicator}',
    'cx(selectClasses.container, containerClassName)',
  ])
    assert.ok(select.includes(use), `Select has ${use}`)
  assert.ok(!select.includes('select.module.css'), 'Select reads classes through the helper only')
  assert.match(
    source('components/button/button.tsx'),
    /buttonClasses\(\{ variant, size, intent, fullWidth \}\)/
  )
  const iconButton = source('components/button/icon-button.tsx')
  for (const hook of ["'icon-button'", "'byline-button-square'", "'byline-button-round'"])
    assert.ok(iconButton.includes(hook), `IconButton emits ${hook}`)
  const modal = source('widgets/modal/modal.tsx')
  assert.ok(modal.includes('className={modalClasses.backdrop}'))
  assert.ok(modal.includes('className={modalClasses.wrapper}'))
  for (const part of ['container', 'header', 'content', 'actions'])
    assert.ok(
      source(`widgets/modal/modal-${part}.tsx`).includes(`modalClasses.${part}`),
      `Modal ${part} uses modalClasses.${part}`
    )
  assert.ok(source('widgets/modal/modal-header.tsx').includes("'prose'"), 'header keeps prose')
})

test(
  'built React components keep the recorded output and match their stylesheets',
  buildCheck,
  async () => {
    const rendered = await renderReact()
    const sheet = (name) => readFileSync(resolve(dist, `${name}_module.css`), 'utf8')
    const css = {
      Button: sheet('components/button/button'),
      IconButton: sheet('components/button/button'),
      Modal: sheet('widgets/modal/modal'),
      Badge: sheet('components/badge/badge'),
      TextArea: sheet('components/inputs/input') + sheet('components/inputs/text-area'),
    }
    for (const [component, cases] of Object.entries(rendered))
      for (const [name, after] of Object.entries(cases)) {
        const before = baseline.react[component][name]
        assert.deepEqual(missing(before.hooks, after.hooks), [], `${component} ${name} hooks`)
        assert.deepEqual(missing(before.keys, after.keys), [], `${component} ${name} module keys`)
        for (const generated of after.generated)
          assert.ok(css[component].includes(`.${generated}`), `${component} ${name}: .${generated}`)
      }
    assert.ok(rendered.IconButton['{}'].hooks.includes('byline-button-round'))
    assert.ok(rendered.IconButton['{"square":true}'].hooks.includes('byline-button-square'))
  }
)
