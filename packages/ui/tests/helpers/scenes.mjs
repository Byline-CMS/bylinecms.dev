/**
 * Scenes: one server render per React component, covering its parts and
 * options. The class-output guard records every element of a scene before the
 * component moves to its class helpers, and afterwards requires each element
 * to keep every hook and module key it had.
 *
 * Portals are outside the server render. Test their class maps and check
 * the mounted components separately in Storybook.
 */
import './css-stub.mjs'

import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { createElement as h } from 'react'

import { renderToStaticMarkup } from 'react-dom/server'

import { files } from './css-modules.mjs'

const dist = resolve(import.meta.dirname, '../../dist')

/** Generated class name -> `<module>:<key>`, across every compiled class map. */
export async function generatedClasses() {
  const byClass = new Map()
  for (const file of files(dist).filter((f) => f.endsWith('.module.js'))) {
    const { default: map } = await import(pathToFileURL(file).href)
    const module = basename(file, '.module.js')
    for (const [key, value] of Object.entries(map)) {
      // A map lists some classes under two keys (`filled-weak` and `filledWeak`).
      if (!byClass.has(value) || key.includes('-')) byClass.set(value, `${module}:${key}`)
    }
  }
  return byClass
}

/** Every element of `html` in document order: its tag, hooks and module keys. */
export function elements(html, byClass) {
  return [...html.matchAll(/<([a-z][\w-]*)((?:"[^"]*"|[^>"])*)>/g)].map(([, tag, attributes]) => {
    const tokens = (attributes.match(/\sclass="([^"]*)"/)?.[1] ?? '').split(/\s+/).filter(Boolean)
    return {
      tag,
      hooks: tokens.filter((t) => !byClass.has(t)),
      keys: tokens.filter((t) => byClass.has(t)).map((t) => byClass.get(t)),
      generated: tokens.filter((t) => byClass.has(t)),
    }
  })
}

const intents = ['primary', 'secondary', 'noeffect', 'success', 'info', 'warning', 'danger']
const sizes = ['xs', 'sm', 'md', 'lg', 'xl']
const each = (values, render) => values.map((value) => render(value, value))
const group = (...children) => h('div', null, ...children)

