import { useMemo, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, CircleAlert, Scissors, Copy, Bell, Check, X, NotebookPen } from 'lucide-react'
import { format, isBefore, startOfDay } from 'date-fns'
import clsx from 'clsx'
import type { WeekDay, TimeSlot, EventSummary } from '../../types'
import type { EventColorMap } from '../../utils/events'
import { getEventColorByIndex } from '../../utils/events'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { isTodayInWarsaw, nowInWarsaw, parseCalendarDate, parseCalendarDateTime } from '../../utils/calendarDate'
import { scrollLeftForDayColumn, WEEK_GUTTER_PX } from '../../utils/weekScroll'
import { minutesToTime, timeToMinutes } from '../../utils/timeOfDay'
import { useSlotDrag } from '../../hooks/useSlotDrag'
import { useAuth } from '../../context/AuthContext'
import type { NoteMarks } from '../admin/useNoteMarks'
import type { UnassignedMarks } from '../admin/useUnassignedMarks'

const HOUR_HEIGHT = 40
const START_HOUR = 7
const END_HOUR = 23
const TOTAL_HOURS = END_HOUR - START_HOUR

interface WeekCalendarProps {
  startDate: string
  days: WeekDay[]
  events: EventSummary[]
  eventColorMap: EventColorMap
  onPrevWeek: () => void
  onNextWeek: () => void
  onToday: () => void
  onSlotClick: (slotId: string) => void
  onEventClick: (event: EventSummary) => void
  onDayClick: (date: string) => void
  // Admin drag-and-drop
  isAdmin?: boolean
  onSlotDrop?: (slotId: string, newDate: string, newStartTime: string, newEndTime: string, oldDate: string, oldStartTime: string, oldEndTime: string) => void
  onSlotCut?: (slot: TimeSlot, date: string) => void
  onSlotCopy?: (slot: TimeSlot, date: string) => void
  onEventCopy?: (event: EventSummary) => void
  // Admin only. Undefined for everybody else, so the marker cannot render by accident.
  noteMarks?: NoteMarks
  /** Closed sessions with nobody to bill — admin only, ids only. */
  unassignedMarks?: UnassignedMarks
  cutSlotId?: string
  copiedSlotId?: string
  copiedEventId?: string
  onColumnClick?: (date: string, time: string) => void
  onNotifyParticipants?: (slotId: string) => void
  pendingSlotId?: string
  onConfirmSlotMove?: (slotId: string) => void
  onCancelSlotMove?: (slotId: string) => void
}

const GRID_START_MIN = START_HOUR * 60
const GRID_END_MIN = END_HOUR * 60

function getSlotPosition(startTime: string, endTime: string) {
  const start = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)
  return {
    top: ((start - GRID_START_MIN) / 60) * HOUR_HEIGHT,
    height: Math.max(((end - start) / 60) * HOUR_HEIGHT, 30),
  }
}

/** Returns the segments of [start, end] (in minutes, clamped to the grid) NOT covered by any
 *  `covers` interval — used to draw the "unavailable" fill broken around slots/availability windows. */
function subtractIntervals(start: number, end: number, covers: Array<[number, number]>): Array<[number, number]> {
  const from = Math.max(start, GRID_START_MIN)
  const to = Math.min(end, GRID_END_MIN)
  if (to <= from) return []
  const sorted = covers
    .map(([s, e]) => [Math.max(s, from), Math.min(e, to)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0])
  const segments: Array<[number, number]> = []
  let cursor = from
  for (const [s, e] of sorted) {
    if (s > cursor) segments.push([cursor, s])
    cursor = Math.max(cursor, e)
  }
  if (cursor < to) segments.push([cursor, to])
  return segments
}

function getSlotColors(status: string): string {
  switch (status) {
    case 'AVAILABLE':
      return 'bg-green-500/25 border-green-500/60 text-green-300 hover:bg-green-500/40'
    case 'FULL':
      return 'bg-amber-600/15 border-amber-500/35 text-amber-300/90'
    case 'BLOCKED':
    case 'UNAVAILABLE':
      return 'bg-slate-600/25 border-slate-500/40 text-slate-300'
    // Indigo, and deliberately none of the four already in use: green means bookable, amber means
    // sold out (which this is not), slate means away, teal means "propose a time". A closed session
    // is a fifth thing — the hour is worked, just not by anybody who books here.
    case 'CLOSED':
      return 'bg-indigo-500/20 border-indigo-400/45 text-indigo-300'
    case 'BOOKING_CLOSED':
      return 'bg-surface-700/40 border-surface-600/40 text-surface-400'
    case 'PAST':
      return 'bg-surface-800/30 border-surface-700/30 text-surface-500'
    case 'AVAILABILITY_WINDOW':
      return 'bg-teal-600/30 border-teal-500/50 text-teal-300 hover:bg-teal-600/40'
    default:
      return 'bg-surface-700/50 border-surface-600/50 text-surface-400'
  }
}

