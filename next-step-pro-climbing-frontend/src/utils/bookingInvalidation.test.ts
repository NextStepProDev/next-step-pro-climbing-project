import { describe, it, expect } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { invalidateEventBooking, invalidateSlotBooking } from './bookingInvalidation'

/* Asserted on the cache, the way a screen sees it: every query a booking change touches must be
   marked stale, whatever key shape it was cached under. Each case is a gap that showed old state
   for up to the five-minute stale time. */

function clientWith(keys: unknown[][]): QueryClient {
  const client = new QueryClient()
  for (const key of keys) client.setQueryData(key, {})
  return client
}

const stale = (client: QueryClient, key: unknown[]) => client.getQueryState(key)?.isInvalidated

describe('invalidateSlotBooking', () => {
  it('refreshes everything a slot booking shows up in', () => {
    const keys = [
      ['calendar', 'month', '2030-06'],
      ['slot', 'slot-1'],                 // the detail "My reservations" opens in its own modal
      ['reservations', 'upcoming'],
      ['reservations', 'waitlist'],       // the navbar badge's queue
      ['invitations', 'my'],              // the invitation card and its badge
    ]
    const client = clientWith(keys)

    invalidateSlotBooking(client)

    for (const key of keys) expect(stale(client, key), JSON.stringify(key)).toBe(true)
  })
})

describe('invalidateEventBooking', () => {
  it('refreshes the event it names and leaves other events alone', () => {
    const client = clientWith([['eventSummary', 'event-1'], ['eventSummary', 'event-2'], ['reservations', 'event-waitlist']])

    invalidateEventBooking(client, 'event-1')

    expect(stale(client, ['eventSummary', 'event-1'])).toBe(true)
    expect(stale(client, ['eventSummary', 'event-2'])).toBe(false)
    expect(stale(client, ['reservations', 'event-waitlist'])).toBe(true)
  })

  it('refreshes every cached event when it does not know which one changed', () => {
    const client = clientWith([['eventSummary', 'event-1'], ['eventSummary', 'event-2'], ['invitations', 'my']])

    invalidateEventBooking(client)

    expect(stale(client, ['eventSummary', 'event-1'])).toBe(true)
    expect(stale(client, ['eventSummary', 'event-2'])).toBe(true)
    expect(stale(client, ['invitations', 'my'])).toBe(true)
  })
})
