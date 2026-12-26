import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CalendarPage } from './CalendarPage'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl', on: () => {}, off: () => {} } }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}))

const auth = { isAuthenticated: true, isAdmin: false }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../hooks/useCalendarPromo', () => ({ useCalendarPromo: () => ({ enabled: false }) }))
vi.mock('../components/ui/PageHead', () => ({ PageHead: () => null }))
vi.mock('../components/contact/ContactModal', () => ({ ContactModal: () => null }))
vi.mock('../components/calendar/SlotDetailModal', () => ({ SlotDetailModal: () => null }))
vi.mock('../components/calendar/EventSignupModal', () => ({ EventSignupModal: () => null }))
vi.mock('../components/admin/useNoteMarks', () => ({ useNoteMarks: () => undefined }))
vi.mock('../components/admin/useUnassignedMarks', () => ({ useUnassignedMarks: () => undefined }))

const cancelForEvent = vi.fn<(eventId: string) => Promise<void>>()
const updateTimeSlot = vi.fn()
const getDayView = vi.fn()
vi.mock('../api/client', () => ({
  calendarApi: {
    getMonthView: () => Promise.resolve({ days: [], events: [] }),
    getWeekView: () => Promise.resolve({ startDate: '2030-06-10', days: [], events: [] }),
    getDayView: (...args: unknown[]) => getDayView(...args),
  },
  reservationApi: { cancelForEvent: (eventId: string) => cancelForEvent(eventId) },
  adminApi: {
    updateTimeSlot: (...args: unknown[]) => updateTimeSlot(...args),
    notifySlotParticipants: vi.fn(),
    revertSlotMoveOnUnload: vi.fn(),
  },
  adminSettlementsApi: {},
}))

// The grid itself is not the subject: what matters is what the page does with a drop and what it
// tells the grid afterwards (`pendingSlotId` is what draws the confirm/undo pair on the slot).
vi.mock('../components/calendar/WeekCalendar', () => ({
  WeekCalendar: ({ onSlotDrop, onCancelSlotMove, pendingSlotId }: {
    onSlotDrop?: (...args: string[]) => void
    onCancelSlotMove?: (slotId: string) => void
    pendingSlotId?: string
  }) => (
    <div>
      <button onClick={() => onSlotDrop?.('slot-1', '2030-06-12', '18:00', '19:00', '2030-06-11', '10:00:00', '11:00:00')}>
        drop
      </button>
      <button onClick={() => onSlotDrop?.('slot-1', '2030-06-13', '18:00', '19:00', '2030-06-12', '18:00:00', '19:00:00')}>
        drop again
      </button>
      <button onClick={() => onCancelSlotMove?.('slot-1')}>undo</button>
      <output>{pendingSlotId ?? 'nothing pending'}</output>
    </div>
  ),
}))

const signedUpEvent = {
  id: 'event-1',
  title: 'Kurs skałkowy',
  description: null,
  location: null,
  eventType: 'COURSE',
  startDate: '2030-06-12',
  endDate: '2030-06-14',
  startTime: null,
  endTime: null,
  isMultiDay: true,
  maxParticipants: 6,
  currentParticipants: 2,
  isUserRegistered: true,
  enrollmentOpen: true,
  courseId: null,
  reservedSeats: 0,
  isReservedForUser: false,
}

function renderPage(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { refreshed: () => invalidate.mock.calls.map(([filters]) => filters?.queryKey) }
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.isAdmin = false
  cancelForEvent.mockResolvedValue(undefined)
  getDayView.mockResolvedValue({ slots: [], events: [signedUpEvent] })
})

/* One tap on the day view used to give up the seat on every day of the event, with no way back
   once somebody from the waitlist took it. Every other screen asks first. */
describe('CalendarPage — signing out of an event from the day view', () => {
  it('should ask before giving the seat up', async () => {
    const user = userEvent.setup()
    renderPage('/calendar?view=month&date=2030-06-12')

    await user.click(await screen.findByRole('button', { name: 'event.cancel' }))

    expect(cancelForEvent).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'confirmCancel.title' })).toBeInTheDocument()
  })

  it('should keep the seat when the answer is no', async () => {
    const user = userEvent.setup()
    renderPage('/calendar?view=month&date=2030-06-12')

    await user.click(await screen.findByRole('button', { name: 'event.cancel' }))
    await user.click(screen.getByRole('button', { name: 'cancel' }))

    expect(cancelForEvent).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('should refresh everything a booking touches once it is cancelled', async () => {
    const user = userEvent.setup()
    const { refreshed } = renderPage('/calendar?view=month&date=2030-06-12')

    await user.click(await screen.findByRole('button', { name: 'event.cancel' }))
    await user.click(screen.getByRole('button', { name: 'confirmCancel.confirm' }))

    await waitFor(() => expect(cancelForEvent).toHaveBeenCalledWith('event-1'))
    // The month behind the day view counts free seats, and the event's own card is cached by id.
    await waitFor(() => expect(refreshed()).toEqual(expect.arrayContaining([
      ['calendar'], ['eventSummary', 'event-1'], ['reservations'],
    ])))
  })
})

/* The banner offers "confirm" (which mails the participants) and "undo". Neither may describe a
   move the server refused. */
describe('CalendarPage — a slot move the server refuses', () => {
  const refused = new Error('slot is in the past')
  const saved = { slot: { currentParticipants: 2 }, notifiedCount: 0, hadParticipants: true }

  beforeEach(() => {
    auth.isAdmin = true
  })

  it('should say so and stop calling the slot moved', async () => {
    updateTimeSlot.mockRejectedValue(refused)
    const user = userEvent.setup()
    const { refreshed } = renderPage('/calendar')

    await user.click(await screen.findByRole('button', { name: 'drop' }))

    expect(await screen.findByText('slot is in the past')).toBeInTheDocument()
    expect(screen.getByText('nothing pending')).toBeInTheDocument()
    expect(screen.queryByText('adminBanners.moved')).not.toBeInTheDocument()
    // The usual reason for a refusal is a grid that no longer matches the server
    expect(refreshed()).toContainEqual(['calendar'])
  })

  it('should keep offering the undo of an earlier move when only the second one failed', async () => {
    updateTimeSlot.mockResolvedValueOnce(saved).mockRejectedValueOnce(refused).mockResolvedValueOnce(saved)
    const user = userEvent.setup()
    renderPage('/calendar')

    await user.click(await screen.findByRole('button', { name: 'drop' }))
    await user.click(screen.getByRole('button', { name: 'drop again' }))
    expect(await screen.findByText('slot is in the past')).toBeInTheDocument()
    expect(screen.getByText('slot-1')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'undo' }))
    expect(updateTimeSlot).toHaveBeenLastCalledWith('slot-1', {
      date: '2030-06-11', startTime: '10:00:00', endTime: '11:00:00', sendNotifications: false,
    })
  })

  it('should offer the undo again when the undo itself failed', async () => {
    updateTimeSlot.mockResolvedValueOnce(saved).mockRejectedValueOnce(refused)
    const user = userEvent.setup()
    renderPage('/calendar')

    await user.click(await screen.findByRole('button', { name: 'drop' }))
    await user.click(screen.getByRole('button', { name: 'undo' }))

    expect(await screen.findByText('slot is in the past')).toBeInTheDocument()
    expect(screen.getByText('slot-1')).toBeInTheDocument()
  })
})
