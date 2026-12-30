import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AdminReservationsPanel } from './AdminReservationsPanel'
import { adminApi } from '../../api/client'
import type { ReservationAdmin } from '../../types'

vi.mock('../../api/client', () => ({
  adminApi: {
    getUpcomingReservations: vi.fn(),
    getAdminWaitlists: vi.fn(),
    getPastReservations: vi.fn(),
    markReservationsSeen: vi.fn(),
  },
}))

function booking(id: number, date: string, event?: { id: string; start: string; end: string }): ReservationAdmin {
  return {
    id: `r${id}`, userFullName: `Osoba ${id}`, userEmail: `o${id}@test.pl`, userPhone: '', date,
    startTime: '10:00:00', endTime: '12:00:00', title: event ? 'Obóz' : `Trening ${id}`, comment: null, participants: 1,
    eventStartDate: event?.start ?? null, eventEndDate: event?.end ?? null, eventId: event?.id ?? null, isNew: false,
  }
}

describe('AdminReservationsPanel — archive', () => {
  beforeEach(() => {
    vi.mocked(adminApi.getUpcomingReservations).mockResolvedValue([])
    vi.mocked(adminApi.getAdminWaitlists).mockResolvedValue({ slotWaitlists: [], eventWaitlists: [] })
    vi.mocked(adminApi.markReservationsSeen).mockResolvedValue(undefined)
  })

  // Pages were cut from booking rows, before the rows were gathered into cards: a course at the
  // edge came out as two cards, each missing people, and deleting one of them deleted both.
  it('should never split one event between two pages', async () => {
    const camp = { id: 'camp', start: '2026-11-01', end: '2026-11-03' }
    vi.mocked(adminApi.getPastReservations).mockResolvedValue([
      ...Array.from({ length: 13 }, (_, i) => booking(i, `2026-11-${String(28 - i).padStart(2, '0')}`)),
      ...Array.from({ length: 6 }, (_, i) => booking(100 + i, '2026-11-03', camp)),
      booking(200, '2026-10-01'), booking(201, '2026-09-01'), booking(202, '2026-08-01'),
    ])
    render(<QueryClientProvider client={new QueryClient()}><AdminReservationsPanel /></QueryClientProvider>)
    await userEvent.click(await screen.findByRole('button', { name: "Archive" }))

    const camps = await screen.findAllByText('Obóz')
    expect(camps).toHaveLength(1)
    const card = camps[0].closest<HTMLElement>('.bg-surface-900')!
    expect(within(card).getByRole('button', { name: /6/ })).toBeInTheDocument()

    const next = screen.getAllByRole('button').at(-1)!
    await userEvent.click(next)
    expect(screen.queryByText('Obóz')).not.toBeInTheDocument()
    expect(screen.getByText(/Osoba 202/)).toBeInTheDocument()
  })
})
