import type { ReactNode } from 'react'
import { format, type Locale } from 'date-fns'
import { Calendar, Clock } from 'lucide-react'
import { parseCalendarDate } from '../utils/calendarDate'
import type { EventWaitlistEntry, WaitlistEntry } from '../types'

/*
 * The four waitlist sections in "My reservations" — an offer or a place in the queue, for a slot
 * or an event — were two components copied for events, differing only in the heading of each row
 * and in which id leaving takes. A row carries exactly that, built here; one component per state
 * renders it. Kept apart from the page so the one silent mistake — an event row leaving by the
 * slot's id — can be tested on its own.
 */
export interface WaitlistRow {
  id: string
  /** What leaving the queue is addressed by: the slot or the event. */
  leaveId: string
  title: ReactNode
  /** Time for a slot, the date range for an event. */
  when: ReactNode
  whenIcon: typeof Clock
  confirmationDeadline: string | null
}

export function slotWaitlistRow(entry: WaitlistEntry, locale: Locale): WaitlistRow {
  return {
    id: entry.id,
    leaveId: entry.slotId,
    title: (
      <span className="font-medium text-surface-100 capitalize">
        {format(parseCalendarDate(entry.slotDate), 'EEEE, d MMMM yyyy', { locale })}
      </span>
    ),
    when: (
      <>
        <span>{entry.slotStartTime.slice(0, 5)} - {entry.slotEndTime.slice(0, 5)}</span>
        {entry.slotTitle && <span className="text-primary-400">· {entry.slotTitle}</span>}
      </>
    ),
    whenIcon: Clock,
    confirmationDeadline: entry.confirmationDeadline,
  }
}

export function eventWaitlistRow(entry: EventWaitlistEntry, locale: Locale): WaitlistRow {
  return {
    id: entry.id,
    leaveId: entry.eventId,
    title: <span className="font-medium text-surface-100">{entry.eventTitle}</span>,
    when: (
      <span>
        {format(parseCalendarDate(entry.eventStartDate), 'd MMMM', { locale })}
        {entry.eventStartDate !== entry.eventEndDate && (
          <> – {format(parseCalendarDate(entry.eventEndDate), 'd MMMM yyyy', { locale })}</>
        )}
        {entry.eventStartDate === entry.eventEndDate && (
          <> {format(parseCalendarDate(entry.eventStartDate), 'yyyy', { locale })}</>
        )}
      </span>
    ),
    whenIcon: Calendar,
    confirmationDeadline: entry.confirmationDeadline,
  }
}