/** name -> element. `kit` is the built React entry. */
export function sceneElements(kit) {
  const k = kit
  return {
    Accordion: h(
      k.Accordion.Root,
      { defaultValue: ['a'] },
      each(['a', 'b'], (value) =>
        h(
          k.Accordion.Item,
          { key: value, value },
          h(k.Accordion.Header, null, h(k.Accordion.Trigger, null, 'Trigger')),
          h(k.Accordion.Panel, { keepMounted: true }, 'Panel')
        )
      )
    ),
    Avatar: group(h(k.Avatar, { initials: 'AB' }), h(k.Avatar, { initials: 'CD', src: '/x.png' })),
    Container: h(k.Container, null, 'x'),
    Section: h(k.Section, null, 'x'),
    Table: h(
      k.Table.Container,
      null,
      h(
        k.Table,
        null,
        h(k.Table.Header, null, h(k.Table.Row, null, h(k.Table.HeadingCell, null, 'h'))),
        h(k.Table.Body, null, h(k.Table.Row, null, h(k.Table.Cell, null, 'c'))),
        h(k.Table.Footer, null, h(k.Table.Row, null, h(k.Table.Cell, null, 'f')))
      )
    ),
    Tabs: h(
      k.Tabs,
      { defaultValue: 'a' },
      h(
        k.Tabs.List,
        null,
        h(k.Tabs.Trigger, { value: 'a' }, 'A'),
        h(k.Tabs.Trigger, { value: 'b' }, 'B')
      ),
      h(k.Tabs.Content, { value: 'a' }, 'a'),
      h(k.Tabs.Content, { value: 'b' }, 'b')
    ),
    Dropdown: h(k.Dropdown.Root, null, h(k.Dropdown.Trigger, null, 'Open')),
    ButtonGroup: h(
      k.ButtonGroup,
      { type: 'single', value: 'a' },
      h(k.ButtonGroupItem, { value: 'a' }, 'A'),
      h(k.ButtonGroupItem, { value: 'b' }, 'B')
    ),
    CopyButton: group(
      h(k.CopyButton, { text: 'x' }),
      ...each(sizes, (size) =>
        h(k.CopyButton, { key: size, text: 'x', size, intent: 'danger', variant: 'outlined' })
      )
    ),
    ScrollArea: h(k.ScrollArea, null, 'x'),
    CheckboxGroup: h(k.CheckboxGroup, {
      groupName: 'g',
      checkBoxes: [{ id: 'a', label: 'A' }],
      defaultValues: ['a'],
    }),
    Label: group(
      h(k.Label, { id: 'a', htmlFor: 'a', label: 'A' }),
      h(k.Label, { id: 'b', htmlFor: 'b', label: 'B', required: true })
    ),
    HelpText: group(
      h(k.HelpText, { text: 'x' }),
      ...each(['sm', 'md', 'lg'], (size) => h(k.HelpText, { key: size, text: 'x', size }))
    ),
    ErrorText: group(
      h(k.ErrorText, { id: 'e', text: 'x' }),
      ...each(['sm', 'md', 'lg'], (size) =>
        h(k.ErrorText, { key: size, id: size, text: 'x', size })
      )
    ),
    InputAdornment: group(
      h(k.InputAdornment, null, 'x'),
      h(k.InputAdornment, { position: 'end' }, 'x')
    ),
    InputPassword: h(k.InputPassword, { id: 'p', name: 'p', label: 'P' }),
    RadioGroup: group(
      h(
        k.RadioGroup,
        { defaultValue: 'primary' },
        each(intents, (intent) =>
          h(k.RadioGroupItem, { key: intent, id: intent, value: intent, label: intent, intent })
        )
      ),
      h(
        k.RadioGroup,
        { direction: 'row', defaultValue: 'a' },
        h(k.RadioGroupItem, { id: 'a', value: 'a', label: 'A' })
      )
    ),
    Hamburger: group(
      h(k.Hamburger, null),
      h(k.Hamburger, { open: true, colorScheme: 'onDark' }),
      h(k.Hamburger, { colorScheme: 'onLight' })
    ),
    ScrollToTop: h(k.ScrollToTop, null),
    Card: group(
      h(
        k.Card,
        null,
        h(k.Card.Header, null, h(k.Card.Title, null, 'T'), h(k.Card.Description, null, 'D')),
        h(k.Card.Content, null, 'C'),
        h(k.Card.Footer, null, 'F')
      ),
      h(k.Card, { hover: true }, 'x')
    ),
    Chip: group(
      h(k.Chip, null, 'default'),
      ...each(intents, (intent) => h(k.Chip, { key: intent, intent }, intent)),
      ...each(sizes, (size) => h(k.Chip, { key: size, size }, size)),
      h(k.Chip, { variant: 'selectable' }, 'unselected'),
      h(k.Chip, { variant: 'selectable', selected: true }, 'selected'),
      h(k.Chip, { variant: 'removable', onRemove() {} }, 'removable'),
      h(
        k.Chip,
        { variant: 'selectable-removable', selected: true, disabled: true, onRemove() {} },
        'both'
      ),
      h(k.Chip, { startIcon: h('i'), endIcon: h('i') }, 'icons')
    ),
    Checkbox: group(
      h(k.Checkbox, { id: 'c', name: 'c', label: 'C' }),
      ...each(intents, (intent) =>
        h(k.Checkbox, { key: intent, id: intent, name: intent, label: 'x', intent })
      ),
      ...each(['sm', 'md', 'lg'], (size) =>
        h(k.Checkbox, { key: size, id: size, name: size, label: 'x', size })
      ),
      h(k.Checkbox, {
        id: 'f',
        name: 'f',
        label: 'x',
        variant: 'filled',
        reverse: true,
        checked: true,
      }),
      h(k.Checkbox, { id: 'e', name: 'e', label: 'x', error: true, errorText: 'bad' }),
      h(k.Checkbox, { id: 'h', name: 'h', label: 'x', helpText: 'help' })
    ),
    Input: group(
      h(k.Input, { id: 'i', name: 'i', label: 'I', helpText: 'help' }),
      ...each(intents, (intent) => h(k.Input, { key: intent, id: intent, name: intent, intent })),
      ...each(['sm', 'md', 'lg'], (inputSize) =>
        h(k.Input, { key: inputSize, id: inputSize, name: inputSize, inputSize })
      ),
      ...each(['outlined', 'filled', 'underlined'], (variant) =>
        h(k.Input, {
          key: variant,
          id: variant,
          name: variant,
          variant,
          startAdornment: h(k.InputAdornment, null, 's'),
          endAdornment: h(k.InputAdornment, { position: 'end' }, 'e'),
        })
      ),
      h(k.Input, { id: 'e', name: 'e', error: true, errorText: 'bad' })
    ),
    TextArea: group(
      h(k.TextArea, { id: 't', name: 't', rows: 2, label: 'T', helpText: 'help' }),
      ...each(['outlined', 'filled', 'underlined'], (variant) =>
        h(k.TextArea, { key: variant, id: variant, name: variant, rows: 2, variant })
      ),
      h(k.TextArea, {
        id: 'e',
        name: 'e',
        rows: 2,
        intent: 'danger',
        error: true,
        errorText: 'bad',
      })
    ),
    Alert: group(
      h(k.Alert, null, 'plain'),
      h(k.Alert, { title: 'Title' }, 'titled'),
      h(k.Alert, { icon: false, close: false }, 'bare'),
      // `noeffect` has no icon. Its baseline was recorded with the icon off, when
      // asking for one made the component throw; it renders the same either way now.
      ...each(intents, (intent) =>
        h(k.Alert, { key: intent, intent, icon: intent !== 'noeffect' }, intent)
      )
    ),
    Loaders: group(
      h(k.LoaderEllipsis, null),
      h(k.LoaderEllipsis, { size: 24, color: 'red' }),
      h(k.LoaderRing, null),
      h(k.LoaderRing, { size: '2rem', color: 'red' }),
      h(k.LoaderSpinner, null),
      h(k.LoaderSpinner, { size: 24, color: 'red' })
    ),
    Shimmer: group(
      h(k.Shimmer, null),
      h(k.Shimmer, { variant: 'circular', width: 40, height: 40 }),
      h(k.Shimmer, { variant: 'text' }),
      h(k.Shimmer, { variant: 'text', lines: 3 })
    ),
    ComboButton: group(
      h(k.ComboButton, { options: [{ label: 'A', value: 'a' }] }, 'Save'),
      h(
        k.ComboButton,
        { options: [{ label: 'A', value: 'a' }], intent: 'danger', size: 'sm' },
        'Save'
      )
    ),
    ControlButtons: group(
      ...each(['up', 'down', 'left', 'right'], (direction) =>
        h(k.DirectionalButton, { key: direction, direction })
      ),
      ...each(sizes, (size) => h(k.DirectionalButton, { key: size, direction: 'up', size })),
      ...each(sizes, (size) => h(k.PlayButton, { key: size, size })),
      ...each(sizes, (size) => h(k.StopButton, { key: size, size }))
    ),
    Tooltip: h(k.Tooltip, { text: 'tip' }, h('button', { type: 'button' }, 'x')),
    DatePicker: h(k.DatePicker, { id: 'd', name: 'd', label: 'Date' }),
    Timeline: h(
      k.Timeline,
      null,
      h(
        k.Timeline.Root,
        null,
        h(
          k.Timeline.Item,
          null,
          h(k.Timeline.Icon, null),
          h(k.Timeline.Heading, null, 'H'),
          h(k.Timeline.Date, null, 'D'),
          h(k.Timeline.Content, null, 'C')
        )
      )
    ),
    Pagination: group(
      ...each(['default', 'classic', 'dashboard'], (variant) =>
        h(
          k.Pagination,
          {
            key: variant,
            variant,
            count: 20,
            page: 5,
            showFirstButton: true,
            showLastButton: true,
          },
          h(k.Pagination.Root, null, h(k.Pagination.Pager, null))
        )
      ),
      h(
        k.Pagination,
        { count: 3, page: 1, hideNextButton: true, hidePrevButton: true },
        h(k.Pagination.Root, null, h(k.Pagination.Pager, null))
      ),
      h(
        k.Pagination,
        { count: 3, page: 3 },
        h(k.Pagination.Root, null, h(k.Pagination.Pager, null))
      )
    ),
    Autocomplete: group(
      h(k.Autocomplete, { id: 'a', label: 'A', items: ['x'], helpText: 'help' }, () => null),
      ...each(['sm', 'md', 'lg'], (inputSize) =>
        h(
          k.Autocomplete,
          {
            key: inputSize,
            id: inputSize,
            items: ['x'],
            inputSize,
            variant: 'filled',
            intent: 'danger',
            error: true,
            errorText: 'bad',
          },
          () => null
        )
      ),
      h(k.Autocomplete, { id: 'u', items: ['x'], variant: 'underlined' }, () => null)
    ),
  }
}

/** name -> the elements of the rendered scene. Needs `pnpm build`. */
export async function renderScenes() {
  const kit = await import(pathToFileURL(resolve(dist, 'react.js')).href)
  const byClass = await generatedClasses()
  const out = {}
  for (const [name, scene] of Object.entries(sceneElements(kit))) {
    try {
      out[name] = elements(renderToStaticMarkup(scene), byClass)
    } catch (error) {
      throw new Error(`scene ${name} does not render: ${error.message}`)
    }
  }
  return out
}
