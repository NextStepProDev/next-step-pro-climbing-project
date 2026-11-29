import { lazy, Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { Calendar, ExternalLink, MapPin, Users, Trash2, AlertTriangle, Pencil } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Modal } from '../ui/Modal'
import { ConfirmModal } from '../ui/ConfirmModal'
import { Button } from '../ui/Button'
import { SuccessCheckmark } from '../ui/SuccessCheckmark'
import { ShareButtons } from '../ui/ShareButtons'
import { renderRichText } from '../../utils/renderRichText'
import { AddToCalendarButton } from '../ui/AddToCalendarButton'
import { CompleteProfileModal } from '../ui/CompleteProfileModal'
import { useAuth } from '../../context/AuthContext'
import { saveRedirectPath } from '../../utils/redirect'
import { adminApi, calendarApi, reservationApi } from '../../api/client'
import { getErrorMessage } from '../../utils/errors'
import { parseCalendarDate, todayInWarsaw } from '../../utils/calendarDate'
import { useChildDirty } from '../../hooks/useChildDirty'
import { formatEventWhen, seatsFreeForViewer } from '../../utils/events'
import { AdminPrivateNote } from '../admin/AdminPrivateNote'
import { ParticipantsSection } from '../admin/ParticipantsSection'
import { MailedInvitesWarning } from '../ui/MailedInvitesWarning'
import { InviteNotifySection } from '../ui/InviteNotifySection'
import { SettlementSection } from '../admin/SettlementSection'
import type { EventSummary } from '../../types'

// Full event edit form from the admin panel (course, dates, invitations etc.).
// Lazy — only the admin sees it, so the public calendar chunk does not pull in panel code.
const EditEventModal = lazy(() =>
  import('../../pages/admin/AdminEventsPanel').then((m) => ({ default: m.EditEventModal }))
)

// Build a URL that re-opens this event modal when the user comes back from the
// linked course detail page. Reuses the calendar `?event=<id>` deep-link so the
// same modal pops open again (see CalendarPage deepLinkEvent effect).
function buildEventReturnTo(location: { pathname: string; search: string }, eventId: string): string {
  const params = new URLSearchParams(location.search)
  params.set('event', eventId)
  return `${location.pathname}?${params.toString()}`
}

interface EventSignupModalProps {
  event: EventSummary | null
  isOpen: boolean
  onClose: () => void
}