function getStatusLabel(status: string, t: (key: string) => string): string {
  switch (status) {
    case 'AVAILABLE':
      return t('day.available')
    case 'FULL':
      return t('day.full')
    case 'BLOCKED':
    case 'UNAVAILABLE':
      // Blocked and unavailable are different admin actions, but to a client they mean the
      // same thing — one word, so the calendar does not explain the back office.
      return t('day.unavailable')
    case 'CLOSED':
      return t('day.closedSession')
    case 'BOOKING_CLOSED':
      return t('day.bookingClosed')
    case 'PAST':
      return t('day.past')
    case 'AVAILABILITY_WINDOW':
      return t('day.callToBook')
    default:
      return ''
  }
}

function snapMinutesToTime(relativeMinutes: number): string {
  return minutesToTime(START_HOUR * 60 + Math.max(0, Math.min(relativeMinutes, TOTAL_HOURS * 60)))
}

export function WeekCalendar({
  startDate,
  days,
  events,
  eventColorMap,
  onPrevWeek,
  onNextWeek,
  onToday,
  onSlotClick,
  onEventClick,
  onDayClick,
  isAdmin = false,
  onSlotDrop,
  onSlotCut,
  onSlotCopy,
  onEventCopy,
  noteMarks,
  unassignedMarks,
  cutSlotId,
  copiedSlotId,
  copiedEventId,
  onColumnClick,
  onNotifyParticipants,
  pendingSlotId,
  onConfirmSlotMove,
  onCancelSlotMove,
}: WeekCalendarProps) {
  const { t } = useTranslation('calendar')
  const { isAuthenticated } = useAuth()
  const locale = useDateLocale()
  const scrollRef = useRef<HTMLDivElement>(null)
  const dayColumnRefs = useRef<(HTMLDivElement | null)[]>([])

  const { dragState, isBeingDragged, wasJustDragged, onSlotPointerDown, onResizePointerDown, longPressSlotId } = useSlotDrag({
    days,
    dayColumnRefs,
    onDrop: onSlotDrop ?? (() => {}),
    enabled: isAdmin && !!onSlotDrop,
  })

  const start = useMemo(() => parseCalendarDate(startDate), [startDate])
  const end = useMemo(() => {
    const d = parseCalendarDate(startDate)
    d.setDate(d.getDate() + 6)
    return d
  }, [startDate])

  const hours = useMemo(
    () => Array.from({ length: TOTAL_HOURS }, (_, i) => START_HOUR + i),
    [],
  )

  const weekdays = [
    t('weekdays.mon'), t('weekdays.tue'), t('weekdays.wed'),
    t('weekdays.thu'), t('weekdays.fri'), t('weekdays.sat'), t('weekdays.sun'),
  ]

  const dayEventsMap = useMemo(() => {
    const map = new Map<string, EventSummary[]>()
    events.forEach((event) => {
      const eStart = parseCalendarDate(event.startDate)
      const eEnd = parseCalendarDate(event.endDate)
      for (let d = new Date(eStart); d <= eEnd; d.setDate(d.getDate() + 1)) {
        const key = format(d, 'yyyy-MM-dd')
        const list = map.get(key) || []
        list.push(event)
        map.set(key, list)
      }
    })
    return map
  }, [events])

  // Auto-scroll to today's column on mobile. Reset to the start (Monday) otherwise — without
  // an explicit reset, paging to a week that doesn't contain today leaves the horizontal scroll
  // wherever it was left (e.g. scrolled to Sunday on a Sunday), so the next week opens already
  // scrolled into its own weekend instead of its Monday.
  useEffect(() => {
    if (scrollRef.current) {
      const todayIndex = days.findIndex(d => isTodayInWarsaw(d.date))
      scrollRef.current.scrollLeft = todayIndex > 0 ? scrollLeftForDayColumn(dayColumnRefs.current[todayIndex]) : 0
    }
  }, [days])

  const inCutMode = isAdmin && !!cutSlotId
  const inCopyMode = isAdmin && (!!copiedSlotId || !!copiedEventId)
  const inPasteMode = inCutMode || inCopyMode

  return (
    <div className="bg-surface-900 rounded-xl border border-surface-800 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-surface-800">
        <button
          aria-label={t('week.previousWeek')}
          onClick={onPrevWeek}
          className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition active:scale-90"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-surface-100">
            {format(start, 'd MMM', { locale })} - {format(end, 'd MMM yyyy', { locale })}
          </h2>
          <button
            onClick={onToday}
            className="px-3 py-1 text-xs font-medium text-primary-400 border border-primary-500/30 rounded-lg hover:bg-primary-500/10 transition active:scale-95"
          >
            {t('week.today')}
          </button>
        </div>

        <button
          aria-label={t('week.nextWeek')}
          onClick={onNextWeek}
          className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition active:scale-90"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Grid */}
      <div ref={scrollRef} className="overflow-x-auto">
        <div className="min-w-[900px]">
          {/* Column headers */}
          <div className="grid border-b border-surface-800" style={{ gridTemplateColumns: `${WEEK_GUTTER_PX}px repeat(7, minmax(0, 1fr))` }}>
            {/* Sticky like the hour labels below — otherwise the header scrolls under nothing
                and today's header sits over the gutter while its column is hidden under it */}
            <div className="sticky left-0 z-[35] bg-surface-900 py-2" />
            {days.map((day, i) => {
              const date = parseCalendarDate(day.date)
              const today = isTodayInWarsaw(day.date)
              const past = isBefore(date, startOfDay(nowInWarsaw()))
              const dayEvents = dayEventsMap.get(day.date) || []
              return (
                <button
                  key={day.date}
                  onClick={() => onDayClick(day.date)}
                  className={clsx(
                    'py-2 text-center border-l border-surface-800 transition-colors',
                    today && 'bg-primary-500/10',
                    past && 'opacity-60',
                    !past && 'hover:bg-surface-800/50 cursor-pointer',
                  )}
                >
                  <div className="text-xs text-surface-500 font-medium">{weekdays[i]}</div>
                  <div className={clsx(
                    'text-sm font-semibold',
                    today ? 'text-primary-400' : 'text-surface-200',
                  )}>
                    {format(date, 'd')}
                  </div>
                  {dayEvents.length > 0 && !past && (
                    <div className={clsx(
                      "w-1.5 h-1.5 rounded-full mx-auto mt-0.5",
                      dayEvents.every(e => e.eventType === 'UNAVAILABLE') ? 'bg-slate-500'
                        : dayEvents.every(e => e.eventType === 'CONTACT_DAY') ? 'bg-indigo-500'
                        : dayEvents.every(e => e.currentParticipants >= e.maxParticipants) ? 'bg-amber-500'
                        : 'bg-primary-500'
                    )} />
                  )}
                </button>
              )
            })}
          </div>

          {/* Time grid */}
          <div className="relative grid" style={{ gridTemplateColumns: `${WEEK_GUTTER_PX}px repeat(7, minmax(0, 1fr))` }}>
            {/* Hour labels (sticky left). z-[35]: above everything inside a day column
                (slots z-10, events z-20, long-press ring z-30) — at z-10 today's entries
                were painted over the labels when scrolled under them on a phone. Same value as
                the training week view, which has a `sticky z-40` banner the labels must stay
                under; the navbar is z-50. */}
            <div className="sticky left-0 z-[35] bg-surface-900">
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="relative border-b border-surface-600/50 text-right pr-2 text-xs text-surface-500"
                  style={{ height: HOUR_HEIGHT }}
                >
                  <span className="relative -top-2">{`${hour}:00`}</span>
                  {/* Half-hour tick */}
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-surface-600">·</span>
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((day, dayIndex) => {
              const date = parseCalendarDate(day.date)
              const today = isTodayInWarsaw(day.date)
              const past = isBefore(date, startOfDay(nowInWarsaw()))
              const dayEvents = dayEventsMap.get(day.date) || []

              return (
                <div
                  key={day.date}
                  ref={(el) => { dayColumnRefs.current[dayIndex] = el }}
                  className={clsx(
                    'relative border-l border-surface-800',
                    today && 'bg-primary-500/5',
                    past && 'opacity-50',
                    // Past days accept a paste too: a finished week is the most natural
                    // source AND the admin backfilling one is doing it on purpose.
                    inPasteMode && 'cursor-crosshair',
                  )}
                  style={{ height: TOTAL_HOURS * HOUR_HEIGHT }}
                  onClick={(e) => {
                    if (!inPasteMode || !onColumnClick) return
                    if ((e.target as HTMLElement).closest('button')) return
                    const rect = e.currentTarget.getBoundingClientRect()
                    const relY = e.clientY - rect.top
                    const rawMin = Math.round(relY / HOUR_HEIGHT * 60 / 15) * 15
                    onColumnClick(day.date, snapMinutesToTime(rawMin))
                  }}
                >
                  {/* Hour grid lines */}
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className="absolute w-full border-b border-surface-600/50"
                      style={{ top: (hour - START_HOUR) * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                    >
                      {/* Half-hour line */}
                      <div className="absolute w-full border-b border-surface-700/40" style={{ top: '50%' }} />
                    </div>
                  ))}

                  {/* Unavailable (absence) fill — spans the day, broken around real slots/windows */}
                  {dayEvents.filter((event) => event.eventType === 'UNAVAILABLE').flatMap((event) => {
                    const isFirst = day.date === event.startDate
                    const isLast = day.date === event.endDate
                    const rangeStart = event.startTime && isFirst ? timeToMinutes(event.startTime) : GRID_START_MIN
                    const rangeEnd = event.endTime && isLast ? timeToMinutes(event.endTime) : GRID_END_MIN
                    const slotCovers = day.slots.map((s) => [timeToMinutes(s.startTime), timeToMinutes(s.endTime)] as [number, number])
                    const segments = subtractIntervals(rangeStart, rangeEnd, slotCovers)
                    // Label goes on the tallest segment so it stays visible even when a slot
                    // covers the spot where it would normally sit (the natural top of the range).
                    let labelIdx = 0
                    for (let k = 1; k < segments.length; k++) {
                      if (segments[k][1] - segments[k][0] > segments[labelIdx][1] - segments[labelIdx][0]) labelIdx = k
                    }
                    return segments.map(([segStart, segEnd], i) => {
                      const top = (segStart - GRID_START_MIN) / 60 * HOUR_HEIGHT
                      const height = (segEnd - segStart) / 60 * HOUR_HEIGHT
                      const label = i === labelIdx && height >= 24 && (
                        <div className="px-1.5 py-0.5">
                          <div className="text-[11px] font-semibold leading-tight truncate">{t('event.unavailable')}</div>
                          <div className="text-[10px] leading-tight truncate opacity-80">{event.title}</div>
                        </div>
                      )
                      return (
                        <div
                          key={`${event.id}-unavail-${i}`}
                          className={clsx(
                            'group/unavail absolute left-1 right-1 z-[1] rounded border border-slate-500/40 bg-slate-600/25 text-slate-300 overflow-hidden',
                            copiedEventId === event.id && 'ring-2 ring-dashed ring-primary-400',
                          )}
                          style={{ top, height }}
                        >
                          {/* With the clipboard armed the slab stops being a button: an
                              absence covers whole days, so leaving it clickable meant the
                              paste click landed on it instead of on the column beneath. */}
                          {inPasteMode ? (
                            <div className="w-full h-full">{label}</div>
                          ) : (
                            <button
                              onClick={() => onEventClick(event)}
                              title={event.title}
                              className="w-full h-full text-left hover:bg-slate-600/35 transition-colors cursor-pointer"
                            >
                              {label}
                            </button>
                          )}
                          {isAdmin && onEventCopy && i === labelIdx && (
                            <button
                              onClick={(e) => { e.stopPropagation(); onEventCopy(event) }}
                              className="absolute top-0.5 right-0.5 p-0.5 rounded bg-surface-900/70 text-surface-300 hover:text-primary-300 opacity-0 group-hover/unavail:opacity-100 transition-opacity"
                              title={t('slotActions.copyEvent')}
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      )
                    })
                  })}

                  {/* Range tint — enrollable events fill their time span behind the slots.
                      First day from startTime → grid end, middle days full grid, last day
                      grid start → endTime; all-day (no time) fills the whole grid. Sits under
                      slots (z-[1] < z-10) so slots stay visible + clickable; clicking an empty
                      part of the tint opens the event modal (same as the top bar). */}
                  {dayEvents
                    .filter((event) => event.eventType !== 'UNAVAILABLE' && event.eventType !== 'CONTACT_DAY')
                    .map((event) => {
                      const isFirst = day.date === event.startDate
                      const isLast = day.date === event.endDate
                      const rangeStart = event.startTime && isFirst ? timeToMinutes(event.startTime) : GRID_START_MIN
                      const rangeEnd = event.endTime && isLast ? timeToMinutes(event.endTime) : GRID_END_MIN
                      const from = Math.max(rangeStart, GRID_START_MIN)
                      const to = Math.min(rangeEnd, GRID_END_MIN)
                      if (to <= from) return null
                      const top = (from - GRID_START_MIN) / 60 * HOUR_HEIGHT
                      const height = (to - from) / 60 * HOUR_HEIGHT
                      const color = eventColorMap.get(event.id) ?? getEventColorByIndex(event.id, event.eventType, event.currentParticipants >= event.maxParticipants)
                      const tintClass = clsx(
                        'absolute left-0.5 right-0.5 z-[1] overflow-hidden rounded-sm border-l-2',
                        color.barBorder,
                        copiedEventId === event.id && 'ring-2 ring-dashed ring-primary-400',
                      )
                      const fill = <span className={clsx('absolute inset-0 opacity-10', color.dot)} />
                      // Same reason as the absence slab: the tint spans the event's whole
                      // range, so while pasting it must let the click through to the column.
                      return inPasteMode ? (
                        <div key={`${event.id}-tint`} className={tintClass} style={{ top, height }}>
                          {fill}
                        </div>
                      ) : (
                        <button
                          key={`${event.id}-tint`}
                          onClick={() => onEventClick(event)}
                          title={event.title}
                          aria-label={event.title}
                          className={clsx(tintClass, 'cursor-pointer')}
                          style={{ top, height }}
                        >
                          {fill}
                        </button>
                      )
                    })}

                  {/* Event title bars — anchored at the event's start hour on its first day
                      (grid top on continuation days / all-day, matching where the tint begins).
                      Bars sharing the same anchor stack downward so they don't overlap. */}
                  {(() => {
                    const stackByTop = new Map<number, number>()
                    return dayEvents.filter((event) => event.eventType !== 'UNAVAILABLE').map((event) => {
                      const isFirst = day.date === event.startDate
                      const anchorMin = event.startTime && isFirst
                        ? Math.max(timeToMinutes(event.startTime), GRID_START_MIN)
                        : GRID_START_MIN
                      const baseTop = (anchorMin - GRID_START_MIN) / 60 * HOUR_HEIGHT
                      const stackIdx = stackByTop.get(baseTop) ?? 0
                      stackByTop.set(baseTop, stackIdx + 1)
                      const color = eventColorMap.get(event.id) ?? getEventColorByIndex(event.id, event.eventType, event.currentParticipants >= event.maxParticipants)
                      return (
                        <div
                          key={event.id}
                          className={clsx(
                            'group/event absolute left-0.5 right-0.5 z-20 rounded border overflow-hidden',
                            color.barBorder,
                            copiedEventId === event.id && 'ring-2 ring-dashed ring-primary-400',
                          )}
                          style={{ top: baseTop + stackIdx * 22 }}
                        >
                          <button
                            onClick={() => onEventClick(event)}
                            title={event.title}
                            className={clsx(
                              'w-full px-1 py-0.5 flex items-center gap-1 text-left text-[11px] leading-snug font-medium transition-colors cursor-pointer',
                              color.barBg, color.barText, color.barHover,
                            )}
                          >
                            {noteMarks?.events.has(event.id) && (
                              <NotebookPen
                                className="w-2.5 h-2.5 shrink-0 text-amber-500"
                                aria-label={t('event.hasPrivateNote')}
                              />
                            )}
                            <span className="truncate">{event.title}</span>
                          </button>
                          {/* The bar is the only piece of an event that is always on screen
                              (the tint hides under slots), so the copy handle lives here. */}
                          {isAdmin && onEventCopy && (
                            <button
                              onClick={(e) => { e.stopPropagation(); onEventCopy(event) }}
                              className="absolute top-0 right-0 h-full px-1 bg-surface-900/70 text-surface-300 hover:text-primary-300 opacity-0 group-hover/event:opacity-100 transition-opacity"
                              title={t('slotActions.copyEvent')}
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      )
                    })
                  })()}

                  {/* Slots */}
                  {day.slots.map((slot: TimeSlot) => {
                    const { top, height } = getSlotPosition(slot.startTime, slot.endTime)
                    const isClickable = isAdmin || slot.status === 'AVAILABLE' || slot.status === 'FULL' || slot.status === 'AVAILABILITY_WINDOW' || slot.status === 'BOOKING_CLOSED' || slot.isUserRegistered
                    const showTitle = height >= 30
                    const dragging = isBeingDragged(slot.id)
                    const isCut = cutSlotId === slot.id
                    const isCopied = copiedSlotId === slot.id
                    // PAST status arrives from the START time — for the admin a slot is "finished"
                    // only after its end time, so an ongoing slot can still be moved/edited.
                    const hasEnded = slot.status === 'PAST' && parseCalendarDateTime(day.date, slot.endTime) < nowInWarsaw()
                    const isDraggable = isAdmin && !hasEnded
                    const isPending = pendingSlotId === slot.id
                    const isLongPressing = longPressSlotId === slot.id
                    // "By invitation" (purple) only for anonymous users — a logged-in non-invitee
                    // sees a plain "full". An invitee gets AVAILABLE status anyway.
                    const invitedOnly = !isAuthenticated && slot.status === 'FULL' && slot.reservedSeats > 0 && !slot.isReservedForUser && !slot.isUserRegistered

                    return (
                      <div
                        key={slot.id}
                        className={clsx(
                          'group absolute left-1 right-1 rounded border transition-colors z-10',
                          isPending ? 'overflow-visible' : 'overflow-hidden',
                          isPending
                            ? 'bg-red-600/40 border-red-400/70 text-red-200'
                            : invitedOnly
                            ? 'bg-violet-600/30 border-violet-500/50 text-violet-200'
                            : getSlotColors(slot.status),
                          isDraggable && !dragging && 'cursor-grab',
                          dragging && 'opacity-30 cursor-grabbing',
                          isCut && 'ring-2 ring-dashed ring-amber-400 opacity-60',
                          isCopied && 'ring-2 ring-dashed ring-primary-400',
                          isLongPressing && !dragging && 'ring-2 ring-primary-400/60 z-30',
                          slot.isUserRegistered && !isPending && 'ring-1 ring-primary-400',
                        )}
                        style={{ top, height }}
                        onPointerDown={isDraggable
                          ? (e) => onSlotPointerDown(slot.id, day.date, slot.startTime, slot.endTime, e)
                          : undefined
                        }
                      >
                        {/* Slot content — clickable area */}
                        <button
                          onClick={() => {
                            if (wasJustDragged(slot.id)) return
                            if (isClickable) onSlotClick(slot.id)
                          }}
                          disabled={!isClickable}
                          // A long press starts a drag here, so `:active` would dim the tile
                          // for the whole hold and stack with the drag fade; the long-press
                          // ring is this tile's touch feedback (see `index.css`).
                          data-press={isDraggable ? 'off' : undefined}
                          className={clsx(
                            'w-full h-full px-1.5 py-0.5 text-left',
                            isClickable && 'cursor-pointer',
                            !isClickable && 'cursor-default',
                            isDraggable && 'select-none',
                          )}
                        >
                          {/* In the flow, ahead of the time, rather than pinned to a corner:
                              the top-right holds the hover-revealed admin cluster and the
                              registered dot, and a short slot is only 30px tall, so an
                              absolutely placed icon would land on the time itself. */}
                          <div className="flex items-center gap-1 text-[11px] font-semibold leading-tight">
                            {noteMarks?.slots.has(slot.id) && (
                              <NotebookPen
                                className="w-2.5 h-2.5 shrink-0 text-amber-500"
                                aria-label={t('slot.hasPrivateNote')}
                              />
                            )}
                            {/* Amber, like every other "this is a task" signal here: the hour was
                                worked and nothing in the app knows who owes for it. */}
                            {unassignedMarks?.slots.has(slot.id) && (
                              <CircleAlert
                                className="w-2.5 h-2.5 shrink-0 text-amber-500"
                                aria-label={t('day.closedSessionNoPayer')}
                              />
                            )}
                            <span className="truncate">
                              {slot.startTime.slice(0, 5)} - {slot.endTime.slice(0, 5)}
                            </span>
                          </div>
                          {showTitle && (
                            <div className="text-[10px] leading-tight truncate opacity-80">
                              {slot.status === 'FULL' && !slot.isUserRegistered
                                ? (invitedOnly ? t('day.invitedOnly') : t('day.fullWaitlist'))
                                : slot.eventTitle || getStatusLabel(slot.status, t)}
                            </div>
                          )}
                          {slot.isUserRegistered && (
                            <div className="absolute top-0.5 right-0.5 w-1.5 h-1.5 bg-primary-400 rounded-full" />
                          )}
                        </button>

                        {/* Admin action buttons — a finished slot keeps only "copy": the
                            week that just happened is the best template for the next one,
                            while moving it (cut/drag) would be editing history, and
                            notifying its participants would be a message about the past. */}
                        {isAdmin && (
                          <div
                            data-admin-action
                            className={clsx(
                              'absolute flex z-20',
                              isPending
                                ? 'top-0 right-0 gap-1 p-0.5'
                                : 'top-0.5 right-0.5 gap-0.5 opacity-0 group-hover:opacity-100'
                            )}
                          >
                            {isPending ? (
                              <>
                                <button
                                  data-admin-action
                                  onClick={(e) => { e.stopPropagation(); onConfirmSlotMove?.(slot.id) }}
                                  className="p-1.5 sm:p-0.5 rounded bg-green-900/80 text-green-300 hover:text-green-100 transition-colors"
                                  title={t('slotActions.confirmMove')}
                                >
                                  <Check className="w-4 h-4 sm:w-3 sm:h-3" />
                                </button>
                                <button
                                  data-admin-action
                                  onClick={(e) => { e.stopPropagation(); onCancelSlotMove?.(slot.id) }}
                                  className="p-1.5 sm:p-0.5 rounded bg-red-900/80 text-red-300 hover:text-red-100 transition-colors"
                                  title={t('slotActions.cancelMove')}
                                >
                                  <X className="w-4 h-4 sm:w-3 sm:h-3" />
                                </button>
                              </>
                            ) : (
                              <>
                                {!hasEnded && !slot.isAvailabilityWindow && slot.currentParticipants > 0 && onNotifyParticipants && (
                                  <button
                                    data-admin-action
                                    onClick={(e) => { e.stopPropagation(); onNotifyParticipants(slot.id) }}
                                    className="p-0.5 rounded bg-surface-900/70 text-surface-300 hover:text-amber-300 transition-colors"
                                    title={t('slotActions.notify')}
                                  >
                                    <Bell className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                {onSlotCopy && (
                                  <button
                                    data-admin-action
                                    onClick={(e) => { e.stopPropagation(); onSlotCopy(slot, day.date) }}
                                    className="p-0.5 rounded bg-surface-900/70 text-surface-300 hover:text-primary-300 transition-colors"
                                    title={t('slotActions.copySlot')}
                                  >
                                    <Copy className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                {!hasEnded && onSlotCut && (
                                  <button
                                    data-admin-action
                                    onClick={(e) => { e.stopPropagation(); onSlotCut(slot, day.date) }}
                                    className="p-0.5 rounded bg-surface-900/70 text-surface-300 hover:text-amber-300 transition-colors"
                                    title={t('slotActions.cutSlot')}
                                  >
                                    <Scissors className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {/* Resize handle */}
                        {isDraggable && (
                          <div
                            data-admin-action
                            className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize z-20"
                            style={{ touchAction: 'none' }}
                            onPointerDown={(e) => onResizePointerDown(slot.id, day.date, slot.startTime, slot.endTime, e)}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Drag ghost */}
      {dragState?.ghost && (
        <div
          className="fixed z-50 pointer-events-none rounded border-2 border-primary-400 bg-primary-500/25"
          style={{
            left: dragState.ghost.left,
            top: dragState.ghost.top,
            width: dragState.ghost.width,
            height: dragState.ghost.height,
          }}
        />
      )}
    </div>
  )
}
