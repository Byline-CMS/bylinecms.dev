'use client'

/**
 * @file DatePicker component using react-day-picker and @base-ui/react
 * Portions copyright (c) 2023 Maliksidk19 licensed under the MIT
 * license found in the LICENSE file in the root directory of this source tree.
 * of https://github.com/Maliksidk19/shadcn-datetime-picker/
 */

import type React from 'react'
import { useEffect, useRef, useState } from 'react'

import { Popover } from '@base-ui/react/popover'
import cx from 'clsx'
import { format } from 'date-fns'

import { Button } from '../../components/button/button.js'
import { IconButton } from '../../components/button/icon-button.js'
import { Calendar } from '../../components/inputs/calendar.jsx'
import { Input } from '../../components/inputs/input.jsx'
import { InputAdornment } from '../../components/inputs/input-adornment.jsx'
import { ScrollArea } from '../../components/scroll-area/scroll-area.js'
import { CalendarIcon } from '../../icons/calendar-icon.js'
import { CloseIcon } from '../../icons/close-icon.js'
import { datePickerClasses } from './datepicker.classes.js'
import type { Intent, Size, Variant } from '../../components/inputs/@types/input.js'

/**
 * The selection as the editor made it: a calendar day and a clock reading,
 * with no instant attached.
 *
 * `onDateChange` reports a `Date`, which is an instant, and building one from a
 * wall time goes through `setHours` — so on the two days a year the clocks
 * change, the instant is not the time that was picked. A spring-forward 02:30
 * comes back as 03:30, and an ambiguous autumn 01:30 silently resolves to the
 * earlier of its two instants. Callers that must reject or disambiguate those
 * cases need the wall time itself, which is what this carries.
 */
export interface DatePickerWallTime {
  /** Calendar day as `YYYY-MM-DD`. */
  date: string
  /** Clock reading as `HH:mm`, 24-hour. */
  time: string
}

export interface DatePickerProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string
  name: string
  label?: string
  required?: boolean
  initialValue?: Date | null
  mode?: 'date' | 'datetime'
  /**
   * Earliest selectable day. Days before it are disabled in the calendar and
   * the month navigation will not go back past its month.
   *
   * Day granularity only — the day containing `minDate` stays selectable in
   * full, and in `datetime` mode every slot in the time list remains offered.
   * A caller that needs a cutoff finer than a day has to enforce it itself.
   */
  minDate?: Date
  /**
   * Latest selectable day, the mirror of `minDate`: days after it are disabled
   * and the month navigation will not go forward past its month. Takes
   * precedence over `yearsInFuture`, which otherwise sets the upper bound.
   *
   * Day granularity only, on the same terms as `minDate`.
   */
  maxDate?: Date
  yearsInFuture?: number
  yearsInPast?: number
  variant?: Variant
  inputSize?: Size
  inputWrapperClassName?: string
  inputClassName?: string
  intent?: Intent
  containerClassName?: string
  contentClassName?: string
  helpText?: string
  errorText?: string
  ariaLabelForSearch?: string
  ariaLabelForClear?: string
  /** Accessible name of the button that opens the calendar. */
  ariaLabelForOpen?: string
  onClear?: () => void
  onDateChange?: (value: Date | null) => void
  /**
   * Fired alongside `onDateChange` with the day and clock reading the editor
   * actually selected, before any instant is derived from them. Optional and
   * additive — callers that are happy with the `Date` can ignore it entirely.
   * Reports `null` when the selection is cleared.
   */
  onWallTimeChange?: (wall: DatePickerWallTime | null) => void
  validatorFn?: (value: Date) => {
    valid: boolean
    value: Date
  }
  placeHolderText?: string
}

