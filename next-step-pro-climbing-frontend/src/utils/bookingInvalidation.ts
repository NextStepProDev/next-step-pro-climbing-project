import type { QueryClient } from '@tanstack/react-query'

/*
 * What a change to someone's booking makes stale, in one place per kind of term.
 *
 * About twenty mutations — booking, cancelling, the waitlist, offers, group size — each listed
 * the keys they refresh by hand, and the lists drifted: joining an event waitlist forgot the
 * navbar badge's queue; "My reservations" never refreshed the slot or event details it opens in
 * its own modal; and booking an invited term from the calendar left the invitation card and its
 * badge in place. The default stale time is five minutes, so each gap showed the old state that
 * long. Prefixes on purpose: refreshing one query too many is cheap, missing one is the bug.
 *
 * Not a key factory (docs/DUPLICATION.md keeps that decision): the keys stay where they are
 * queried, this only says which of them a booking change touches.
 */

/** A booking on a standalone slot was made, changed, cancelled, or its waitlist moved. */
export function invalidateSlotBooking(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: ['calendar'] })
  queryClient.invalidateQueries({ queryKey: ['slot'] })
  queryClient.invalidateQueries({ queryKey: ['reservations'] })
  queryClient.invalidateQueries({ queryKey: ['invitations'] })
}

/**
 * The same for an event. With no id, every cached event summary goes — "My reservations" acts
 * on events without knowing which ones the calendar has cached.
 */
export function invalidateEventBooking(queryClient: QueryClient, eventId?: string): void {
  queryClient.invalidateQueries({ queryKey: ['calendar'] })
  queryClient.invalidateQueries({ queryKey: eventId ? ['eventSummary', eventId] : ['eventSummary'] })
  queryClient.invalidateQueries({ queryKey: ['reservations'] })
  queryClient.invalidateQueries({ queryKey: ['invitations'] })
}
