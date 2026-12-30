import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { skipToken, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useDateLocale } from '../utils/dateFnsLocale'
import { Calendar, ChevronDown, ChevronRight } from 'lucide-react'
import { reservationApi, calendarApi, trainingRequestApi, trainingCalendarApi, contactApi } from '../api/client'
import { MyConversationSection } from '../components/contact/MyConversationSection'
import { UnsentLeaveDialog } from '../components/contact/UnsentMessage'
import { useChildDirty } from '../hooks/useChildDirty'
import { useLeaveGuard } from '../hooks/useLeaveGuard'
import { useAuth } from '../context/AuthContext'
import { athleteAdapter } from '../components/training/trainingCalendarAdapter'
import { athleteAscentAdapter } from '../components/ascents/ascentAdapter'
import { TrainingConsentGate } from '../components/training/TrainingConsentGate'
import { getErrorMessage } from '../utils/errors'
import { invalidateEventBooking, invalidateSlotBooking } from '../utils/bookingInvalidation'
import { LoadingSpinner } from '../components/ui/LoadingSpinner'
import { QueryError } from '../components/ui/QueryError'
import { Button } from '../components/ui/Button'
import { SlotDetailModal } from '../components/calendar/SlotDetailModal'
import { EventSignupModal } from '../components/calendar/EventSignupModal'
import { eventWaitlistRow, slotWaitlistRow } from './waitlistRows'
import { MySubscriptionCard } from '../components/subscription/MySubscriptionCard'
import { UpcomingReservations } from './myReservations/UpcomingReservations'
import { PastReservations } from './myReservations/PastReservations'
import { InvitationsSection } from './myReservations/InvitationsSection'
import { WaitlistPendingSection, WaitlistWaitingSection } from './myReservations/WaitlistSections'
import { TrainingRequestsSection } from './myReservations/TrainingRequestsSection'

const TrainingCalendarSection = lazy(() =>
  import('../components/training/TrainingCalendarSection')
    .then((m) => ({ default: m.TrainingCalendarSection })))

const AscentsSection = lazy(() =>
  import('../components/ascents/AscentsSection')
    .then((m) => ({ default: m.AscentsSection })))

type MyTab = 'reservations' | 'calendar' | 'ascents' | 'messages'

