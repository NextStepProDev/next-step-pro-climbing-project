import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { Calendar, Clock, Users, ChevronRight, ChevronLeft } from 'lucide-react'
import { parseCalendarDate } from '../../utils/calendarDate'
import type { MyReservations } from '../../types'

const ARCHIVE_PAGE_SIZE = 15

export function PastReservations({
  slots,
  events,
}: {
  slots: MyReservations['slots']
  events: MyReservations['events']
}) {
  const { t } = useTranslation('reservations')
  const { t: tc } = useTranslation('common')
  const locale = useDateLocale()
  const [page, setPage] = useState(1)

  const totalItems = events.length + slots.length
  const totalPages = Math.max(1, Math.ceil(totalItems / ARCHIVE_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  const start = (safePage - 1) * ARCHIVE_PAGE_SIZE
  const end = safePage * ARCHIVE_PAGE_SIZE

  // Events come first, then slots
  const visibleEvents = events.slice(
    Math.max(0, start),
    Math.min(events.length, end),
  )
  const slotsStart = Math.max(0, start - events.length)
  const slotsEnd = Math.max(0, end - events.length)
  const visibleSlots = slots.slice(slotsStart, slotsEnd)

  return (
    <div className="space-y-6 opacity-60">
      {visibleEvents.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-medium text-surface-400 uppercase tracking-wider">
            {t('events')}
          </h2>
          {visibleEvents.map((event) => (
            <div
              key={event.eventId}
              className="bg-surface-900 rounded-xl border border-surface-800/50 p-4 sm:p-6"
            >
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-primary-500/20 text-primary-400">
                    {tc(`eventTypes.${event.eventType}`)}
                  </span>
                  <span className="font-medium text-surface-100">
                    {event.eventTitle}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-surface-400">
                  <Calendar className="w-5 h-5" />
                  <span>
                    {format(parseCalendarDate(event.startDate), 'd MMMM', { locale })}
                    {' - '}
                    {format(parseCalendarDate(event.endDate), 'd MMMM yyyy', { locale })}
                  </span>
                </div>
                {event.participants > 1 && (
                  <div className="flex items-center gap-2 mt-2 text-sm text-surface-400">
                    <Users className="w-4 h-4" />
                    <span>{t('spotsReserved', { count: event.participants })}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {visibleSlots.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-medium text-surface-400 uppercase tracking-wider">
            {t('trainings')}
          </h2>
          {visibleSlots.map((reservation) => {
            const dateObj = parseCalendarDate(reservation.date)
            const isCancelledByAdmin = reservation.status === 'CANCELLED_BY_ADMIN'
            const isCancelled = reservation.status === 'CANCELLED' || isCancelledByAdmin
            return (
              <div
                key={reservation.id}
                className="bg-surface-900 rounded-xl border border-surface-800/50 p-4 sm:p-6"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <Calendar className="w-5 h-5 text-surface-500" />
                    <span className="font-medium text-surface-100 capitalize">
                      {format(dateObj, 'EEEE, d MMMM yyyy', { locale })}
                    </span>
                    {isCancelled && (
                      <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-surface-700 text-surface-400">
                        {t('cancelled')}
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
                  {reservation.participants > 1 && (
                    <div className="flex items-center gap-2 mt-2 text-sm text-surface-400">
                      <Users className="w-4 h-4" />
                      <span>{t('spotsReserved', { count: reservation.participants })}</span>
                    </div>
                  )}
                  {reservation.eventTitle && (
                    <div className="mt-2 inline-block px-2 py-1 bg-primary-500/10 text-primary-400 text-sm rounded">
                      {reservation.eventTitle}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-sm text-surface-500">
            {t('totalItems', { count: totalItems })}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-surface-300 min-w-[80px] text-center">
              {safePage} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
