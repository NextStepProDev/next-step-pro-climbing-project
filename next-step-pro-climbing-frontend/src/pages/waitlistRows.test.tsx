import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Calendar, Clock } from 'lucide-react'
import { pl } from 'date-fns/locale'
import { eventWaitlistRow, slotWaitlistRow } from './waitlistRows'
import type { EventWaitlistEntry, WaitlistEntry } from '../types'
import { fixOrphans } from '../utils/typography'

/* The four waitlist sections now share two components, fed by these rows. The silent mistake a
   shared component invites is leaving by the wrong id — an event row sent with a slot's id would
   take someone off the wrong queue, or off none, and look fine on screen. */

const slotEntry = {
  id: 'w1', slotId: 'slot-1', slotDate: '2030-06-10', slotStartTime: '10:00:00', slotEndTime: '11:30:00',
  slotTitle: 'Siła', confirmationDeadline: null,
} as unknown as WaitlistEntry

const eventEntry = {
  id: 'w2', eventId: 'event-1', eventTitle: 'Wyjazd w Jurę', eventStartDate: '2030-06-10',
  eventEndDate: '2030-06-12', confirmationDeadline: '2030-06-01T10:00:00Z',
} as unknown as EventWaitlistEntry

describe('waitlist rows', () => {
  it('leaves a slot queue by the slot and an event queue by the event', () => {
    expect(slotWaitlistRow(slotEntry, pl).leaveId).toBe('slot-1')
    expect(eventWaitlistRow(eventEntry, pl).leaveId).toBe('event-1')
  })

  it('shows a slot by its hours and an event by its date range', () => {
    const slot = slotWaitlistRow(slotEntry, pl)
    const event = eventWaitlistRow(eventEntry, pl)

    expect(render(<>{slot.when}</>).container.textContent).toContain('10:00 - 11:30')
    // Rendered text carries Polish typography (no-break space after one-letter words).
    expect(render(<>{event.title}</>).container.textContent).toBe(fixOrphans('Wyjazd w Jurę'))
    expect(render(<>{event.when}</>).container.textContent).toContain('12 czerwca 2030')
    expect(slot.whenIcon).toBe(Clock)
    expect(event.whenIcon).toBe(Calendar)
  })

  it('carries the confirmation deadline for an offer', () => {
    expect(eventWaitlistRow(eventEntry, pl).confirmationDeadline).toBe('2030-06-01T10:00:00Z')
  })
})
