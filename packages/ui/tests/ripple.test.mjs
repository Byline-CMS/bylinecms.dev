import assert from 'node:assert/strict'
import { test } from 'node:test'

const { Ripple } = await (process.env.CSS_BUILD_CHECK === '1'
  ? import('../dist/lib/ripple.js')
  : import('../src/lib/ripple.ts'))

// Each button has its own document and motion preference, as in an iframe.
// No browser globals or timers are needed to drive the animation.
function button({ position = 'static', reducedMotion = false, disabled, optOut, parent } = {}) {
  const children = []
  const ownerDocument = {
    defaultView: {
      getComputedStyle: (element) => ({ position: element.style.position ?? position }),
      matchMedia: (query) => ({
        matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
      }),
    },
    createElement(tag) {
      assert.equal(tag, 'span')
      const animation = Promise.withResolvers()
      return {
        ownerDocument,
        classList: new Set(),
        style: {},
        animation,
        animate: () => ({ finished: animation.promise }),
        remove() {
          const index = children.indexOf(this)
          if (index !== -1) children.splice(index, 1)
        },
      }
    },
  }
  return {
    ownerDocument,
    children,
    style: {},
    offsetWidth: 100,
    offsetHeight: 40,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    appendChild: (child) => children.push(child),
    matches: (selectors) => selectors.split(/,\s*/).includes(disabled),
    closest(selector) {
      if (optOut && selector === '[data-ripple="false"]') return this
      return parent?.closest(selector) ?? null
    },
  }
}

const press = (currentTarget, mouseButton = 0) =>
  new Ripple().create({ currentTarget, button: mouseButton, clientX: 10, clientY: 12 })

for (const [name, options, mouseButton] of [
  ['reduced motion', { reducedMotion: true }],
  ['middle click', {}, 1],
  ['right click', {}, 2],
  ['native disabled', { disabled: ':disabled' }],
  ['data-disabled', { disabled: '[data-disabled]' }],
  ['ARIA disabled', { disabled: '[aria-disabled="true"]' }],
  ['local data-ripple opt-out', { optOut: true }],
  ['ancestor data-ripple opt-out', { parent: button({ optOut: true }) }],
]) {
  test(`${name} skips both the ripple and inline style changes`, () => {
    const target = button(options)
    press(target, mouseButton)
    assert.deepEqual(target.children, [])
    assert.deepEqual(target.style, {})
  })
}

test('a primary press positions a static button and draws a single circle', () => {
  const target = button()
  press(target)
  assert.equal(target.style.position, 'relative')
  assert.equal(target.style.overflow, 'hidden')
  assert.equal(target.children.length, 1)
  assert.ok(target.children[0].classList.has('ripple'))
})

test('a ripple preserves positioning supplied by a stylesheet', () => {
  for (const position of ['absolute', 'fixed', 'sticky', 'relative']) {
    const target = button({ position })
    press(target)
    assert.equal(target.children.length, 1)
    assert.equal(target.style.position, undefined, position)
  }
})

test('an explicit target supplies the document and motion preference', () => {
  const parent = button({ reducedMotion: true })
  const frame = button()
  const event = { currentTarget: parent, clientX: 10, clientY: 12 }
  new Ripple().create(event, 'dark', frame)
  assert.equal(parent.children.length, 0)
  assert.equal(frame.children.length, 1)
  assert.equal(frame.children[0].ownerDocument, frame.ownerDocument)
})

test('a missing target or window is harmless', () => {
  press(null)
  const detached = button()
  detached.ownerDocument.defaultView = null
  press(detached)
  assert.deepEqual(detached.style, {})
  assert.deepEqual(detached.children, [])
})

test('overlapping ripples clean up independently on finish and cancellation', async () => {
  const target = button()
  press(target)
  press(target)
  const [first, second] = target.children
  second.animation.resolve()
  await second.animation.promise
  assert.deepEqual(target.children, [first])
  first.animation.reject(new DOMException('Cancelled', 'AbortError'))
  await assert.rejects(first.animation.promise, { name: 'AbortError' })
  assert.deepEqual(target.children, [])
})
