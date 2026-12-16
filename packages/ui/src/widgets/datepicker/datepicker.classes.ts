import { createPartClasses } from '../../core/part-classes.js'
import { datePickerContract } from './datepicker.contract.js'
import styles from './datepicker.module.css'

const part = createPartClasses(datePickerContract, styles)

/**
 * The class attribute for each DatePicker part, for any framework: the plain
 * `byline-datepicker-*` hook followed by the generated module class.
 *
 * These are the parts around the calendar: the field, the popup, the time
 * picker and the actions. The calendar grid and the date selection are
 * React-specific (react-day-picker) and have no helper; an adapter supplies
 * its own calendar inside `contentComponents`. The field is an Input: `input`
 * and `inputWrapper` go beside `inputClasses`.
 *
 * Importing this module loads the DatePicker stylesheet.
 */
export const datePickerClasses = {
  container: part('container'),
  input: part('input'),
  inputWrapper: part('inputWrapper'),
  positioner: part('positioner'),
  content: part('content'),
  contentComponents: part('contentComponents'),
  statusAndActions: part('statusAndActions'),
  contentStatus: part('contentStatus'),
  contentActions: part('contentActions'),
  contentActionsButton: part('contentActionsButton'),
  arrow: part('arrow'),
  close: part('close'),
  timePickerContainer: part('timePickerContainer'),
  timePickerScrollArea: part('timePickerScrollArea'),
  timePicker: part('timePicker'),
  timePickerButton: part('timePickerButton'),
} as const