export function EventSignupModal({ event, isOpen, onClose }: EventSignupModalProps) {
  const { t } = useTranslation('calendar')
  const { t: tc } = useTranslation('common')
  const { t: ta } = useTranslation('admin')
  const { t: tr } = useTranslation('reservations')
  const { isAuthenticated, isAdmin, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [comment, setComment] = useState('')
  const [participants, setParticipants] = useState(1)
  const [showParticipants, setShowParticipants] = useState(false)
  // null = user hasn't touched yet → falls back to freshEvent.userParticipants
  const [userEditParticipants, setUserEditParticipants] = useState<number | null>(null)
  const [showCompleteProfile, setShowCompleteProfile] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  // Signing out of a full course hands the seat to the waitlist and cannot be taken back, so it
  // asks first — the twin of the slot modal, and what "My reservations" always did.
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [showEditEvent, setShowEditEvent] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  const pendingAction = useRef<(() => void) | null>(null)
  // Three sections below own state this modal cannot see, and each of them is somebody's half-done
  // work: a note being written, a person being added, a price being typed. They report during their
  // own render and this reads the report at click time — see useChildDirty for why a getter.
  const [noteDirty, reportNoteDirty] = useChildDirty(isOpen)
  const [participantsDirty, reportParticipantsDirty] = useChildDirty(isOpen)
  const [settlementsDirty, reportSettlementsDirty] = useChildDirty(isOpen)

  /**
   * The twin of the reset in `SlotDetailModal`, for the same reason: `MyReservationsPage` mounts
   * this modal with no remount key, so the instance outlives the event it was opened on. Keyed on
   * the PROP's id rather than `ev`, which flips to the freshly fetched copy of the same event.
   */
  const [prevEventId, setPrevEventId] = useState<string | null>(event?.id ?? null)
  if ((event?.id ?? null) !== prevEventId) {
    setPrevEventId(event?.id ?? null)
    setComment('')
    setParticipants(1)
    setShowParticipants(false)
    setUserEditParticipants(null)
    setShowDeleteConfirm(false)
    setShowEditEvent(false)
    setShowSuccess(false)
    setShowCompleteProfile(false)
  }

  const requireProfile = (action: () => void) => {
    if (user?.firstName && user?.lastName && user?.phone) {
      action()
    } else {
      pendingAction.current = action
      setShowCompleteProfile(true)
    }
  }


  // Fetch fresh event data (with waitlist status) when modal is open
  const { data: freshEvent } = useQuery({
    queryKey: ['eventSummary', event?.id],
    queryFn: () => calendarApi.getEventSummary(event!.id),
    enabled: isOpen && !!event?.id && isAuthenticated,
    staleTime: 0,
  })

  const ev = freshEvent ?? event

  // Derive current edit value: user's own change takes priority, falls back to server data
  const editParticipants = userEditParticipants ?? (freshEvent?.userParticipants ?? ev?.userParticipants ?? 1)

  const reservationMutation = useMutation({
    mutationFn: (data: { eventId: string; comment?: string; participants: number }) =>
      reservationApi.createForEvent(data.eventId, data.comment, data.participants),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      setComment('')
      setParticipants(1)
      setShowSuccess(true)
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (eventId: string) => reservationApi.cancelForEvent(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      onClose()
    },
  })

  const updateParticipantsMutation = useMutation({
    mutationFn: (participants: number) => reservationApi.updateEventParticipants(ev!.id, participants),
    onSuccess: () => {
      setUserEditParticipants(null)
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
    },
  })

  const joinWaitlistMutation = useMutation({
    mutationFn: (eventId: string) => reservationApi.joinEventWaitlist(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      // The navbar badge and "My reservations" list the queue; the slot modal refreshes its twin.
      queryClient.invalidateQueries({ queryKey: ['reservations', 'event-waitlist'] })
    },
  })

  const leaveWaitlistMutation = useMutation({
    mutationFn: (eventId: string) => reservationApi.leaveEventWaitlist(eventId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations', 'event-waitlist'] })
    },
  })

  const confirmOfferMutation = useMutation({
    mutationFn: (waitlistId: string) => reservationApi.confirmEventWaitlistOffer(waitlistId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      onClose()
    },
  })

  const { data: deleteConfirmParticipants } = useQuery({
    queryKey: ['admin', 'events', event?.id, 'participants'],
    queryFn: () => adminApi.getEventParticipants(event!.id),
    enabled: isAdmin && showDeleteConfirm && !!event,
  })

  // Who the held seats are for — same key as the edit form in the events panel, so either side's
  // save refreshes the other. Admin-only and skipped for an event holding nothing: this modal is
  // what every visitor opens. `reservedSeats` counts pending invitations only.
  const { data: invitesData } = useQuery({
    queryKey: ['admin', 'eventInvites', event?.id],
    queryFn: () => adminApi.getEventInvites(event!.id),
    enabled: isAdmin && !!event && (ev?.reservedSeats ?? 0) > 0,
  })

  const deleteEventMutation = useMutation({
    mutationFn: adminApi.deleteEvent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['reservations'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'events'] })
      // ⚠️ Deleting takes the amounts and any bulk assignment with it, by cascade — the Settlements
      // tab would otherwise keep counting money for a session that no longer exists.
      queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })
      setShowDeleteConfirm(false)
      onClose()
    },
  })

  if (!ev) return null

  /**
   * Everything on this screen that would be gone for good if the backdrop, the X or Escape closed
   * it — asked at the moment of the click rather than read from a prop captured a render earlier
   * (the reason `Modal` takes a getter at all, see useChildDirty).
   *
   * A changed seat count counts here and does not in `SlotDetailModal`, because these two steppers
   * are not the same thing: this one edits a booking that already exists and waits behind its own
   * Save button, where the other only fills in a form that has not been sent yet.
   *
   * The full event edit form is not listed: it lives in its own `Modal`, which carries its own
   * guard.
   */
  const hasUnsavedWork = () =>
    comment.trim() !== ''
    || noteDirty()
    || participantsDirty()
    || settlementsDirty()
    || (userEditParticipants !== null && userEditParticipants !== ev.userParticipants)

  const enrollmentClosed = !ev.enrollmentOpen
  // As in SlotDetailModal: editing only for future/ongoing dates (ISO dates compare as strings)
  const isPastEvent = ev.endDate < todayInWarsaw()
  // Invitation-held seats — unavailable to non-invitees; one's own invitation does not block.
  const reservedSeats = ev.reservedSeats ?? 0
  const reservedForOthers = Math.max(0, reservedSeats - (ev.isReservedForUser ? 1 : 0))
  // ...and seats on offer to the waitlist, unless the offer is this viewer's (server-side count).
  const spotsLeft = seatsFreeForViewer(ev)
  const isFull = spotsLeft <= 0
  const blockedByReserved = isFull && reservedForOthers > 0 && !ev.isReservedForUser && !ev.isUserRegistered
  // Full for this viewer (`isFull`) = can join the queue, also when only invitation-held seats
  // block. They free up when a confirmed reservation is cancelled OR the admin removes an
  // invitation (both call notifyAll), so the queue is not a dead end. The backend counts other
  // people's held seats as taken when joining the queue — frontend and API are consistent.
  const waitlistStatus = ev.userWaitlistStatus
  const waitlistEntryId = ev.waitlistEntryId
  const confirmationDeadline = ev.confirmationDeadline

  const handleLoginRedirect = () => {
    saveRedirectPath('/calendar')
    navigate('/login')
  }

  const renderWaitlistSection = () => {
    if (!isFull || ev.isUserRegistered || enrollmentClosed) return null

    if (!isAuthenticated) {
      // With blockedByReserved the purple box above already explains the situation — no duplication.
      if (blockedByReserved) return null
      return (
        <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg">
          <p className="text-sm font-semibold text-amber-400 mb-1">
            {t('event.waitlist.fullTitle')}
          </p>
          <p className="text-sm text-amber-300/80">
            {t('event.waitlist.fullLoginHint')}
          </p>
        </div>
      )
    }

    if (waitlistStatus === 'PENDING_CONFIRMATION') {
      const deadline = confirmationDeadline
        ? format(new Date(confirmationDeadline), 'dd.MM.yyyy HH:mm')
        : ''
      return (
        <div className="space-y-3">
          {confirmOfferMutation.isError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg">
              <p className="text-sm text-rose-400">{getErrorMessage(confirmOfferMutation.error)}</p>
            </div>
          )}
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg">
            <p className="text-sm font-semibold text-amber-400 mb-1">
              {t('event.waitlist.offerTitle')}
            </p>
            <p className="text-sm text-amber-300/80">
              {t('event.waitlist.offerBody')}
            </p>
            {deadline && (
              <p className="text-xs text-amber-300/60 mt-2">
                {t('event.waitlist.deadline', { deadline })}
              </p>
            )}
          </div>
        </div>
      )
    }

    if (waitlistStatus === 'WAITING') {
      return (
        <div className="p-4 bg-primary-500/10 border border-primary-500/20 rounded-lg">
          <p className="text-sm font-semibold text-primary-400 mb-1">
            {t('event.waitlist.waitingTitle')}
          </p>
          <p className="text-sm text-primary-300/80">
            {t('event.waitlist.waitingBody')}
          </p>
        </div>
      )
    }

    // Authenticated, full, not yet on waitlist — hint shown above the button.
    // With blockedByReserved the purple box above already explains the fullness — no duplicate message.
    if (blockedByReserved) return null
    return (
      <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
        <p className="text-sm text-amber-400">
          {t('event.waitlist.fullHint')}
        </p>
      </div>
    )
  }

  const renderActions = () => {
    // Enrolment is over and this person is not on the list: there is nothing to do here but
    // read. null rather than an empty fragment, so the caller drops the whole row — a bordered
    // strip with no buttons in it reads as something that failed to load.
    if (enrollmentClosed && !ev.isUserRegistered) return null

    if (!isAuthenticated) {
      return (
        <>
          <Button
            variant={isFull ? 'secondary' : 'primary'}
            className="flex-1"
            onClick={handleLoginRedirect}
          >
            {isFull ? t('event.waitlist.loginToJoin') : t('event.loginToBook')}
          </Button>
        </>
      )
    }

    if (ev.isUserRegistered) {
      const participantsChanged = userEditParticipants !== null && editParticipants !== ev.userParticipants
      if (ev.enrollmentOpen && participantsChanged) {
        if (editParticipants === 0) {
          return (
            <>
              <Button
                variant="danger"
                className="flex-1"
                loading={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate(ev.id)}
              >
                {t('event.confirmCancelParticipants')}
              </Button>
              <Button variant="ghost" onClick={() => setUserEditParticipants(null)}>
                {t('event.discardChanges')}
              </Button>
            </>
          )
        }
        return (
          <>
            <Button
              variant="primary"
              className="flex-1"
              loading={updateParticipantsMutation.isPending}
              onClick={() => updateParticipantsMutation.mutate(editParticipants)}
            >
              {t('event.saveParticipants')}
            </Button>
            <Button variant="ghost" onClick={() => setUserEditParticipants(null)}>
              {t('event.discardChanges')}
            </Button>
          </>
        )
      }
      return (
        <>
          {/* Full width now that it stands alone, matching every other single-action state */}
          <Button
            variant="danger"
            className="flex-1"
            loading={cancelMutation.isPending}
            onClick={() => setConfirmSignOut(true)}
          >
            {t('event.cancelSignup')}
          </Button>
        </>
      )
    }

    if (isFull) {
      if (waitlistStatus === 'PENDING_CONFIRMATION' && waitlistEntryId) {
        return (
          <>
            <Button
              variant="primary"
              className="flex-1"
              loading={confirmOfferMutation.isPending}
              onClick={() => requireProfile(() => confirmOfferMutation.mutate(waitlistEntryId))}
            >
              {t('event.waitlist.confirmOffer')}
            </Button>
            <Button
              variant="ghost"
              loading={leaveWaitlistMutation.isPending}
              onClick={() => leaveWaitlistMutation.mutate(ev.id)}
            >
              {t('event.waitlist.leave')}
            </Button>
          </>
        )
      }

      if (waitlistStatus === 'WAITING') {
        return (
          <>
            <Button
              variant="secondary"
              className="flex-1"
              loading={leaveWaitlistMutation.isPending}
              onClick={() => leaveWaitlistMutation.mutate(ev.id)}
            >
              {t('event.waitlist.leave')}
            </Button>
          </>
        )
      }

      // Not on waitlist yet
      return (
        <>
          <Button
            variant="secondary"
            className="flex-1"
            loading={joinWaitlistMutation.isPending}
            onClick={() => requireProfile(() => joinWaitlistMutation.mutate(ev.id))}
          >
            {t('event.waitlist.join')}
          </Button>
        </>
      )
    }

    // Spots available
    return (
      <>
        <Button
          variant="primary"
          className="flex-1"
          loading={reservationMutation.isPending}
          onClick={() => requireProfile(() => reservationMutation.mutate({
            eventId: ev.id,
            comment: comment || undefined,
            participants,
          }))}
        >
          {participants > 1 ? t('event.bookMultiple', { count: participants }) : t('event.bookSingle')}
        </Button>
      </>
    )
  }

  /**
   * The row and its contents decided together, so "are there any actions" cannot drift from
   * "which actions". Kept as a function called from JSX rather than a value computed up here:
   * hoisting the call makes everything inside it render-phase code to the linter, and these
   * handlers legitimately reach for a ref (requireProfile) on click.
   */
  const renderActionRow = () => {
    const actions = renderActions()
    if (!actions) return null
    return <div className="flex gap-3 pt-4 border-t border-surface-800">{actions}</div>
  }

  return (
    <>
    {showSuccess && <SuccessCheckmark onDone={() => { setShowSuccess(false); onClose(); }} />}
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={ev.eventType === 'UNAVAILABLE' ? tc('eventTypes.UNAVAILABLE') : t('event.title')}
      confirmClose={hasUnsavedWork}
    >
      <div className="space-y-6">
        {/* Event type badge */}
        <div>
          <span className="inline-block px-2 py-1 text-xs font-medium rounded bg-primary-500/20 text-primary-400">
            {tc(`eventTypes.${ev.eventType}`)}
          </span>
        </div>

        {/* Title + course link */}
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold text-surface-100">{ev.title}</h3>
          {ev.courseId && (
            <Link
              to={`/kursy/${ev.courseId}`}
              state={{ returnTo: buildEventReturnTo(location, ev.id) }}
              onClick={onClose}
              className="flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('event.courseDetails')}
            </Link>
          )}
        </div>

        {/* Description */}
        {ev.description && (
          <div
            className="text-sm text-surface-300 whitespace-pre-wrap"
            dangerouslySetInnerHTML={{ __html: renderRichText(ev.description) }}
          />
        )}

        {/* Date / time */}
        <div className="flex items-center gap-2 text-surface-300">
          <Calendar className="w-5 h-5" />
          <span>
            {formatEventWhen(ev, { dateFormat: 'dd.MM.yyyy', allDayLabel: tc('allDay') })}
          </span>
        </div>

        {/* Location */}
        {ev.location && (
          <div className="flex items-center gap-2 text-surface-300">
            <MapPin className="w-5 h-5" />
            <span>{ev.location}</span>
          </div>
        )}

        {/* Capacity — hidden for unavailable (absence) events */}
        {ev.eventType !== 'UNAVAILABLE' && (
          <div className="flex items-center gap-2 text-surface-300">
            <Users className="w-5 h-5" />
            <span>
              {t('event.participants', { current: ev.currentParticipants, max: ev.maxParticipants })}
              {spotsLeft > 0 && (
                <span className="text-green-300 ml-2">{t('event.spotsFree', { count: spotsLeft })}</span>
              )}
              {isFull && (
                <span className="text-amber-400 ml-2">{t('event.full')}</span>
              )}
              {reservedForOthers > 0 && (!isAuthenticated || ev.isReservedForUser) && (
                <span className="text-violet-300/90 ml-2">{t('event.reservedForInvited', { count: reservedForOthers })}</span>
              )}
            </span>
          </div>
        )}

        {/* Invitee: seat held for you */}
        {ev.eventType !== 'UNAVAILABLE' && ev.isReservedForUser && !ev.isUserRegistered && !enrollmentClosed && (
          <div className="p-3 bg-violet-500/10 border border-violet-500/30 rounded-lg">
            <span className="text-violet-200 font-medium">🎟 {t('event.reservedForYou')}</span>
          </div>
        )}

        {/* Anonymous users get a login hint; a logged-in non-invitee gets the brief fact + the waitlist. */}
        {ev.eventType !== 'UNAVAILABLE' && blockedByReserved && !enrollmentClosed && (
          <div className="p-3 bg-violet-500/10 border border-violet-500/20 rounded-lg">
            <span className="text-violet-200/90 text-sm">
              {isAuthenticated ? t('event.reservedOnlyLeft') : t('event.reservedOnlyLeftGuest')}
            </span>
          </div>
        )}

        {/* User registered info */}
        {ev.isUserRegistered && (
          <div className="space-y-4">
            <div className="p-3 bg-primary-500/10 border border-primary-500/20 rounded-lg">
              <span className="text-primary-400 font-medium">
                {t('event.hasReservation')}
              </span>
            </div>
            <AddToCalendarButton
              title={ev.title}
              date={ev.startDate}
              endDate={ev.endDate}
              startTime={ev.startTime}
              endTime={ev.endTime}
              location={ev.location}
              description={ev.description}
            />

            {ev.enrollmentOpen && ev.userParticipants > 0 && (
              <div>
                <label className="block text-sm text-surface-400 mb-2">{t('event.editParticipantsLabel')}</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setUserEditParticipants(Math.max(0, editParticipants - 1))}
                    className="w-9 h-9 rounded-lg bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition-colors text-lg font-bold"
                  >
                    -
                  </button>
                  <span className={`text-lg font-semibold w-8 text-center ${editParticipants === 0 ? 'text-rose-400' : 'text-surface-100'}`}>
                    {editParticipants}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUserEditParticipants(editParticipants + 1)}
                    disabled={editParticipants >= spotsLeft + ev.userParticipants}
                    className="w-9 h-9 rounded-lg bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition-colors text-lg font-bold disabled:opacity-40"
                  >
                    +
                  </button>
                  <span className="text-sm text-surface-500">{t('event.spotsOf', { count: spotsLeft + ev.userParticipants })}</span>
                </div>
                {editParticipants === 0 && (
                  <p className="text-sm text-rose-400/80 mt-2">{t('event.zeroParticipantsHint')}</p>
                )}
                {updateParticipantsMutation.isError && (
                  <p className="text-sm text-rose-400/80 mt-2">{getErrorMessage(updateParticipantsMutation.error)}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Unavailable (absence) info */}
        {ev.eventType === 'UNAVAILABLE' && (
          <div className="p-3 bg-slate-500/10 border border-slate-500/20 rounded-lg">
            <span className="text-slate-300 text-sm">
              {t('event.unavailableInfo')}
            </span>
          </div>
        )}

        {/* Enrollment closed info */}
        {ev.eventType !== 'UNAVAILABLE' && enrollmentClosed && !ev.isUserRegistered && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
            <span className="text-amber-400 text-sm">
              {t('event.bookingClosed')}
            </span>
          </div>
        )}

        {/* Waitlist section */}
        {renderWaitlistSection()}

        {/* Participants & Comment for reservation */}
        {isAuthenticated && !ev.isUserRegistered && !isFull && !enrollmentClosed && (
          <>
            {spotsLeft > 1 && !showParticipants && (
              <button
                type="button"
                onClick={() => setShowParticipants(true)}
                className="text-sm text-primary-400 hover:text-primary-300 transition-colors text-left"
              >
                {t('event.addMoreParticipants')} →
              </button>
            )}
            {spotsLeft > 1 && showParticipants && (
              <div>
                <label className="block text-sm text-surface-400 mb-1">{t('event.spotsLabel')}</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setParticipants(Math.max(1, participants - 1))}
                    className="w-9 h-9 rounded-lg bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition-colors text-lg font-bold"
                  >
                    -
                  </button>
                  <span className="text-lg font-semibold text-surface-100 w-8 text-center">{participants}</span>
                  <button
                    type="button"
                    onClick={() => setParticipants(Math.min(spotsLeft, participants + 1))}
                    className="w-9 h-9 rounded-lg bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition-colors text-lg font-bold"
                  >
                    +
                  </button>
                  <span className="text-sm text-surface-500">{t('event.spotsOf', { count: spotsLeft })}</span>
                </div>
              </div>
            )}
            <div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, 500))}
                placeholder={t('event.commentPlaceholder')}
                maxLength={500}
                rows={2}
                className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-surface-500"
              />
              <div className="text-xs text-surface-500 text-right mt-1">{comment.length}/500</div>
            </div>
          </>
        )}

        {/* Admin edit & delete */}
        {isAdmin && !isPastEvent && (
          <button
            type="button"
            onClick={() => setShowEditEvent(true)}
            className="flex items-center gap-2 text-sm text-primary-400 hover:text-primary-300 transition-colors"
          >
            <Pencil className="w-4 h-4" />
            {ta('events.editTitle')}
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="flex items-center gap-2 text-sm text-rose-400/70 hover:text-rose-400 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            {ta('events.deleteTitle')}
          </button>
        )}

        {/* Who is booked — one row per PERSON, however many days the event spans, for the same
            reason the settlement below hangs on the event rather than on a reservation. An absence
            is skipped: nobody was ever going to be written down on it. */}
        {isAdmin && ev.eventType !== 'UNAVAILABLE' && (
          <ParticipantsSection target="event" targetId={ev.id} onDirtyChange={reportParticipantsDirty} />
        )}

        {/* Who the held seats are for, readable without opening the edit form. Not once the event
            is over — the send button would only mail about the past. */}
        {isAdmin && !isPastEvent && reservedSeats > 0 && (
          <InviteNotifySection target={{ type: 'event', eventId: ev.id }} invites={invitesData ?? []} />
        )}

        {/* The owner's private note — one per event, however many days it spans. Not gated on
            the event being over: writing before is as legitimate as writing after. */}
        {isAdmin && <AdminPrivateNote target="event" targetId={ev.id} onDirtyChange={reportNoteDirty} />}

        {/* Per-participant price and payment status — one line per PERSON, however many days the
            event spans. That is the whole reason the settlement hangs on the event rather than on
            a reservation: booking a three-day course writes three reservation rows, and pricing
            those would charge it three times. */}
        {isAdmin && <SettlementSection target="event" targetId={ev.id} onDirtyChange={reportSettlementsDirty} />}

        {/* Share */}
        <ShareButtons
          title={ev.title}
          url={`${window.location.origin}/events/${ev.id}`}
          description={`${format(parseCalendarDate(ev.startDate), 'dd.MM.yyyy')}${ev.isMultiDay ? ' - ' + format(parseCalendarDate(ev.endDate), 'dd.MM.yyyy') : ''}${ev.location ? ' | ' + ev.location : ''}`}
        />

        {/* Actions — absent entirely in states that have none (see renderActions) */}
        {renderActionRow()}

        {/* Error messages */}
        {reservationMutation.isError && (
          <p className="text-sm text-rose-400/80">
            {getErrorMessage(reservationMutation.error)}
          </p>
        )}
        {cancelMutation.isError && (
          <p className="text-sm text-rose-400/80">
            {getErrorMessage(cancelMutation.error)}
          </p>
        )}
        {joinWaitlistMutation.isError && (
          <p className="text-sm text-rose-400/80">
            {getErrorMessage(joinWaitlistMutation.error)}
          </p>
        )}
      </div>
    </Modal>

    {showCompleteProfile && (
      <CompleteProfileModal
        onCompleted={() => {
          setShowCompleteProfile(false)
          pendingAction.current?.()
          pendingAction.current = null
        }}
        onClose={() => {
          setShowCompleteProfile(false)
          pendingAction.current = null
        }}
      />
    )}

    {showEditEvent && (
      <Suspense fallback={null}>
        <EditEventModal event={ev} isOpen={showEditEvent} onClose={() => setShowEditEvent(false)} />
      </Suspense>
    )}

    {showDeleteConfirm && deleteConfirmParticipants && (
      <Modal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title={deleteConfirmParticipants.participants.length > 0
          ? ta('events.warningActiveReservations')
          : ta('events.deleteTitle')}
      >
        <div className="space-y-4">
          <div className="text-sm text-surface-400">
            {ta('events.eventLabel')}<span className="text-surface-200">{ev.title}</span>
          </div>

          {/* Cancellation mails reach confirmed reservations only, so an invitee holding a mailed
              invitation (and the calendar entry its ICS created) would hear nothing. */}
          <MailedInvitesWarning target={{ type: 'event', eventId: ev.id }} archived={isPastEvent} />

          {deleteConfirmParticipants.participants.length > 0 ? (
            <>
              <div className="flex items-start gap-3 p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="text-sm text-rose-300">
                  <p className="font-medium mb-1">{ta('events.hasParticipants')}</p>
                  <p className="text-rose-400/80">{ta('events.deleteWarning')}</p>
                </div>
              </div>
              <div>
                <h3 className="text-sm font-medium text-surface-300 mb-2">
                  {ta('events.registered', { count: deleteConfirmParticipants.participants.length })}
                </h3>
                <ul className="space-y-2 max-h-48 overflow-y-auto">
                  {deleteConfirmParticipants.participants.map((p) => (
                    <li key={p.userId} className="bg-surface-800 rounded-lg p-3">
                      <div className="font-medium text-surface-100">{p.fullName}</div>
                      <div className="text-sm text-surface-400">{p.email}</div>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-surface-400 text-sm">{ta('events.noRegistered')}</p>
          )}

          <div className="flex gap-3 pt-2">
            <Button
              variant="danger"
              className="flex-1"
              loading={deleteEventMutation.isPending}
              onClick={() => deleteEventMutation.mutate(ev.id)}
            >
              {deleteConfirmParticipants.participants.length > 0
                ? ta('events.deleteAndCancel')
                : ta('events.deleteSimple')}
            </Button>
            <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
              {ta('events.cancel')}
            </Button>
          </div>

          {deleteEventMutation.isError && (
            <p className="text-sm text-rose-400/80">
              {getErrorMessage(deleteEventMutation.error)}
            </p>
          )}
        </div>
      </Modal>
    )}
      <ConfirmModal
        isOpen={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        onConfirm={() => {
          if (ev) cancelMutation.mutate(ev.id)
        }}
        title={tr('confirmCancel.title')}
        message={tr('confirmCancel.eventMessage')}
        confirmText={tr('confirmCancel.confirm')}
      />
    </>
  )
}
