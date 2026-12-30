import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { ChevronDown, ChevronRight, ChevronLeft, Users, Mail, Phone, Trash2, Hourglass } from 'lucide-react'
import { adminApi } from '../../api/client'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { getErrorMessage } from '../../utils/errors'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { parseCalendarDate } from '../../utils/calendarDate'
import type { AdminWaitlists, ReservationAdmin, WaitlistAdminEntry } from '../../types'
import { decodeHtmlEntities } from '../../utils/htmlEntities'

function isMultiDayEvent(r: ReservationAdmin) {
  return r.eventStartDate && r.eventEndDate && r.eventStartDate !== r.eventEndDate
}

interface EventGroup {
  type: 'event'
  key: string
  title: string
  eventStartDate: string
  eventEndDate: string
  eventId: string | null
  reservations: ReservationAdmin[]
}

interface SlotEntry {
  type: 'slot'
  reservation: ReservationAdmin
}

type GroupItem = EventGroup | SlotEntry

function groupReservations(reservations: ReservationAdmin[]) {
  const eventMap = new Map<string, EventGroup>()
  const slotItems: SlotEntry[] = []

  for (const r of reservations) {
    if (isMultiDayEvent(r)) {
      // By id: two courses with the same name on the same dates (two groups of one course) are two
      // events, and keyed by title they merged into one card whose delete button reached only one.
      const eventKey = r.eventId ?? `${r.title}-${r.eventStartDate}-${r.eventEndDate}`
      const existing = eventMap.get(eventKey)
      if (existing) {
        if (!existing.reservations.some(er => er.userEmail === r.userEmail)) {
          existing.reservations.push(r)
        }
      } else {
        eventMap.set(eventKey, {
          type: 'event',
          key: eventKey,
          title: r.title!,
          eventStartDate: r.eventStartDate!,
          eventEndDate: r.eventEndDate!,
          eventId: r.eventId,
          reservations: [r],
        })
      }
    } else {
      slotItems.push({ type: 'slot', reservation: r })
    }
  }

  const grouped = new Map<string, GroupItem[]>()

  for (const eg of eventMap.values()) {
    const groupKey = `${eg.eventStartDate}:${eg.eventEndDate}`
    if (!grouped.has(groupKey)) grouped.set(groupKey, [])
    grouped.get(groupKey)!.push(eg)
  }

  for (const si of slotItems) {
    const groupDate = si.reservation.date
    if (!grouped.has(groupDate)) grouped.set(groupDate, [])
    grouped.get(groupDate)!.push(si)
  }

  return { grouped, eventMap, slotItems }
}

