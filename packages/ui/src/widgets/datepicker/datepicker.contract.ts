import type { ComponentContract } from '../../components/@types/contract.js'

export const datePickerContract = {
  name: 'DatePicker',
  module: 'widgets/datepicker/datepicker.module.css',
  parts: {
    container: {
      description:
        'Wraps the field and the popup trigger. It is not the anchor: the popup is positioned against a separate one-pixel Base UI `Popover.Trigger` placed beneath the field.',
      plainClass: 'byline-datepicker-container',
      moduleClass: 'container',
    },
    input: {
      description: 'The date field. An Input: it carries the Input classes and this one.',
      plainClass: 'byline-datepicker-input',
      moduleClass: 'input',
    },
    inputWrapper: {
      description: 'The wrapper of the field. An Input wrapper with one more hook.',
      plainClass: 'byline-datepicker-input-wrapper',
      moduleClass: 'input-wrapper',
    },
    positioner: {
      description:
        'Places the popup against the trigger beneath the field. Base UI `Popover.Positioner`.',
      plainClass: 'byline-datepicker-positioner',
      moduleClass: 'positioner',
    },
    content: {
      description: 'The popup surface. Base UI `Popover.Popup`.',
      plainClass: 'byline-datepicker-content',
      moduleClass: 'content',
      states: ['data-open', 'data-side'],
    },
    contentComponents: {
      description:
        "Holds the calendar and, beside it, the time picker. The calendar is the adapter's own.",
      plainClass: 'byline-datepicker-content-components',
      moduleClass: 'content-components',
    },
    statusAndActions: {
      description: 'The row under the calendar: the status text and the action buttons.',
      plainClass: 'byline-datepicker-status-and-actions',
      moduleClass: 'status-and-actions',
    },
    contentStatus: {
      description: 'The current selection, as text.',
      plainClass: 'byline-datepicker-content-status',
      moduleClass: 'content-status',
    },
    contentActions: {
      description: 'The group of action buttons.',
      plainClass: 'byline-datepicker-content-actions',
      moduleClass: 'content-actions',
    },
    contentActionsButton: {
      description:
        'One footer button: Today, Cancel or Select. A Button with one more hook. Clear is not here: it is in the adornment of the field.',
      plainClass: 'byline-datepicker-content-actions-button',
      moduleClass: 'content-actions-button',
      suppliedVariables: ['--violet-7'],
    },
    arrow: {
      description:
        "The pointer of the popup, for an adapter that draws one. The kit's own date picker renders none.",
      plainClass: 'byline-datepicker-arrow',
      moduleClass: 'arrow',
    },
    close: {
      description:
        "A round close button for the popup, for an adapter that draws one. The kit's own date picker renders none.",
      plainClass: 'byline-datepicker-close',
      moduleClass: 'close',
      suppliedVariables: ['--violet-11'],
    },
    timePickerContainer: {
      description: 'The column beside the calendar that holds the list of times.',
      plainClass: 'byline-datepicker-time-picker-container',
      moduleClass: 'time-picker-container',
    },
    timePickerScrollArea: {
      description: 'Scrolls the list of times. A ScrollArea with one more hook.',
      plainClass: 'byline-datepicker-time-picker-scroll-area',
      moduleClass: 'time-picker-scroll-area',
    },
    timePicker: {
      description: 'The list of times.',
      plainClass: 'byline-datepicker-time-picker',
      moduleClass: 'time-picker',
    },
    timePickerButton: {
      description: 'One time in the list. A Button with one more hook.',
      plainClass: 'byline-datepicker-time-picker-button',
      moduleClass: 'time-picker-button',
    },
  },
} as const satisfies ComponentContract
