/**
 * Options to call each function-shaped class helper with, keyed by
 * `<file name>.<part>`. Between them the cases must produce every hook the
 * contract documents for that part; tests/class-output.test.mjs checks that,
 * so a new option cannot be added to a contract without its helper exposing it.
 */
const intents = ['primary', 'secondary', 'noeffect', 'success', 'info', 'warning', 'danger']
const sizes = ['xs', 'sm', 'md', 'lg', 'xl']
const of = (option, values) => values.map((value) => ({ [option]: value }))
const inputSizes = ['sm', 'md', 'lg']
const inputVariants = ['outlined', 'filled', 'underlined']
const paginationVariants = ['default', 'classic', 'dashboard']
const paginationButton = [
  ...of('variant', paginationVariants),
  { roundedLeft: true },
  { roundedRight: true },
  { roundedLeft: true, roundedRight: true },
]

export const helperCases = {
  'badge.root': of('intent', intents),
  'button.root': [
    ...of('intent', intents),
    ...of('variant', ['filled', 'filled-weak', 'outlined', 'gradient', 'text']),
    ...of('size', sizes),
    ...of('shape', ['square', 'round']),
    { fullWidth: true },
  ],
  'select.popup': of('size', sizes),
  'text-area.root': [
    ...of('variant', ['outlined', 'filled', 'underlined']),
    ...of('intent', intents),
    { error: true },
  ],
  'copy-button.root': of('size', sizes),
  'label.root': of('size', inputSizes),
  'help-text.root': of('size', inputSizes),
  'error-text.root': of('size', inputSizes),
  'input-adornment.root': of('position', ['start', 'end']),
  'radio-group.root': of('direction', ['column', 'row']),
  'radio-group.item': of('intent', intents),
  'hamburger.root': [{ open: true }, ...of('colorScheme', ['auto', 'onDark', 'onLight'])],
  'scroll-to-top.root': [{ shown: true }, { shown: false }],
  'toast.viewport': of('position', ['top-left', 'top-right', 'bottom-left', 'bottom-right']),
  'pagination.items': of('variant', paginationVariants),
  'pagination.numberButton': [...paginationButton, { active: true }],
  'pagination.firstButton': paginationButton,
  'pagination.previousButton': paginationButton,
  'pagination.nextButton': paginationButton,
  'pagination.lastButton': paginationButton,
  'autocomplete.input': [
    ...of('variant', inputVariants),
    ...of('size', inputSizes),
    ...of('intent', intents),
    { error: true },
  ],
  'autocomplete.popup': of('size', inputSizes),
  'card.root': [{ hover: true }, { hover: false }],
  'chip.root': [
    ...of('intent', intents),
    ...of('size', sizes),
    { selected: true },
    ...of('variant', ['filled', 'filled-weak', 'outlined', 'text']),
  ],
  'checkbox.component': [{ reverse: true }],
  'checkbox.root': [
    ...of('variant', ['outlined', 'filled']),
    ...of('size', inputSizes),
    ...of('intent', intents),
  ],
  'input.root': [
    ...of('variant', inputVariants),
    ...of('size', inputSizes),
    ...of('intent', intents),
    { error: true },
    { startAdornment: true, endAdornment: true },
  ],
  'input.startAdornment': of('variant', inputVariants),
  'input.endAdornment': of('variant', inputVariants),
  'alert.root': [...of('intent', intents), { fade: true }],
  'shimmer.root': of('variant', ['rectangular', 'text', 'circular']),
  'control-buttons.stop': of('size', sizes),
  'control-buttons.play': of('size', sizes),
  'control-buttons.directional': [
    ...of('size', sizes),
    ...of('direction', ['up', 'down', 'left', 'right']),
  ],
  'drawer.wrapper': [...of('width', ['narrow', 'medium', 'wide']), ...of('depth', [0, 1, 2, 3])],
}

/**
 * Options for each helper that returns CSS variables for inline style, keyed
 * by file name. Between them the cases must set every variable the function
 * can return.
 */
export const variableCases = {
  ellipses: [{ size: 24 }, { size: '2rem', color: 'red' }],
  ring: [{ size: 24 }, { size: '2rem', color: 'red' }],
  spinner: [{ size: 24 }, { size: '2rem', color: 'red' }],
  'combo-button': of('intent', intents),
}