export function DatePicker({
  id,
  name,
  label,
  required,
  initialValue,
  mode = 'datetime',
  minDate,
  maxDate,
  yearsInFuture = 1,
  yearsInPast = 10,
  variant,
  intent,
  inputSize,
  inputClassName,
  inputWrapperClassName,
  containerClassName,
  contentClassName,
  onClear = () => {},
  onDateChange = () => {},
  onWallTimeChange,
  validatorFn,
  helpText,
  errorText,
  placeHolderText = '',
  ariaLabelForSearch = 'date',
  ariaLabelForClear = 'Clear date',
  ariaLabelForOpen = 'Open calendar',
  ...rest
}: DatePickerProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false)
  const [date, setDate] = useState<Date | null>(() => {
    if (initialValue) {
      return initialValue
    }
    if (initialValue == null && required === true) {
      return new Date()
    }
    return null
  })
  // Seeded from the incoming date so the clock the widget holds agrees with the
  // date it is showing. Declared after `date` for that reason. Previously this
  // always started at 08:00, so picking a different day on a picker opened at
  // 17:56 silently moved the value to 08:00.
  const [time, setTime] = useState<string>(() => (date != null ? format(date, 'HH:mm') : '08:00'))
  const [month, setMonth] = useState<Date | null>(date)
  const calendarRef = useRef<HTMLDivElement | null>(null)
  // The value held when the popover opened, so Cancel has something to return
  // to. Picks are reported as they happen, which callers rely on, so Cancel
  // reports the earlier value again rather than merely closing.
  const openedWith = useRef<{ date: Date | null; time: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const hasInitialized = useRef(false)

  const handleClear = (): void => {
    if (inputRef?.current != null) {
      inputRef.current.value = ''
    }
    setDate(null)
    onDateChange(null)
    emitWallTime(null, time)
    onClear()
  }

  const handleOnDateChange = (value: Date | null): void => {
    if (onDateChange != null && typeof onDateChange === 'function') {
      onDateChange(value)
    }
  }

  /**
   * Report the selection as a wall time. `clock` is passed explicitly wherever
   * the editor's chosen clock reading is known independently of `day`, because
   * `day` has already been through `setHours` by then and cannot be trusted to
   * still say what was picked.
   */
  const emitWallTime = (day: Date | null, clock: string): void => {
    if (onWallTimeChange == null) return
    onWallTimeChange(day == null ? null : { date: format(day, 'yyyy-MM-dd'), time: clock })
  }

  // Two separate matchers, never one `{ before, after }` object: that shape is
  // react-day-picker's DateInterval and matches the days *between* the two
  // bounds — the exact inverse of an allowed window. An array of matchers is
  // OR'd, so each bound disables its own side.
  const disabledDays = [
    ...(minDate == null ? [] : [{ before: minDate }]),
    ...(maxDate == null ? [] : [{ after: maxDate }]),
  ]

  const openPicker = (): void => {
    if (!isOpen) openedWith.current = { date, time }
    setIsOpen(true)
  }

  const handleOpenChange = (open: boolean): void => {
    if (open && !isOpen) openedWith.current = { date, time }
    setIsOpen(open)
  }

  const handleCancel = (): void => {
    const before = openedWith.current
    setIsOpen(false)
    if (before == null) return
    // A form may pass the initial value as a date string at runtime, so the
    // two are compared as instants rather than through `Date` methods.
    const instant = (value: Date | null): number | null =>
      value == null ? null : new Date(value).getTime()
    const unchanged = before.time === time && instant(before.date) === instant(date)
    if (unchanged) return
    setDate(before.date)
    setTime(before.time)
    setMonth(before.date)
    handleOnDateChange(before.date)
    emitWallTime(before.date, before.time)
  }

  const handleOnKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      openPicker()
    }
  }

  // This is to handle cases where the date picker is used in a form and the initial
  // value is not set, but the field is required. In such cases, we want
  // to trigger the onDateChange callback with the current date to ensure that
  // the form is valid and the date picker is initialized with a value.
  // Runs only once on mount
  useEffect(() => {
    if (
      initialValue == null &&
      date != null &&
      required === true &&
      hasInitialized.current === false
    ) {
      hasInitialized.current = true
      onDateChange(date)
      emitWallTime(date, time)
    }
  })

  return (
    <div className={cx(datePickerClasses.container, containerClassName)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)' }}>
        <Input
          id={id}
          label={label}
          readOnly
          required={required}
          name={name}
          variant={variant}
          intent={intent}
          inputSize={inputSize}
          ref={inputRef}
          className={cx(datePickerClasses.input, inputClassName)}
          inputWrapperClassName={cx(datePickerClasses.inputWrapper, inputWrapperClassName)}
          onKeyDown={handleOnKeyDown}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            openPicker()
          }}
          value={date ? format(date, mode === 'datetime' ? 'PP HH:mm' : 'PP') : ''}
          placeHolder={placeHolderText}
          helpText={helpText}
          disabled={false}
          error={errorText != null && errorText !== ''}
          errorText={errorText}
          endAdornment={
            <InputAdornment position="end">
              <IconButton
                role="button"
                intent="noeffect"
                variant="text"
                aria-label={ariaLabelForClear}
                size="xs"
                onClick={() => {
                  handleClear()
                }}
              >
                <CloseIcon width="14px" height="14px" />
              </IconButton>
              <IconButton
                role="button"
                intent="noeffect"
                variant="text"
                aria-label={ariaLabelForOpen}
                size="xs"
                onClick={() => {
                  openPicker()
                }}
              >
                <CalendarIcon width="18px" height="18px" />
              </IconButton>
            </InputAdornment>
          }
          {...rest}
        />
      </div>

      <Popover.Root open={isOpen} onOpenChange={handleOpenChange}>
        <Popover.Trigger
          nativeButton={false}
          render={<div style={{ position: 'relative', height: '1px' }} />}
        >
          <span className="sr-only">Select date</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={5} className={cx(datePickerClasses.positioner)}>
            <Popover.Popup className={cx(datePickerClasses.content, contentClassName)}>
              <div className={cx(datePickerClasses.contentComponents)}>
                <div ref={calendarRef}>
                  <Calendar
                    mode="single"
                    required
                    captionLayout="dropdown"
                    selected={date ?? undefined}
                    month={month ?? undefined}
                    onMonthChange={setMonth}
                    onSelect={(selectedDate: Date) => {
                      if (selectedDate) {
                        // Read the day before `setHours` mutates it: the
                        // editor picked this day at the clock reading already
                        // held in `time`, and normalization can move both.
                        const day = new Date(selectedDate.getTime())
                        const [hours, minutes] = time.split(':')
                        selectedDate.setHours(
                          Number.parseInt(hours, 10),
                          Number.parseInt(minutes, 10)
                        )
                        setDate(selectedDate)
                        setMonth(selectedDate)
                        handleOnDateChange(selectedDate)
                        emitWallTime(day, time)
                      }
                    }}
                    disabled={disabledDays.length > 0 ? disabledDays : undefined}
                    // Clamp the navigable range to the bounds as well as
                    // disabling the days, so the caller is not offered months
                    // in which nothing can be picked.
                    startMonth={minDate ?? new Date(new Date().getFullYear() - yearsInPast, 0)}
                    endMonth={maxDate ?? new Date(new Date().getFullYear() + yearsInFuture, 0)}
                  />
                </div>
                {mode === 'datetime' && (
                  <div className={datePickerClasses.timePickerContainer}>
                    <ScrollArea className={datePickerClasses.timePickerScrollArea}>
                      <div className={datePickerClasses.timePicker}>
                        {Array.from({ length: 96 }).map((_, i) => {
                          const hour = Math.floor(i / 4)
                            .toString()
                            .padStart(2, '0')
                          const minute = ((i % 4) * 15).toString().padStart(2, '0')
                          const timeValue = `${hour}:${minute}`
                          return (
                            <Button
                              key={i}
                              size="sm"
                              className={datePickerClasses.timePickerButton}
                              variant="outlined"
                              onClick={() => {
                                setTime(timeValue)
                                if (date) {
                                  const newDate = new Date(date.getTime())
                                  newDate.setHours(
                                    Number.parseInt(hour, 10),
                                    Number.parseInt(minute, 10),
                                    0
                                  )
                                  setDate(newDate)
                                  handleOnDateChange(newDate)
                                  // `date`, not `newDate` — the grid label is
                                  // what was clicked, and `newDate` may have
                                  // been normalized away from it.
                                  emitWallTime(date, timeValue)
                                }
                              }}
                            >
                              {timeValue}
                            </Button>
                          )
                        })}
                      </div>
                    </ScrollArea>
                  </div>
                )}
              </div>
              <div className={cx(datePickerClasses.statusAndActions)}>
                <div className={cx(datePickerClasses.contentStatus)}>
                  {date ? format(date, mode === 'datetime' ? 'PPPp' : 'PPP') : 'No date selected'}
                </div>
                <div className={cx(datePickerClasses.contentActions)}>
                  <div>
                    <Button
                      variant="outlined"
                      size="sm"
                      className={cx(datePickerClasses.contentActionsButton)}
                      onClick={() => {
                        const today = new Date()
                        const clock = format(today, 'HH:mm')
                        setDate(today)
                        setMonth(today)
                        // Keep the held clock in step with the value, so a
                        // subsequent day pick preserves this time.
                        setTime(clock)
                        handleOnDateChange(today)
                        emitWallTime(today, clock)
                      }}
                    >
                      Today
                    </Button>
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--spacing-12)' }}>
                    <Button
                      size="sm"
                      intent="noeffect"
                      className={cx(datePickerClasses.contentActionsButton)}
                      onClick={handleCancel}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="outlined"
                      size="sm"
                      className={cx(datePickerClasses.contentActionsButton)}
                      onClick={() => {
                        setIsOpen(false)
                        handleOnDateChange(date)
                        emitWallTime(date, time)
                      }}
                    >
                      Select
                    </Button>
                  </div>
                </div>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
