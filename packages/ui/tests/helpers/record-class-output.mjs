/**
 * Records the class output of the built React components as the baseline for
 * tests/class-output.test.mjs. Run only to capture behaviour that is known to
 * be correct, before a change:
 *
 *   pnpm build && node tests/helpers/record-class-output.mjs
 *
 * Run against the Phase 1 build at ef19ff98 only. Refuse to overwrite the
 * fixture. For new cases, review the diff from a separate baseline checkout.
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { renderReact } from './render-dist.mjs'
import { renderScenes } from './scenes.mjs'

const rendered = await renderReact()
const strip = (group) =>
  Object.fromEntries(Object.entries(group).map(([k, v]) => [k, { hooks: v.hooks, keys: v.keys }]))
const baseline = {
  revision: 'ef19ff98',
  react: {
    Button: strip(rendered.Button),
    IconButton: strip(rendered.IconButton),
    Modal: {
      // Rendered inside a portal, so not reachable by a server render. Read from
      // src/widgets/modal/modal.tsx.
      backdrop: { hooks: ['byline-modal-backdrop'], keys: ['backdrop'] },
      wrapper: { hooks: ['byline-modal-wrapper'], keys: ['modal-wrapper'] },
      ...strip(rendered.Modal),
    },
    Badge: strip(rendered.Badge),
    TextArea: strip(rendered.TextArea),
    Select: {
      // Everything but the trigger renders inside a portal. Read from
      // src/components/inputs/select.tsx as it was before the helpers.
      positioner: { hooks: [], keys: ['positioner'] },
      popup: { hooks: [], keys: ['popup', 'popup-<size>'] },
      list: { hooks: [], keys: ['list'] },
      scrollArrow: { hooks: [], keys: ['scroll-arrow'] },
      item: { hooks: ['byline-select-item'], keys: ['select-item'] },
      itemIndicator: {
        hooks: ['byline-select-item-indicator'],
        keys: ['select-item-indicator'],
      },
    },
  },
}
// Every element of each scene, in document order. A token ending in
// `undefined` is a defect of the component, not a hook to preserve.
const scenes = Object.fromEntries(
  Object.entries(await renderScenes()).map(([name, list]) => [
    name,
    list.map(({ tag, hooks, keys }) => ({
      tag,
      hooks: hooks.filter((hook) => !/undefined$/.test(hook)),
      keys,
    })),
  ])
)
const file = resolve(import.meta.dirname, '../fixtures/class-output.json')
baseline.scenes = scenes
writeFileSync(file, `${JSON.stringify(baseline, null, 2)}\n`, { flag: 'wx' })
console.log(`Recorded ${Object.keys(scenes).length} scenes in ${file}`)