export function AdminReservationsPanel() {
  const { t } = useTranslation('admin')
  const [showArchive, setShowArchive] = useState(false)
  const queryClient = useQueryClient()

  // Both the reservation list and the waitlists view flag their "new since last read" rows
  // against the same marker, shared by all admins. Refetch once per visit and never on window
  // focus, so the highlights stay put while the admin is looking.
  const upcoming = useQuery({
    queryKey: ['admin', 'reservations', 'upcoming'],
    queryFn: () => adminApi.getUpcomingReservations(),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })
  const waitlists = useQuery({
    queryKey: ['admin', 'waitlists'],
    queryFn: adminApi.getAdminWaitlists,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })

  // Advance the read marker only after BOTH views have loaded (post-mount) against the old
  // marker — otherwise resetting it would blank out the other view's "new" flags mid-fetch.
  // Then refresh the badges (tab + navbar).
  const bothLoaded = upcoming.isFetchedAfterMount && waitlists.isFetchedAfterMount
  useEffect(() => {
    if (!bothLoaded) return
    adminApi.markReservationsSeen()
      .then(() => queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] }))
      .catch(() => { /* the badge clears on the next successful visit */ })
  }, [bothLoaded, queryClient])

  const { data: reservations, isLoading, isError, error, refetch } = upcoming

  const { data: pastReservations, isLoading: pastLoading, isError: pastError, error: pastErrorObj } = useQuery({
    queryKey: ['admin', 'reservations', 'past'],
    queryFn: () => adminApi.getPastReservations(),
    enabled: showArchive,
  })

  if (isLoading) return <LoadingSpinner />

  if (isError) return <QueryError error={error} onRetry={() => refetch()} />

  const hasUpcoming = reservations && reservations.length > 0
  const { grouped, eventMap, slotItems } = groupReservations(reservations ?? [])
  const sortedDates = [...grouped.keys()].sort()
  const totalCount = slotItems.length + eventMap.size

  return (
    <div className="space-y-6">
      {/* Waitlists — visible only when someone is actually waiting */}
      <WaitlistsSection data={waitlists.data} />

      {/* Upcoming */}
      {!hasUpcoming ? (
        <div className="bg-surface-900 rounded-lg border border-surface-800 p-8 text-center text-surface-400">
          {t('reservations.noUpcoming')}
        </div>
      ) : (
        <>
          <p className="text-sm text-surface-400">
            {t('reservations.allUpcoming', { count: totalCount })}
          </p>
          <ReservationList sortedDates={sortedDates} grouped={grouped} />
        </>
      )}

      {/* Archive */}
      <div>
        <button
          onClick={() => setShowArchive(!showArchive)}
          className="flex items-center gap-2 text-sm text-surface-500 hover:text-surface-300 transition-colors mb-3"
        >
          {showArchive ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          {t('reservations.archive')}
        </button>

        {showArchive && (
          <div>
            {pastLoading && (
              <div className="flex justify-center py-6">
                <LoadingSpinner />
              </div>
            )}
            {pastError && (
              <div className="p-4 bg-rose-500/5 border border-rose-500/15 rounded-lg text-rose-400/80">
                {getErrorMessage(pastErrorObj)}
              </div>
            )}
            {pastReservations && pastReservations.length === 0 && (
              <p className="text-surface-500 text-sm">{t('reservations.noPast')}</p>
            )}
            {pastReservations && pastReservations.length > 0 && (
              <PastReservationList reservations={pastReservations} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// All active waitlists (slots + events) — who is waiting and since when.
// Renders only when someone is actually waiting; usually the section is not visible at all.
// The query lives in the parent so the "mark seen" reset can wait for it too.
function WaitlistsSection({ data }: { data?: AdminWaitlists }) {
  const { t } = useTranslation('admin')
  const locale = useDateLocale()

  if (!data || (data.slotWaitlists.length === 0 && data.eventWaitlists.length === 0)) {
    return null
  }

  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-400 mb-1">
        <Hourglass className="w-4 h-4" />
        {t('waitlists.title')}
      </h3>
      <p className="text-xs text-surface-500 mb-3">{t('waitlists.subtitle')}</p>
      <div className="space-y-2">
        {data.eventWaitlists.map((ew) => {
          const newCount = ew.entries.filter((e) => e.isNew).length
          return (
            <div key={ew.eventId} className={`bg-surface-900 rounded-lg border p-4 ${newCount > 0 ? 'border-rose-500/40' : 'border-amber-500/20'}`}>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="font-medium text-surface-100">{ew.title}</span>
                <span className="text-xs bg-primary-500/10 text-primary-400 px-2 py-0.5 rounded">
                  {format(parseCalendarDate(ew.startDate), 'dd.MM')} - {format(parseCalendarDate(ew.endDate), 'dd.MM.yyyy')}
                </span>
                <span className="text-xs text-amber-400">{t('waitlists.people', { count: ew.entries.length })}</span>
                {newCount > 0 && <NewBadge label={t('reservations.newCount', { count: newCount })} />}
              </div>
              <WaitlistEntryList entries={ew.entries} />
            </div>
          )
        })}
        {data.slotWaitlists.map((sw) => {
          const newCount = sw.entries.filter((e) => e.isNew).length
          return (
            <div key={sw.slotId} className={`bg-surface-900 rounded-lg border p-4 ${newCount > 0 ? 'border-rose-500/40' : 'border-amber-500/20'}`}>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="font-medium text-surface-100 capitalize">
                  {format(parseCalendarDate(sw.date), 'EEEE, d MMMM', { locale })}
                </span>
                <span className="text-surface-300 text-sm">
                  {sw.startTime.slice(0, 5)} - {sw.endTime.slice(0, 5)}
                </span>
                {sw.title && (
                  <span className="text-xs bg-primary-500/10 text-primary-400 px-2 py-0.5 rounded">
                    {sw.title}
                  </span>
                )}
                <span className="text-xs text-amber-400">{t('waitlists.people', { count: sw.entries.length })}</span>
                {newCount > 0 && <NewBadge label={t('reservations.newCount', { count: newCount })} />}
              </div>
              <WaitlistEntryList entries={sw.entries} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function WaitlistEntryList({ entries }: { entries: WaitlistAdminEntry[] }) {
  const { t } = useTranslation('admin')
  return (
    <div className="mt-2 space-y-2">
      {entries.map((entry, idx) => (
        <div key={entry.waitlistId} className={`rounded-lg px-3 py-2 text-sm ${entry.isNew ? 'bg-rose-500/10 ring-1 ring-rose-500/30' : 'bg-surface-800/50'}`}>
          <div className="flex items-center gap-2 flex-wrap font-medium text-surface-200">
            <span>{idx + 1}. {entry.fullName}</span>
            {entry.isNew && <NewBadge label={t('reservations.new')} />}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-surface-400 text-xs mt-0.5">
            <span className="inline-flex items-center gap-1">
              <Mail className="w-3 h-3" />
              {entry.email}
            </span>
            {entry.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3 h-3" />
                {entry.phone}
              </span>
            )}
          </div>
          <div className="text-xs mt-1">
            {entry.status === 'PENDING_CONFIRMATION' && entry.confirmationDeadline ? (
              <span className="text-amber-400">
                {t('waitlists.pendingUntil', { date: format(new Date(entry.confirmationDeadline), 'dd.MM HH:mm') })}
              </span>
            ) : (
              <span className="text-surface-500">
                {t('waitlists.waitingSince', { date: format(new Date(entry.joinedAt), 'dd.MM HH:mm') })}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

const ARCHIVE_PAGE_SIZE = 15

function PastReservationList({ reservations }: { reservations: ReservationAdmin[] }) {
  const { t } = useTranslation('admin')
  const [page, setPage] = useState(1)
  const queryClient = useQueryClient()

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'reservations'] })
    queryClient.invalidateQueries({ queryKey: ['calendar'] })
  }

  const deleteSlotMutation = useMutation({
    mutationFn: (reservationId: string) => adminApi.deleteReservationPermanently(reservationId),
    onSuccess: invalidate,
  })
  const deleteEventMutation = useMutation({
    mutationFn: (eventId: string) => adminApi.deletePastEventReservations(eventId),
    onSuccess: invalidate,
  })

  const sorted = [...reservations].sort((a, b) => b.date.localeCompare(a.date))

  // Pages are cut from finished cards, never from booking rows: a course on the edge came out as two
  // cards with half the people each, and deleting either one deleted the whole course.
  const { grouped: allGrouped } = groupReservations(sorted)
  const cards = [...allGrouped.keys()].sort().reverse()
    .flatMap((date) => allGrouped.get(date)!.map((item) => ({ date, item })))
  const totalPages = Math.max(1, Math.ceil(cards.length / ARCHIVE_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = cards.slice((safePage - 1) * ARCHIVE_PAGE_SIZE, safePage * ARCHIVE_PAGE_SIZE)

  const grouped = new Map<string, GroupItem[]>()
  for (const { date, item } of paged) {
    grouped.set(date, [...(grouped.get(date) ?? []), item])
  }
  const sortedDates = [...grouped.keys()]

  return (
    <div className="space-y-6 opacity-60">
      <p className="text-sm text-surface-400">
        {t('reservations.pastReservations', { count: reservations.length })}
        {totalPages > 1 && ` · ${t('reservations.pageInfo', { page: safePage, total: totalPages, count: paged.length })}`}
      </p>
      <ReservationList
        sortedDates={sortedDates}
        grouped={grouped}
        onDeleteSlot={(id) => deleteSlotMutation.mutate(id)}
        onDeleteEvent={(eventId) => deleteEventMutation.mutate(eventId)}
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-sm text-surface-500">
            {t('reservations.totalItems', { count: reservations.length })}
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

function ReservationList({
  sortedDates,
  grouped,
  onDeleteSlot,
  onDeleteEvent,
}: {
  sortedDates: string[]
  grouped: Map<string, GroupItem[]>
  onDeleteSlot?: (reservationId: string) => void
  onDeleteEvent?: (eventId: string) => void
}) {
  const locale = useDateLocale()
  return (
    <>
      {sortedDates.map((date) => {
        const items = grouped.get(date)!
        const hasEvent = items.some(i => i.type === 'event')
        const firstEvent = items.find((i): i is EventGroup => i.type === 'event')

        return (
          <div key={date}>
            <h3 className="text-sm font-semibold text-primary-400 mb-3 capitalize">
              {hasEvent && firstEvent
                ? `${format(parseCalendarDate(firstEvent.eventStartDate), 'dd.MM')} - ${format(parseCalendarDate(firstEvent.eventEndDate), 'dd.MM.yyyy')}`
                : format(parseCalendarDate(date), 'EEEE, d MMMM yyyy', { locale })
              }
            </h3>
            <div className="space-y-2">
              {items.map((item) =>
                item.type === 'event' ? (
                  <EventReservationCard key={item.key} group={item} onDelete={onDeleteEvent} />
                ) : (
                  <SlotReservationCard key={item.reservation.id} r={item.reservation} onDelete={onDeleteSlot} />
                )
              )}
            </div>
          </div>
        )
      })}
    </>
  )
}

// "New since last read" pill — same rose accent as the navbar/tab alert badge, so it's
// visually clear these are the reservations the alert was pointing at.
function NewBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300 bg-rose-500/15 px-1.5 py-0.5 rounded">
      <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
      {label}
    </span>
  )
}

function EventReservationCard({ group, onDelete }: { group: EventGroup; onDelete?: (eventId: string) => void }) {
  const { t } = useTranslation('admin')
  const newCount = group.reservations.filter((r) => r.isNew).length
  const [expanded, setExpanded] = useState(newCount > 0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const canDelete = onDelete && group.eventId

  return (
    <div className={`bg-surface-900 rounded-lg border p-4 ${newCount > 0 ? 'border-rose-500/40' : 'border-surface-800'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap min-w-0">
          <span className="font-medium text-surface-100">{group.title}</span>
          <span className="text-xs bg-primary-500/10 text-primary-400 px-2 py-0.5 rounded">
            {format(parseCalendarDate(group.eventStartDate), 'dd.MM')} - {format(parseCalendarDate(group.eventEndDate), 'dd.MM.yyyy')}
          </span>
          {newCount > 0 && <NewBadge label={t('reservations.newCount', { count: newCount })} />}
        </div>
        {canDelete && (
          <button
            onClick={() => setConfirmOpen(true)}
            title={t('reservations.deletePermanent')}
            className="shrink-0 p-1.5 text-surface-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 mt-2 text-sm text-surface-400 hover:text-surface-200 transition-colors"
      >
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Users className="w-3.5 h-3.5" />
        {t('reservations.participants', { count: group.reservations.length })}
      </button>

      {expanded && (
        <div className="mt-2 ml-1 space-y-2">
          {group.reservations.map((r) => (
            <div key={r.id} className={`rounded-lg px-3 py-2 text-sm ${r.isNew ? 'bg-rose-500/10 ring-1 ring-rose-500/30' : 'bg-surface-800/50'}`}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-surface-200">{r.userFullName}</span>
                {r.isNew && <NewBadge label={t('reservations.new')} />}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-surface-400 text-xs mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3 h-3" />
                  {r.userEmail}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {r.userPhone}
                </span>
                {r.participants > 1 && (
                  <span>{t('reservations.spots', { count: r.participants })}</span>
                )}
              </div>
              {r.comment && (
                <div className="text-surface-500 text-xs mt-1">"{decodeHtmlEntities(r.comment)}"</div>
              )}
            </div>
          ))}
        </div>
      )}

      {canDelete && (
        <ConfirmModal
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            onDelete!(group.eventId!)
            setConfirmOpen(false)
          }}
          title={t('reservations.deleteTitle')}
          message={t('reservations.deleteEventMessage')}
          confirmText={t('reservations.deletePermanent')}
        />
      )}
    </div>
  )
}

function SlotReservationCard({ r, onDelete }: { r: ReservationAdmin; onDelete?: (reservationId: string) => void }) {
  const { t } = useTranslation('admin')
  const [confirmOpen, setConfirmOpen] = useState(false)
  return (
    <div className={`bg-surface-900 rounded-lg border p-4 flex items-start justify-between gap-4 ${r.isNew ? 'border-rose-500/40' : 'border-surface-800'}`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-medium text-surface-100">{r.userFullName}</span>
          {r.isNew && <NewBadge label={t('reservations.new')} />}
          {r.title && (
            <span className="text-xs bg-primary-500/10 text-primary-400 px-2 py-0.5 rounded">
              {r.title}
            </span>
          )}
        </div>
        <div className="text-sm text-surface-400 mt-1">
          {r.userEmail} | {r.userPhone}
        </div>
        {r.participants > 1 && (
          <div className="text-sm text-primary-400 mt-1">
            {t('reservations.spots', { count: r.participants })}
          </div>
        )}
        {r.comment && (
          <div className="text-sm text-amber-400 mt-1">"{decodeHtmlEntities(r.comment)}"</div>
        )}
      </div>
      <div className="flex items-start gap-2 shrink-0">
        <div className="text-right">
          <div className="text-surface-200 font-medium">
            {r.startTime.slice(0, 5)} - {r.endTime.slice(0, 5)}
          </div>
        </div>
        {onDelete && (
          <button
            onClick={() => setConfirmOpen(true)}
            title={t('reservations.deletePermanent')}
            className="p-1.5 text-surface-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {onDelete && (
        <ConfirmModal
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            onDelete(r.id)
            setConfirmOpen(false)
          }}
          title={t('reservations.deleteTitle')}
          message={t('reservations.deleteMessage')}
          confirmText={t('reservations.deletePermanent')}
        />
      )}
    </div>
  )
}
