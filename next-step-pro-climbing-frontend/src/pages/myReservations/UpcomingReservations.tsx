import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { Calendar, CalendarClock, Clock, MessageSquare, Users, X, Ban, ExternalLink, Pencil, Check } from 'lucide-react'
import { reservationApi } from '../../api/client'
import { getErrorMessage } from '../../utils/errors'
import { invalidateEventBooking, invalidateSlotBooking } from '../../utils/bookingInvalidation'
import { Button } from '../../components/ui/Button'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { AddToCalendarButton } from '../../components/ui/AddToCalendarButton'
import { icsUid } from '../../utils/calendarLinks'
import { parseCalendarDate } from '../../utils/calendarDate'
import { RescheduleRequestModal, type RescheduleTarget } from '../../components/calendar/RescheduleRequestModal'
import { PendingRescheduleNotice } from '../../components/calendar/PendingRescheduleNotice'
import { useMyPendingReschedules } from '../../hooks/useMyPendingReschedules'
import type { MyReservations } from '../../types'
import { decodeHtmlEntities } from '../../utils/htmlEntities'

export function UpcomingReservations({
  slots,
  events,
  cancelMutation,
  cancelEventMutation,
  onSlotClick,
  onEventClick,
}: {
  slots: MyReservations['slots']
  events: MyReservations['events']
  cancelMutation: ReturnType<typeof useMutation<void, Error, string>>
  cancelEventMutation: ReturnType<typeof useMutation<void, Error, string>>
  onSlotClick: (slotId: string) => void
  onEventClick: (eventId: string) => void
}) {
  const { t } = useTranslation('reservations')
  const { t: tc } = useTranslation('common')
  const { t: tcal } = useTranslation('calendar')
  const locale = useDateLocale()
  const location = useLocation()
  // Back-link target so CourseDetailPage returns here instead of the course list.
  const courseReturnTo = location.pathname + location.search
  const queryClient = useQueryClient()
  const [confirmCancel, setConfirmCancel] = useState<{ type: 'slot' | 'event'; id: string } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editCount, setEditCount] = useState(1)
  const [rescheduleTarget, setRescheduleTarget] = useState<RescheduleTarget | null>(null)
  const { data: pendingReschedules = [] } = useMyPendingReschedules()
  const pendingForSlot = (slotId: string) => pendingReschedules.find((r) => r.timeSlotId === slotId)
  const pendingForEvent = (eventId: string) => pendingReschedules.find((r) => r.eventId === eventId)

  const updateParticipantsMutation = useMutation({
    mutationFn: ({ id, participants }: { id: string; participants: number }) =>
      reservationApi.updateParticipants(id, participants),
    onSuccess: () => {
      invalidateSlotBooking(queryClient)
      setEditingId(null)
    },
  })

  const updateEventParticipantsMutation = useMutation({
    mutationFn: ({ id, participants }: { id: string; participants: number }) =>
      reservationApi.updateEventParticipants(id, participants),
    onSuccess: () => {
      invalidateEventBooking(queryClient)
      setEditingId(null)
    },
  })

  return (
    <div className="space-y-6">
      {events.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-medium text-surface-400 uppercase tracking-wider">
            {t('events')}
          </h2>
          {events.map((event) => {
            const isCancelledByAdmin = event.cancelledByAdmin
            return (
            <div
              key={event.eventId}
              className={
                isCancelledByAdmin
                  ? 'bg-rose-500/5 rounded-xl border border-rose-500/30 p-4 sm:p-6 cursor-pointer hover:border-rose-500/50 transition-colors'
                  : 'bg-surface-900 rounded-xl border border-surface-800 p-4 sm:p-6 cursor-pointer hover:border-surface-700 transition-colors'
              }
              onClick={() => onEventClick(event.eventId)}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    {isCancelledByAdmin ? (
                      <Ban className="w-5 h-5 text-rose-400" />
                    ) : null}
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded ${isCancelledByAdmin ? 'bg-rose-500/20 text-rose-400' : 'bg-primary-500/20 text-primary-400'}`}>
                      {tc(`eventTypes.${event.eventType}`)}
                    </span>
                    <span className="font-medium text-surface-100">
                      {event.eventTitle}
                    </span>
                    {isCancelledByAdmin && (
                      <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-rose-500/20 text-rose-400">
                        {t('cancelledByAdmin')}
                      </span>
                    )}
                    {event.courseId && (
                      <Link
                        to={`/kursy/${event.courseId}`}
                        state={{ returnTo: courseReturnTo }}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {tcal('event.courseDetails')}
                      </Link>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-surface-400">
                    <Calendar className="w-5 h-5" />
                    <span>
                      {format(parseCalendarDate(event.startDate), 'd MMMM', { locale })}
                      {' - '}
                      {format(parseCalendarDate(event.endDate), 'd MMMM yyyy', { locale })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                    <Users className="w-4 h-4 text-surface-400 shrink-0" />
                    {!isCancelledByAdmin && editingId === event.eventId ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setEditCount(Math.max(1, editCount - 1))}
                          className="w-6 h-6 rounded bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition active:scale-90 text-sm font-bold flex items-center justify-center"
                        >-</button>
                        <span className="text-surface-100 font-medium w-4 text-center text-sm">{editCount}</span>
                        <button
                          type="button"
                          onClick={() => setEditCount(Math.min(event.spotsAvailable, editCount + 1))}
                          disabled={editCount >= event.spotsAvailable}
                          className="w-6 h-6 rounded bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition enabled:active:scale-90 text-sm font-bold flex items-center justify-center disabled:opacity-40"
                        >+</button>
                        <button
                          type="button"
                          onClick={() => updateEventParticipantsMutation.mutate({ id: event.eventId, participants: editCount })}
                          disabled={updateEventParticipantsMutation.isPending || editCount === event.participants}
                          className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-primary-500/20 text-primary-400 hover:bg-primary-500/30 transition-colors disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          {t('updateParticipants.save')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-xs px-2 py-1 rounded bg-surface-800 text-surface-400 hover:text-surface-300 transition-colors"
                        >
                          {t('updateParticipants.cancel')}
                        </button>
                        {updateEventParticipantsMutation.isError && (
                          <span className="text-xs text-rose-400">{getErrorMessage(updateEventParticipantsMutation.error)}</span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-surface-400">{t('spotsReserved', { count: event.participants })}</span>
                        {!isCancelledByAdmin && (
                          <button
                            type="button"
                            onClick={() => { setEditingId(event.eventId); setEditCount(event.participants) }}
                            className="flex items-center gap-1 text-xs text-surface-500 hover:text-surface-300 transition-colors"
                          >
                            <Pencil className="w-3 h-3" />
                            {t('updateParticipants.edit')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {event.comment && (
                    <div className="flex items-start gap-2 mt-2 text-sm text-surface-400">
                      <MessageSquare className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>"{decodeHtmlEntities(event.comment)}"</span>
                    </div>
                  )}
                  {!isCancelledByAdmin && (
                    <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                      <AddToCalendarButton
                        uid={icsUid('event', event.eventId)}
                        title={event.eventTitle}
                        date={event.startDate}
                        endDate={event.endDate}
                        startTime={event.startTime}
                        endTime={event.endTime}
                      />
                    </div>
                  )}
                  {!isCancelledByAdmin && pendingForEvent(event.eventId) && (
                    <PendingRescheduleNotice request={pendingForEvent(event.eventId)!} />
                  )}
                </div>

                {!isCancelledByAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!pendingForEvent(event.eventId) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          setRescheduleTarget({
                            kind: 'event',
                            eventId: event.eventId,
                            title: event.eventTitle,
                            startDate: event.startDate,
                            endDate: event.endDate,
                            startTime: event.startTime,
                            endTime: event.endTime,
                          })
                        }}
                      >
                        <CalendarClock className="w-4 h-4 mr-1" aria-hidden="true" />
                        {t('reschedule.button')}
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      loading={cancelEventMutation.isPending}
                      onClick={(e) => {
                        e.stopPropagation()
                        setConfirmCancel({ type: 'event', id: event.eventId })
                      }}
                    >
                      <X className="w-4 h-4 mr-1" />
                      {t('cancelEvent')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
            )
          })}
        </div>
      )}

      {slots.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-medium text-surface-400 uppercase tracking-wider">
            {t('trainings')}
          </h2>
          {slots.map((reservation) => {
            const dateObj = parseCalendarDate(reservation.date)
            const isCancelledByAdmin = reservation.status === 'CANCELLED_BY_ADMIN'
            return (
              <div
                key={reservation.id}
                className={
                  isCancelledByAdmin
                    ? 'bg-rose-500/5 rounded-xl border border-rose-500/30 p-4 sm:p-6 cursor-pointer hover:border-rose-500/50 transition-colors'
                    : 'bg-surface-900 rounded-xl border border-surface-800 p-4 sm:p-6 cursor-pointer hover:border-surface-700 transition-colors'
                }
                onClick={() => onSlotClick(reservation.timeSlotId)}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      {isCancelledByAdmin ? (
                        <Ban className="w-5 h-5 text-rose-400" />
                      ) : (
                        <Calendar className="w-5 h-5 text-primary-400" />
                      )}
                      <span className="font-medium text-surface-100 capitalize">
                        {format(dateObj, 'EEEE, d MMMM yyyy', { locale })}
                      </span>
                      {isCancelledByAdmin && (
                        <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-rose-500/20 text-rose-400">
                          {t('cancelledByAdmin')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-surface-400">
                      <Clock className="w-5 h-5" />
                      <span>
                        {reservation.startTime.slice(0, 5)} -{' '}
                        {reservation.endTime.slice(0, 5)}
                      </span>
                    </div>
                    {!isCancelledByAdmin && (
                      <div className="flex items-center gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                        <Users className="w-4 h-4 text-surface-400 shrink-0" />
                        {editingId === reservation.id ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setEditCount(Math.max(1, editCount - 1))}
                              className="w-6 h-6 rounded bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition active:scale-90 text-sm font-bold flex items-center justify-center"
                            >-</button>
                            <span className="text-surface-100 font-medium w-4 text-center text-sm">{editCount}</span>
                            <button
                              type="button"
                              onClick={() => setEditCount(Math.min(reservation.spotsAvailable, editCount + 1))}
                              disabled={editCount >= reservation.spotsAvailable}
                              className="w-6 h-6 rounded bg-surface-800 border border-surface-700 text-surface-200 hover:bg-surface-700 transition enabled:active:scale-90 text-sm font-bold flex items-center justify-center disabled:opacity-40"
                            >+</button>
                            <button
                              type="button"
                              onClick={() => updateParticipantsMutation.mutate({ id: reservation.id, participants: editCount })}
                              disabled={updateParticipantsMutation.isPending || editCount === reservation.participants}
                              className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-primary-500/20 text-primary-400 hover:bg-primary-500/30 transition-colors disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              {t('updateParticipants.save')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-xs px-2 py-1 rounded bg-surface-800 text-surface-400 hover:text-surface-300 transition-colors"
                            >
                              {t('updateParticipants.cancel')}
                            </button>
                            {updateParticipantsMutation.isError && (
                              <span className="text-xs text-rose-400">{getErrorMessage(updateParticipantsMutation.error)}</span>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-surface-400">{t('spotsReserved', { count: reservation.participants })}</span>
                            <button
                              type="button"
                              onClick={() => { setEditingId(reservation.id); setEditCount(reservation.participants) }}
                              className="flex items-center gap-1 text-xs text-surface-500 hover:text-surface-300 transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              {t('updateParticipants.edit')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {reservation.eventTitle && (
                      <div className="mt-2 inline-block px-2 py-1 bg-primary-500/10 text-primary-400 text-sm rounded">
                        {reservation.eventTitle}
                      </div>
                    )}
                    {reservation.comment && (
                      <div className="flex items-start gap-2 mt-2 text-sm text-surface-400">
                        <MessageSquare className="w-4 h-4 mt-0.5 shrink-0" />
                        <span>"{decodeHtmlEntities(reservation.comment)}"</span>
                      </div>
                    )}
                    {!isCancelledByAdmin && (
                      <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                        <AddToCalendarButton
                          uid={icsUid('slot', reservation.timeSlotId)}
                          title={reservation.eventTitle || t('trainings')}
                          date={reservation.date}
                          startTime={reservation.startTime}
                          endTime={reservation.endTime}
                        />
                      </div>
                    )}
                    {!isCancelledByAdmin && pendingForSlot(reservation.timeSlotId) && (
                      <PendingRescheduleNotice request={pendingForSlot(reservation.timeSlotId)!} />
                    )}
                  </div>

                  {!isCancelledByAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!pendingForSlot(reservation.timeSlotId) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            setRescheduleTarget({
                              kind: 'slot',
                              reservationId: reservation.id,
                              title: reservation.eventTitle,
                              date: reservation.date,
                              startTime: reservation.startTime,
                              endTime: reservation.endTime,
                            })
                          }}
                        >
                          <CalendarClock className="w-4 h-4 mr-1" aria-hidden="true" />
                          {t('reschedule.button')}
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        size="sm"
                        loading={cancelMutation.isPending}
                        onClick={(e) => {
                          e.stopPropagation()
                          setConfirmCancel({ type: 'slot', id: reservation.id })
                        }}
                      >
                        <X className="w-4 h-4 mr-1" />
                        {t('cancelSlot')}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmModal
        isOpen={!!confirmCancel}
        onClose={() => setConfirmCancel(null)}
        onConfirm={() => {
          if (confirmCancel?.type === 'event') {
            cancelEventMutation.mutate(confirmCancel.id)
          } else if (confirmCancel) {
            cancelMutation.mutate(confirmCancel.id)
          }
        }}
        title={t('confirmCancel.title')}
        message={
          confirmCancel?.type === 'event'
            ? t('confirmCancel.eventMessage')
            : t('confirmCancel.slotMessage')
        }
        confirmText={t('confirmCancel.confirm')}
      />

      <RescheduleRequestModal target={rescheduleTarget} onClose={() => setRescheduleTarget(null)} />
    </div>
  )
}