export function MyReservationsPage() {
  const { t } = useTranslation('reservations')
  const { t: tTraining } = useTranslation('training')
  const { t: tAscents } = useTranslation('ascents')
  const locale = useDateLocale()
  const { user, refreshUser } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [showArchive, setShowArchive] = useState(false)

  // Athlete-only tab: the personal training calendar (TrainingPeaks-style)
  const isAthlete = !!user?.isAthlete
  // GDPR art. 9 gate — one-time, and also for athletes who had the calendar before it existed.
  // Scoped to the CALENDAR alone: the logbook carries no health data and is open to everyone.
  const needsTrainingConsent = isAthlete && !user?.trainingConsentGiven
  const tabParam = searchParams.get('tab')
  const activeTab: MyTab =
    tabParam === 'ascents' ? 'ascents'
      : tabParam === 'messages' ? 'messages'
      : (isAthlete && tabParam === 'calendar') ? 'calendar'
        : 'reservations'

  // An unsent chat message: asked about before a tab switch, a link or a refresh drops it
  const [isChatDirty, reportChatDirty] = useChildDirty(activeTab === 'messages')
  const leaveGuard = useLeaveGuard(isChatDirty)

  const switchTab = (tab: MyTab) => {
    if (tab === activeTab) return
    leaveGuard.guard(() => applyTab(tab))
  }

  const applyTab = (tab: MyTab) => {
    const params = new URLSearchParams(searchParams)
    if (tab === 'reservations') params.delete('tab')
    else params.set('tab', tab)
    // The calendar's own view/anchor params are meaningless anywhere else, so they are dropped
    // on the way OUT of the calendar rather than only on the way back to reservations
    if (tab !== 'calendar') {
      params.delete('cal')
      params.delete('calDate')
    }
    // Same reasoning for the logbook's terrain switch
    if (tab !== 'ascents') params.delete('ter')
    setSearchParams(params, { replace: true })
  }

  // Badge on the calendar tab (shared cache with the Navbar poll)
  const { data: trainingNotifications } = useQuery({
    queryKey: ['trainingCalendar', 'notifications'],
    queryFn: trainingCalendarApi.getNotifications,
    enabled: isAthlete,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    // Server-side per-account read marker: reading on one device must clear the
    // badge on another. Re-check on focus/mount instead of serving the cached
    // (pre-read) count until the next 60s poll.
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const calendarBadge = trainingNotifications?.newCount ?? 0

  // An answer from the team not seen yet (shared cache with the Navbar poll)
  const { data: conversationUnseen } = useQuery({
    queryKey: ['conversation', 'unseen'],
    queryFn: contactApi.getUnseen,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  })
  const messagesBadge = conversationUnseen?.unseenReply ?? false
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['reservations', 'upcoming'],
    queryFn: reservationApi.getMyUpcoming,
  })

  const { data: pastData, isLoading: pastLoading, isError: pastError, error: pastErrorObj } = useQuery({
    queryKey: ['reservations', 'past'],
    queryFn: reservationApi.getMyPast,
    enabled: showArchive,
  })

  const { data: slotDetail } = useQuery({
    queryKey: ['slot', selectedSlotId],
    queryFn: selectedSlotId ? () => calendarApi.getSlotDetails(selectedSlotId) : skipToken,
    // Detail-by-id feeding the slot modal: opening a different slot must not
    // flash the previously opened slot. Opt out of the global keepPreviousData.
    placeholderData: undefined,
  })

  const { data: eventSummary } = useQuery({
    queryKey: ['eventSummary', selectedEventId],
    queryFn: selectedEventId ? () => calendarApi.getEventSummary(selectedEventId) : skipToken,
    // Detail-by-id feeding the event modal: opt out so opening a different
    // event never flashes the previously opened one.
    placeholderData: undefined,
  })

  const cancelMutation = useMutation({
    mutationFn: reservationApi.cancel,
    onSuccess: () => invalidateSlotBooking(queryClient),
  })

  const cancelEventMutation = useMutation({
    mutationFn: reservationApi.cancelForEvent,
    onSuccess: () => invalidateEventBooking(queryClient),
  })

  const { data: waitlistData } = useQuery({
    queryKey: ['reservations', 'waitlist'],
    queryFn: reservationApi.getMyWaitlist,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })

  const { data: eventWaitlistData } = useQuery({
    queryKey: ['reservations', 'event-waitlist'],
    queryFn: reservationApi.getMyEventWaitlist,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })

  const { data: trainingRequests } = useQuery({
    queryKey: ['trainingRequests', 'my'],
    queryFn: trainingRequestApi.getMy,
  })

  // Pending invitations — same cache as the navbar badge
  const { data: invitations } = useQuery({
    queryKey: ['invitations', 'my'],
    queryFn: reservationApi.getMyInvitations,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    // Reflect state across devices on focus/mount, not just on the next poll.
    staleTime: 0,
    refetchOnWindowFocus: true,
  })

  const confirmOfferMutation = useMutation({
    mutationFn: reservationApi.confirmWaitlistOffer,
    // Settled, not success: an offer lost to somebody faster has to leave the list too.
    onSettled: () => invalidateSlotBooking(queryClient),
  })

  const leaveWaitlistMutation = useMutation({
    mutationFn: reservationApi.leaveWaitlist,
    onSuccess: () => invalidateSlotBooking(queryClient),
  })

  const confirmEventOfferMutation = useMutation({
    mutationFn: reservationApi.confirmEventWaitlistOffer,
    onSettled: () => invalidateEventBooking(queryClient),
  })

  const leaveEventWaitlistMutation = useMutation({
    mutationFn: reservationApi.leaveEventWaitlist,
    onSuccess: () => invalidateEventBooking(queryClient),
  })

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <QueryError error={error} onRetry={() => refetch()} />
      </div>
    )
  }

  const slots = data?.slots ?? []
  const events = data?.events ?? []
  const hasWaitlist = (waitlistData?.length ?? 0) > 0 || (eventWaitlistData?.length ?? 0) > 0
  const hasInvitations = (invitations?.length ?? 0) > 0
  const isEmpty = slots.length === 0 && events.length === 0 && !hasWaitlist && !hasInvitations

  const pastSlots = pastData?.slots ?? []
  const pastEvents = pastData?.events ?? []
  const hasPastData = pastSlots.length > 0 || pastEvents.length > 0

  const handleSlotModalClose = () => {
    setSelectedSlotId(null)
    invalidateSlotBooking(queryClient)
  }

  const handleEventModalClose = () => {
    setSelectedEventId(null)
    invalidateEventBooking(queryClient)
  }

  return (
    // The week grid is min-w-[900px]; max-w-4xl (~832px of content) would force a horizontal
    // scroll where the sticky hour gutter overlaps Monday — widen for the calendar tab
    <div className={`${activeTab === 'reservations' || activeTab === 'messages' ? 'max-w-4xl' : 'max-w-6xl'} mx-auto px-4 sm:px-6 lg:px-8 py-8`}>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-surface-100 mb-2">
          {t('title')}
        </h1>
        <p className="text-surface-400">
          {t('subtitle')}
        </p>
      </div>

      {/* Reservations and the logbook are everybody's; the training calendar needs the flag */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          onClick={() => switchTab('reservations')}
          className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
            activeTab === 'reservations'
              ? 'bg-primary-600 border-primary-500 text-white'
              : 'bg-surface-900 border-surface-700 text-surface-400 hover:text-surface-200'
          }`}
        >
          {tTraining('tabs.reservations')}
        </button>
        {isAthlete && (
          <button
            onClick={() => switchTab('calendar')}
            className={`relative px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
              activeTab === 'calendar'
                ? 'bg-primary-600 border-primary-500 text-white'
                : 'bg-surface-900 border-surface-700 text-surface-400 hover:text-surface-200'
            }`}
          >
            {tTraining('tabs.calendar')}
            {calendarBadge > 0 && (
              <span className="absolute -top-2 -right-2 min-w-5 h-5 px-1 flex items-center justify-center text-[11px] font-semibold text-white bg-rose-500 rounded-full">
                {calendarBadge}
              </span>
            )}
          </button>
        )}
        <button
          onClick={() => switchTab('ascents')}
          className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
            activeTab === 'ascents'
              ? 'bg-primary-600 border-primary-500 text-white'
              : 'bg-surface-900 border-surface-700 text-surface-400 hover:text-surface-200'
          }`}
        >
          {tAscents('tab')}
        </button>
        <button
          onClick={() => switchTab('messages')}
          className={`relative px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
            activeTab === 'messages'
              ? 'bg-primary-600 border-primary-500 text-white'
              : 'bg-surface-900 border-surface-700 text-surface-400 hover:text-surface-200'
          }`}
        >
          {t('messages.tab')}
          {messagesBadge && (
            <>
              {/* Dot for eyes, words for a screen reader (an aria-label on a bare span is ignored) */}
              <span className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-rose-500 rounded-full" aria-hidden="true" />
              <span className="sr-only">{t('messages.newReply')}</span>
            </>
          )}
        </button>
      </div>

      {activeTab !== 'reservations' ? (
        // The consent screen guards the CALENDAR only — the logbook holds no health data, so
        // gating it would ask for a consent its own API does not want
        activeTab === 'calendar' && needsTrainingConsent ? (
          <TrainingConsentGate onAccepted={refreshUser} />
        ) : (
          <Suspense fallback={<div className="py-16 flex justify-center"><LoadingSpinner /></div>}>
            {activeTab === 'calendar'
              ? <TrainingCalendarSection api={athleteAdapter} scopeKey="me" />
              : activeTab === 'messages'
                ? <MyConversationSection onDirtyChange={reportChatDirty} />
                : <AscentsSection api={athleteAscentAdapter} scopeKey="me" />}
          </Suspense>
        )
      ) : (
      <>
      {/* Only for somebody who has (or had) a coaching subscription; renders nothing otherwise */}
      <MySubscriptionCard />

      {/* Invitations — held seats awaiting booking */}
      {hasInvitations && (
        <InvitationsSection
          invitations={invitations!}
          onSlotClick={setSelectedSlotId}
          onEventClick={setSelectedEventId}
        />
      )}

      {/* PENDING_CONFIRMATION section — highest priority */}
      {waitlistData && waitlistData.some(w => w.status === 'PENDING_CONFIRMATION') && (
        <WaitlistPendingSection
          rows={waitlistData.filter(w => w.status === 'PENDING_CONFIRMATION').map(w => slotWaitlistRow(w, locale))}
          confirmMutation={confirmOfferMutation}
          leaveMutation={leaveWaitlistMutation}
        />
      )}

      {/* WAITING section — the waitlist */}
      {waitlistData && waitlistData.some(w => w.status === 'WAITING') && (
        <WaitlistWaitingSection
          rows={waitlistData.filter(w => w.status === 'WAITING').map(w => slotWaitlistRow(w, locale))}
          leaveMutation={leaveWaitlistMutation}
        />
      )}

      {/* Event waitlist — PENDING_CONFIRMATION */}
      {eventWaitlistData && eventWaitlistData.some(w => w.status === 'PENDING_CONFIRMATION') && (
        <WaitlistPendingSection
          rows={eventWaitlistData.filter(w => w.status === 'PENDING_CONFIRMATION').map(w => eventWaitlistRow(w, locale))}
          confirmMutation={confirmEventOfferMutation}
          leaveMutation={leaveEventWaitlistMutation}
        />
      )}

      {/* Event waitlist — WAITING */}
      {eventWaitlistData && eventWaitlistData.some(w => w.status === 'WAITING') && (
        <WaitlistWaitingSection
          rows={eventWaitlistData.filter(w => w.status === 'WAITING').map(w => eventWaitlistRow(w, locale))}
          leaveMutation={leaveEventWaitlistMutation}
        />
      )}

      {isEmpty ? (
        <div className="bg-surface-900 rounded-xl border border-surface-800 p-8 text-center">
          <Calendar className="w-12 h-12 text-surface-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-surface-300 mb-2">
            {t('empty.title')}
          </h3>
          <p className="text-surface-500 mb-4">
            {t('empty.message')}
          </p>
          <a href="/calendar">
            <Button variant="primary">{t('empty.goToCalendar')}</Button>
          </a>
        </div>
      ) : (
        <UpcomingReservations
          slots={slots}
          events={events}
          cancelMutation={cancelMutation}
          cancelEventMutation={cancelEventMutation}
          onSlotClick={setSelectedSlotId}
          onEventClick={setSelectedEventId}
        />
      )}

      {/* My training requests */}
      {trainingRequests && trainingRequests.length > 0 && (
        <TrainingRequestsSection requests={trainingRequests} />
      )}

      {cancelMutation.isError && (
        <div className="mt-4 p-4 bg-rose-500/5 border border-rose-500/15 rounded-lg text-rose-400/80">
          {getErrorMessage(cancelMutation.error)}
        </div>
      )}
      {cancelEventMutation.isError && (
        <div className="mt-4 p-4 bg-rose-500/5 border border-rose-500/15 rounded-lg text-rose-400/80">
          {getErrorMessage(cancelEventMutation.error)}
        </div>
      )}

      {/* Archive */}
      <div className="mt-8">
        <button
          onClick={() => setShowArchive(!showArchive)}
          className="flex items-center gap-2 text-sm text-surface-500 hover:text-surface-300 transition-colors mb-3"
        >
          {showArchive ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          {t('archive')}
        </button>

        {showArchive && (
          <div>
            {pastLoading && (
              <div className="flex justify-center py-6">
                <LoadingSpinner size="md" />
              </div>
            )}
            {pastError && (
              <div className="p-4 bg-rose-500/5 border border-rose-500/15 rounded-lg text-rose-400/80">
                {getErrorMessage(pastErrorObj)}
              </div>
            )}
            {pastData && !hasPastData && (
              <p className="text-surface-500 text-sm">{t('noPastReservations')}</p>
            )}
            {pastData && hasPastData && (
              <PastReservations slots={pastSlots} events={pastEvents} />
            )}
          </div>
        )}
      </div>
      </>
      )}

      {/* Keyed like in CalendarPage: one entry's half-filled form or error never meets another's. */}
      <SlotDetailModal
        key={selectedSlotId ?? 'slot-closed'}
        slot={slotDetail ?? null}
        isOpen={!!selectedSlotId}
        onClose={handleSlotModalClose}
      />

      <EventSignupModal
        key={selectedEventId ?? 'event-closed'}
        event={eventSummary ?? null}
        isOpen={!!selectedEventId}
        onClose={handleEventModalClose}
      />

      <UnsentLeaveDialog isOpen={leaveGuard.asking} onStay={leaveGuard.stay} onLeave={leaveGuard.leave} />
    </div>
  )
}
