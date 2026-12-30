import { useId, useMemo, useState } from 'react'
import { skipToken, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { Plus, Trash2, Eye, EyeOff, Clock, Pencil, ChevronDown, ChevronRight, ChevronLeft, MapPin, Users, AlertTriangle, BookOpen, Hourglass } from 'lucide-react'
import { adminApi, adminCoursesApi } from '../../api/client'
import { InvitedUsersPicker } from '../../components/ui/InvitedUsersPicker'
import { InviteNotifySection } from '../../components/ui/InviteNotifySection'
import { ParticipantsSection } from '../../components/admin/ParticipantsSection'
import { EventTypePicker } from '../../components/calendar/EventTypePicker'
import { DayAgendaPreview } from '../../components/calendar/DayAgendaPreview'
import { WaitlistEntryList } from './AdminReservationsPanel'
import { getErrorMessage } from '../../utils/errors'
import { useToast } from '../../context/ToastContext'
import { useDirty } from '../../hooks/useDirty'
import { useDraft } from '../../hooks/useDraft'
import { DraftBanner } from '../../components/ui/DraftBanner'
import { useEditSavedToast } from '../../hooks/useEditSavedToast'
import { useInviteSentToast } from '../../hooks/useInviteSentToast'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { formatTerm } from '../../utils/proposalTerm'
import { MailedInvitesWarning } from '../../components/ui/MailedInvitesWarning'
import { canOfferSaveAndSend, sameInvitees } from '../../utils/inviteStatus'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { Button } from '../../components/ui/Button'
import { DateInput } from '../../components/ui/DateInput'
import { Modal } from '../../components/ui/Modal'
import { SeatsInput } from '../../components/ui/SeatsInput'
import { ModalCancelButton } from '../../components/ui/ModalCancelButton'
import { RichTextEditor } from '../../components/ui/RichTextEditor'
import { TimeScrollPicker } from '../../components/ui/TimeScrollPicker'
import type { CreateEventRequest, EventDetail, EventType, InvitedUser } from '../../types'
import { getEventColorByType } from '../../utils/events'
import { nowInWarsaw, parseCalendarDate, todayInWarsaw } from '../../utils/calendarDate'
import { toPlainText } from '../../utils/renderRichText'

export function AdminEventsPanel() {
  const { t } = useTranslation('admin')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingEvent, setEditingEvent] = useState<EventDetail | null>(null)
  const [showArchive, setShowArchive] = useState(false)
  const [archivePage, setArchivePage] = useState(1)
  const queryClient = useQueryClient()

  const { data: events, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'events'],
    queryFn: adminApi.getAllEvents,
  })

  // ⚠️ An event carries money the same way a slot does: amounts per participant and, when a school
  // settles it, one row in the bulk assignment. Deleting takes both by cascade, and editing the
  // DATES moves the session into another month of that payer's rate — so both writes have to mark
  // the Settlements tab stale, or it serves its cached page for five minutes and disagrees.
  const invalidateEvents = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'events'] })
    queryClient.invalidateQueries({ queryKey: ['calendar'] })
    queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })
  }

  const deleteMutation = useMutation({
    mutationFn: adminApi.deleteEvent,
    onSuccess: invalidateEvents,
  })

  const updateMutation = useMutation({
    mutationFn: ({ eventId, data }: { eventId: string; data: Partial<CreateEventRequest> & { active?: boolean } }) =>
      adminApi.updateEvent(eventId, data),
    onSuccess: invalidateEvents,
  })

  const now = nowInWarsaw()
  const todayStr = format(now, 'yyyy-MM-dd')
  const currentTime = format(now, 'HH:mm')
  const isEventPast = (e: EventDetail) => {
    if (e.endDate < todayStr) return true
    if (e.endDate === todayStr && e.endTime && e.endTime.slice(0, 5) <= currentTime) return true
    return false
  }
  const upcoming = events?.filter(e => !isEventPast(e)) ?? []
  // Newest first, like the reservations and slots archives: the server lists by start date
  // ascending, so the event that just ended sat on the LAST page.
  const archive = (events?.filter(e => isEventPast(e)) ?? []).reverse()

  return (
    <div>
      <div className="flex justify-end mb-6">
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus className="w-4 h-4 mr-2" />
          {t('events.addEvent')}
        </Button>
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <QueryError error={error} onRetry={() => refetch()} />
      ) : (
        <div className="space-y-6">
          {/* Upcoming events */}
          {upcoming.length === 0 ? (
            <div className="bg-surface-900 rounded-lg border border-surface-800 p-8 text-center text-surface-400">
              {t('events.noUpcoming')}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-surface-400">{t('events.upcoming', { count: upcoming.length })}</p>
              {upcoming.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  onEdit={() => setEditingEvent(event)}
                  onToggleActive={() =>
                    updateMutation.mutate({ eventId: event.id, data: { active: !event.active } })
                  }
                  onDelete={() => deleteMutation.mutate(event.id)}
                />
              ))}
            </div>
          )}

          {/* Archive */}
          {archive.length > 0 && (() => {
            const pageSize = 15
            const totalPages = Math.max(1, Math.ceil(archive.length / pageSize))
            const safePage = Math.min(archivePage, totalPages)
            const paged = archive.slice((safePage - 1) * pageSize, safePage * pageSize)

            return (
              <div>
                <button
                  onClick={() => setShowArchive(!showArchive)}
                  className="flex items-center gap-2 text-sm text-surface-500 hover:text-surface-300 transition-colors mb-3"
                >
                  {showArchive ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  {t('events.archive', { count: archive.length })}
                </button>

                {showArchive && (
                  <div className="space-y-3">
                    {paged.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        archived
                        onEdit={() => setEditingEvent(event)}
                        onToggleActive={() =>
                          updateMutation.mutate({ eventId: event.id, data: { active: !event.active } })
                        }
                        onDelete={() => deleteMutation.mutate(event.id)}
                      />
                    ))}

                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2">
                        <span className="text-sm text-surface-500">
                          {t('events.totalEvents', { count: archive.length })}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setArchivePage((p) => Math.max(1, p - 1))}
                            disabled={safePage <= 1}
                            className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="text-sm text-surface-300 min-w-[80px] text-center">
                            {safePage} / {totalPages}
                          </span>
                          <button
                            onClick={() => setArchivePage((p) => Math.min(totalPages, p + 1))}
                            disabled={safePage >= totalPages}
                            className="p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      )}

      <CreateEventModal
        key={showCreateModal ? 'open' : 'closed'}
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
      />

      <EditEventModal
        key={editingEvent?.id}
        event={editingEvent}
        isOpen={!!editingEvent}
        onClose={() => setEditingEvent(null)}
      />
    </div>
  )
}

/* =============================== Event Card =============================== */

function EventCard({
  event,
  archived,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  event: EventDetail
  archived?: boolean
  onEdit: () => void
  onToggleActive: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation('admin')
  const { t: tc } = useTranslation('common')
  const [showParticipants, setShowParticipants] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const { data: participantsData } = useQuery({
    queryKey: ['admin', 'events', event.id, 'participants'],
    queryFn: () => adminApi.getEventParticipants(event.id),
    placeholderData: undefined,
    enabled: showParticipants || showDeleteConfirm,
  })

  // The event's waiting queue — a section below the participants, only when someone is waiting
  const { data: waitlist } = useQuery({
    queryKey: ['admin', 'eventWaitlist', event.id],
    queryFn: () => adminApi.getEventWaitlist(event.id),
    enabled: showParticipants,
  })

  return (
    <div className={`bg-surface-900 rounded-lg border p-4 ${archived ? 'border-surface-800/50 opacity-60' : 'border-surface-800'}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="font-medium text-surface-100">{event.title}</span>
            <span className={`px-2 py-0.5 text-xs rounded ${getEventColorByType(event.eventType).bg} ${getEventColorByType(event.eventType).text}`}>
              {tc(`eventTypes.${event.eventType}`)}
            </span>
            {!event.active && (
              <span className="px-2 py-0.5 text-xs rounded bg-surface-700 text-surface-400">
                {t('events.inactive')}
              </span>
            )}
          </div>
          <div className="text-sm text-surface-400">
            {format(parseCalendarDate(event.startDate), 'dd.MM.yyyy')}
            {event.startDate !== event.endDate && (
              <> - {format(parseCalendarDate(event.endDate), 'dd.MM.yyyy')}</>
            )}
            {event.startTime && event.endTime ? (
              <span className="ml-2 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {event.startTime.slice(0, 5)} - {event.endTime.slice(0, 5)}
              </span>
            ) : (
              <span className="ml-2 text-surface-500">{t('events.allDay')}</span>
            )}
          </div>
          {event.location && (
            <div className="text-sm text-surface-400 flex items-center gap-1 mt-0.5">
              <MapPin className="w-3 h-3" />
              {event.location}
            </div>
          )}
          {event.description && (
            <div className="text-sm text-surface-500 mt-1 line-clamp-2">
              {/* A preview, not the rendered description: the markers ("## Co zabrać") stay out */}
              {toPlainText(event.description)}
            </div>
          )}
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            {event.eventType === 'UNAVAILABLE' ? (
              <span className="text-sm text-slate-400">{tc('eventTypes.UNAVAILABLE')}</span>
            ) : (
              <>
                <span className="text-sm text-surface-500">
                  {t('events.participantsCount', { current: event.currentParticipants, max: event.maxParticipants })}
                </span>
                {event.maxParticipants - event.currentParticipants > 0 ? (
                  <span className="text-sm text-green-400">
                    {t('events.freeSpots', { count: event.maxParticipants - event.currentParticipants })}
                  </span>
                ) : (
                  <span className="text-sm text-rose-400">{t('events.noFreeSpots')}</span>
                )}
              </>
            )}
            {event.courseId && (
              <Link
                to={`/kursy/${event.courseId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <BookOpen className="w-3 h-3" />
                {t('events.viewCourse')}
              </Link>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-2">
          <Button variant="ghost" size="sm" onClick={onEdit} title={t('events.edit')}>
            <Pencil className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={onToggleActive} title={event.active ? t('events.deactivate') : t('events.activate')}>
            {event.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(true)} title={t('events.deleteTitle')}>
            <Trash2 className="w-4 h-4 text-rose-400/80" />
          </Button>
        </div>
      </div>

      {/* Expandable participants section */}
      <button
        onClick={() => setShowParticipants(!showParticipants)}
        className="flex items-center gap-1.5 mt-3 text-sm text-surface-400 hover:text-surface-200 transition-colors"
      >
        {showParticipants ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Users className="w-3.5 h-3.5" />
        {t('events.participantsLabel')}
        {participantsData && (
          <span className="text-surface-500">
            ({participantsData.participants.reduce((s, p) => s + p.participants, 0)
              + participantsData.guestParticipants.reduce((s, g) => s + g.participants, 0)})
          </span>
        )}
      </button>

      {showParticipants && (
        <div className="mt-2 ml-1 space-y-2">
          {/* The same section as the calendar's event window — this panel kept a copy of its own,
              and a fix kept landing in one of them only (the Settlements refresh did, 2026-10-20).
              It shares the roster query with the delete confirmation below. */}
          <ParticipantsSection target="event" targetId={event.id} />

          {/* Lista rezerwowa */}
          {waitlist && waitlist.entries.length > 0 && (
            <div className="pt-1">
              <h4 className="flex items-center gap-1.5 text-sm font-medium text-amber-400">
                <Hourglass className="w-3.5 h-3.5" />
                {t('events.waitlistSection', { count: waitlist.entries.length })}
              </h4>
              <WaitlistEntryList entries={waitlist.entries} />
            </div>
          )}
        </div>
      )}

      {/* Delete confirmation modal */}
      {showDeleteConfirm && participantsData && (
        <ConfirmDeleteEventModal
          isOpen={showDeleteConfirm}
          onClose={() => setShowDeleteConfirm(false)}
          eventTitle={event.title}
          eventId={event.id}
          archived={archived}
          participants={participantsData.participants}
          onConfirm={() => {
            onDelete()
            setShowDeleteConfirm(false)
          }}
        />
      )}
    </div>
  )
}

function ConfirmDeleteEventModal({
  isOpen,
  onClose,
  eventTitle,
  eventId,
  archived,
  participants,
  onConfirm,
}: {
  isOpen: boolean
  onClose: () => void
  eventTitle: string
  eventId: string
  archived?: boolean
  participants: { userId: string; fullName: string; email: string }[]
  onConfirm: () => void
}) {
  const { t } = useTranslation('admin')
  const hasParticipants = participants.length > 0
  // Archived (past) events: deletion is a permanent archive cleanup — backend sends NO emails,
  // so don't show the "reservations will be cancelled / users notified" warning.
  const showActiveWarning = hasParticipants && !archived

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={showActiveWarning ? t('events.warningActiveReservations') : t('events.deleteTitle')}>
      <div className="space-y-4">
        <div className="text-sm text-surface-400">
          {t('events.eventLabel')}<span className="text-surface-200">{eventTitle}</span>
        </div>

        {/* Deletion mails confirmed reservations only, and an invitee never booked — so nobody
            tells them the term carried by their invitation (and its ICS) is gone. */}
        <MailedInvitesWarning target={{ type: 'event', eventId }} archived={archived} />

        {hasParticipants ? (
          <>
            {showActiveWarning ? (
              <div className="flex items-start gap-3 p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="text-sm text-rose-300">
                  <p className="font-medium mb-1">{t('events.hasParticipants')}</p>
                  <p className="text-rose-400/80">
                    {t('events.deleteWarning')}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-surface-400 text-sm">
                {t('events.archivedDeleteWarning')}
              </p>
            )}

            <div>
              <h3 className="text-sm font-medium text-surface-300 mb-2">
                {t('events.registered', { count: participants.length })}
              </h3>
              <ul className="space-y-2 max-h-48 overflow-y-auto">
                {participants.map((p) => (
                  <li key={p.userId} className="bg-surface-800 rounded-lg p-3">
                    <div className="font-medium text-surface-100">{p.fullName}</div>
                    <div className="text-sm text-surface-400">{p.email}</div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <p className="text-surface-400 text-sm">
            {t('events.noRegistered')}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="danger" className="flex-1" onClick={onConfirm}>
            {showActiveWarning ? t('events.deleteAndCancel') : t('events.deleteSimple')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('events.cancel')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/* =============================== Location field =============================== */

/**
 * Free-text location with suggestions from events already created.
 *
 * <p>The suggestions are for consistency in what clients read, not for any counting: the same crag
 * typed two ways shows up as two different places across the calendar, the event page and the
 * booking mail. Picking the earlier spelling is one click; retyping it is a coin flip.
 */
function LocationField({
  value,
  onChange,
  enabled,
}: {
  value: string
  onChange: (value: string) => void
  enabled: boolean
}) {
  const { t } = useTranslation('admin')
  const listId = useId()
  const { data: events } = useQuery({
    queryKey: ['admin', 'events'],
    queryFn: adminApi.getAllEvents,
    staleTime: 5 * 60 * 1000,
    enabled,
  })

  // Case-insensitive dedupe keeping the first spelling seen — the list is a shortcut, not a ruling
  // on which capitalisation is right.
  const suggestions = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const event of events ?? []) {
      const name = event.location?.trim()
      if (!name) continue
      const key = name.toLowerCase()
      if (!byKey.has(key)) byKey.set(key, name)
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'pl'))
  }, [events])

  return (
    <div>
      <label htmlFor="admin-event-location" className="block text-sm text-surface-400 mb-1">{t('events.locationLabel')}</label>
      <input
        id="admin-event-location"
        maxLength={255}
        type="text"
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('events.locationPlaceholder')}
        className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
      />
      <datalist id={listId}>
        {suggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </div>
  )
}

/* =============================== Event text draft =============================== */

/**
 * What an event form keeps as a draft: the writing. Dates, times, seats and invitations are
 * decisions taken in a few clicks, and bringing back yesterday's would quietly re-decide them.
 */
interface EventTextDraft {
  title: string
  description: string
  location: string
}

/**
 * With a course linked the title is the course's (the form copies it in on pick), so it is not
 * writing: kept, it would come back later without the link, as a free-text copy of the name.
 */
function eventText(
  e: { title?: string | null; description?: string | null; location?: string | null },
  courseLinked: boolean,
): EventTextDraft {
  return { title: courseLinked ? '' : e.title ?? '', description: e.description ?? '', location: e.location ?? '' }
}

/** A restored draft without a title leaves the current one alone (a course's, typically). */
function applyEventText(form: CreateEventRequest, data: EventTextDraft): CreateEventRequest {
  return { ...form, description: data.description, location: data.location, title: data.title || form.title }
}

function eventTextChanged(a: EventTextDraft, b: EventTextDraft): boolean {
  return a.title !== b.title || a.description !== b.description || a.location !== b.location
}

/* =============================== Edit Event Modal =============================== */

// The minimal event shape needed for editing — satisfied both by EventDetail (admin
// panel) and EventSummary (public calendar, EventSignupModal).
export type EditableEvent = Pick<
  EventDetail,
  | 'id' | 'title' | 'description' | 'location' | 'eventType'
  | 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'maxParticipants' | 'courseId'
>

export function EditEventModal({
  event,
  isOpen,
  onClose,
}: {
  event: EditableEvent | null
  isOpen: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('admin')
  const editSaved = useEditSavedToast()
  const inviteSent = useInviteSentToast()
  const [allDay, setAllDay] = useState(!event?.startTime)
  const [courseId, setCourseId] = useState<string | null>(event?.courseId ?? null)
  const [form, setForm] = useState<CreateEventRequest>({
    title: event?.title ?? '',
    description: event?.description ?? '',
    location: event?.location ?? '',
    eventType: (event?.eventType as EventType) ?? 'TRAINING',
    startDate: event?.startDate ?? '',
    endDate: event?.endDate ?? '',
    maxParticipants: event?.maxParticipants ?? 4,
    startTime: event?.startTime?.slice(0, 5),
    endTime: event?.endTime?.slice(0, 5),
  })

  const { data: courses } = useQuery({
    queryKey: ['admin', 'courses'],
    queryFn: () => adminCoursesApi.getAll(),
    staleTime: 5 * 60 * 1000,
  })

  // Invitations: server baseline, a local override only once the admin changes something
  const [editedInvited, setEditedInvited] = useState<InvitedUser[] | null>(null)
  const { data: invitesData } = useQuery({
    queryKey: ['admin', 'eventInvites', event?.id],
    queryFn: event && isOpen ? () => adminApi.getEventInvites(event.id) : skipToken,
    placeholderData: undefined,
  })
  const baselineInvited = invitesData ?? []
  const invited = editedInvited ?? baselineInvited
  const invitedDirty = !sameInvitees(invited, baselineInvited)

  const queryClient = useQueryClient()

  // `sendInvites` chains the manual invitation send onto the save — the send button lives in this
  // form, which closes on save, so the two-step flow was easy to abandon halfway. Chained inside
  // mutationFn rather than onSuccess so the order is guaranteed and both errors land on one call.
  const updateMutation = useMutation({
    mutationFn: async ({ sendInvites, ...data }: CreateEventRequest & { courseId?: string | null; removeCourse?: boolean; invitedUserIds?: string[]; sendInvites?: boolean }) => {
      const result = await adminApi.updateEvent(event!.id, data)
      const notified = sendInvites ? await adminApi.notifyEventInvites(event!.id) : null
      return { result, notified }
    },
    onSuccess: ({ result, notified }) => {
      eventDraft.clear()
      queryClient.invalidateQueries({ queryKey: ['admin', 'events'] })
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['courseEvents'] })
      queryClient.invalidateQueries({ queryKey: ['eventSummary', event?.id] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'eventInvites', event?.id] })
      // Editing the dates moves the session into another month of its payer's rate.
      queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })
      onClose()
      if (notified) inviteSent(notified)
      else editSaved(result)
    },
  })

  const isDirty = useDirty({ form, courseId, allDay }) || invitedDirty

  // The writing only (see EventTextDraft). The saved text is its own baseline: the event carries
  // no version, and "the saved words changed since" is exactly what makes restoring overwrite.
  const eventDraft = useDraft<EventTextDraft>({
    scope: event ? `event:${event.id}` : null,
    value: eventText(form, !!courseId),
    dirty: !!event && eventTextChanged(eventText(form, !!courseId), eventText(event, !!event.courseId)),
    baseline: event ? JSON.stringify(eventText(event, !!event.courseId)) : null,
  })
  const restoreDraft = () => {
    const data = eventDraft.restore()
    if (data) setForm((f) => applyEventText(f, data))
  }

  if (!event) return null

  const submitEdit = (sendInvites: boolean) => {
    const payload: CreateEventRequest & { courseId?: string | null; removeCourse?: boolean; invitedUserIds?: string[]; sendInvites?: boolean } = { ...form }
    if (allDay) {
      delete payload.startTime
      delete payload.endTime
    }
    if (courseId) {
      payload.courseId = courseId
    } else if (event.courseId) {
      payload.removeCourse = true
    }
    // Left out until the invitations have loaded — see the slot twin (EditSlotModal): absent means
    // "leave them alone", and [] sent before the list arrived withdrew every held seat.
    if (form.eventType === 'UNAVAILABLE') payload.invitedUserIds = []
    else if (invitesData !== undefined) payload.invitedUserIds = invited.map((u) => u.userId)
    payload.sendInvites = sendInvites
    updateMutation.mutate(payload)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    submitEdit(false)
  }

  // Counted off the picker's current list, so an invitee added in this session enables it before
  // the save. The term check matters because saving a moved event resets every mailed invitation
  // to "not sent" — those people become recipients of this very click.
  // The all-day toggle counts: it strips the times from the payload, which the backend reads as
  // a moved term exactly like editing the clock would.
  const termChanged =
    form.startDate !== event.startDate
    || form.endDate !== event.endDate
    || allDay !== !event.startTime
    || (!allDay && (form.startTime ?? null) !== (event.startTime?.slice(0, 5) ?? null))
    || (!allDay && (form.endTime ?? null) !== (event.endTime?.slice(0, 5) ?? null))
  const canSendInvites = form.eventType !== 'UNAVAILABLE' && canOfferSaveAndSend(invited, termChanged)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('events.editTitle')} confirmClose={isDirty}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DraftBanner offer={eventDraft.offer} onRestore={restoreDraft} onDiscard={eventDraft.discard} />
        <div>
          <label htmlFor="admin-event-edit-course" className="block text-sm text-surface-400 mb-1">{t('events.selectCourse')}</label>
          <select
            id="admin-event-edit-course"
            value={courseId ?? ''}
            onChange={(e) => {
              const val = e.target.value || null
              setCourseId(val)
              if (val) {
                const selected = courses?.find(c => c.id === val)
                if (selected) setForm(f => ({ ...f, title: selected.title }))
              }
            }}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
          >
            <option value="">{t('events.noCourse')}</option>
            {courses?.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
        </div>

        {!courseId && (
          <div>
            <label htmlFor="admin-event-edit-title" className="block text-sm text-surface-400 mb-1">{t('events.titleLabel')}</label>
            <input
              id="admin-event-edit-title"
              maxLength={255}
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
              required
            />
          </div>
        )}

        <EventTypePicker
          label={t('events.typeLabel')}
          value={form.eventType}
          onChange={(eventType) =>
            setForm({ ...form, eventType, maxParticipants: eventType === 'UNAVAILABLE' ? 0 : form.maxParticipants })
          }
        />

        <div>
          <label htmlFor="admin-event-edit-description" className="block text-sm text-surface-400 mb-1">{t('events.descriptionLabel')}</label>
          <RichTextEditor
            id="admin-event-edit-description"
            maxLength={20000}
            value={form.description ?? ''}
            onChange={(description) => setForm({ ...form, description })}
            inputClassName="w-full bg-surface-800 border border-surface-600 rounded-b px-4 py-2 text-surface-100 h-64 resize-y focus:outline-none focus:border-primary-500"
          />
        </div>

        <LocationField
          value={form.location ?? ''}
          onChange={(location) => setForm({ ...form, location })}
          enabled={isOpen}
        />

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="admin-event-edit-date-from" className="block text-sm text-surface-400 mb-1">{t('events.dateFrom')}</label>
            <DateInput
              id="admin-event-edit-date-from"
              value={form.startDate}
              onChange={(newStart) => {
                setForm({ ...form, startDate: newStart, endDate: form.endDate < newStart ? newStart : form.endDate })
              }}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
            />
          </div>
          <div>
            <label htmlFor="admin-event-edit-date-to" className="block text-sm text-surface-400 mb-1">{t('events.dateTo')}</label>
            <DateInput
              id="admin-event-edit-date-to"
              min={form.startDate}
              value={form.endDate}
              onChange={(endDate) => setForm({ ...form, endDate })}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-2">
            <input
              id="edit-event-all-day"
              type="checkbox"
              checked={allDay}
              onChange={(e) => {
                setAllDay(e.target.checked)
                if (e.target.checked) {
                  setForm({ ...form, startTime: undefined, endTime: undefined })
                } else {
                  setForm({ ...form, startTime: '10:00', endTime: '17:00' })
                }
              }}
              className="w-4 h-4 rounded border-surface-700 bg-surface-800 text-primary-500 focus:ring-primary-500"
            />
            <label htmlFor="edit-event-all-day" className="text-sm text-surface-300 cursor-pointer select-none">
              {t('events.allDayCheckbox')}
            </label>
          </div>

          {!allDay && (
            <div className="grid grid-cols-2 gap-4">
              <TimeScrollPicker
                label={t('events.from')}
                value={form.startTime || '10:00'}
                onChange={(v) => setForm({ ...form, startTime: v })}
              />
              <TimeScrollPicker
                label={t('events.to')}
                value={form.endTime || '17:00'}
                onChange={(v) => setForm({ ...form, endTime: v })}
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="admin-event-edit-max-participants" className="block text-sm text-surface-400 mb-1">{t('events.maxParticipantsLabel')}</label>
          <SeatsInput
            id="admin-event-edit-max-participants"
            disabled={form.eventType === 'UNAVAILABLE'}
            value={form.eventType === 'UNAVAILABLE' ? 0 : form.maxParticipants}
            onChange={(maxParticipants) => setForm({ ...form, maxParticipants })}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100 disabled:opacity-50"
          />
        </div>

        {/* Only once the current invitations are known — see the slot twin */}
        {form.eventType !== 'UNAVAILABLE' && (invitesData !== undefined
          ? <InvitedUsersPicker value={invited} onChange={setEditedInvited} maxSeats={form.maxParticipants} />
          : <p className="text-xs text-surface-500">{t('loading', { ns: 'common' })}</p>)}

        {form.eventType !== 'UNAVAILABLE' && !invitedDirty && event && (
          <InviteNotifySection target={{ type: 'event', eventId: event.id }} invites={baselineInvited} />
        )}

        <div className="flex flex-wrap gap-3 pt-4">
          <Button type="submit" loading={updateMutation.isPending} disabled={!isDirty} className="flex-1">
            {t('events.saveChanges')}
          </Button>
          {/* Through the modal's guard: a plain onClose here skipped the "discard changes?" question
              the cross, Escape and the backdrop all ask */}
          <ModalCancelButton onClose={onClose}>{t('events.cancel')}</ModalCancelButton>
          {/* A second action, not a checkbox on the first: mailing is not a property of saving,
              and saving quietly has to stay available. */}
          {canSendInvites && (
            <Button
              type="button"
              variant="secondary"
              loading={updateMutation.isPending}
              className="w-full"
              onClick={() => submitEdit(true)}
            >
              {t('inviteNotify.saveAndSend')}
            </Button>
          )}
        </div>

        {updateMutation.isError && (
          <p className="text-sm text-rose-400/80">
            {getErrorMessage(updateMutation.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

/* =============================== Create Event Modal =============================== */

export function CreateEventModal({
  isOpen,
  onClose,
  onCreated,
  initial,
}: {
  isOpen: boolean
  onClose: () => void
  /**
   * The event that was just written, for a caller that wants to show it — the calendar opens its
   * signup modal so participants can be added straight away, instead of leaving the admin to find
   * the new event first. The two panels that also open this form pass nothing: in the events
   * panel the new row lands on the list already on screen, with its own participants button, and
   * the requests panel is answering a proposal, where the next step is the next request.
   */
  onCreated?: (event: EventDetail) => void
  /** Prefill from a training request: dates, times, seats, course, the requester invited + a link to the request. */
  initial?: {
    startDate?: string
    endDate?: string
    startTime?: string
    endTime?: string
    maxParticipants?: number
    courseId?: string
    courseTitle?: string
    invited?: InvitedUser[]
    trainingRequestId?: string
  }
}) {
  const { t } = useTranslation('admin')
  const dateLocale = useDateLocale()
  const [allDay, setAllDay] = useState(!(initial?.startTime && initial?.endTime))
  const [courseId, setCourseId] = useState<string | undefined>(initial?.courseId)
  const [form, setForm] = useState<CreateEventRequest>({
    title: initial?.courseTitle ?? '',
    description: '',
    location: '',
    eventType: 'TRAINING',
    startDate: initial?.startDate ?? todayInWarsaw(),
    endDate: initial?.endDate ?? initial?.startDate ?? todayInWarsaw(),
    maxParticipants: initial?.maxParticipants ?? 4,
    startTime: initial?.startTime,
    endTime: initial?.endTime,
  })

  const [invited, setInvited] = useState<InvitedUser[]>(initial?.invited ?? [])

  const { data: courses } = useQuery({
    queryKey: ['admin', 'courses'],
    queryFn: () => adminCoursesApi.getAll(),
    staleTime: 5 * 60 * 1000,
  })

  const queryClient = useQueryClient()

  const showInviteSent = useInviteSentToast()
  const { showToast } = useToast()

  const createMutation = useMutation({
    // ⚠️ Once the event exists a failed send must not fail the mutation — see the slot twin
    // (CreateSlotModal): the form stayed open and another click created a second event.
    mutationFn: async ({ payload, sendInvites }: { payload: CreateEventRequest; sendInvites: boolean }) => {
      const created = await adminApi.createEvent(payload)
      try {
        const invites = sendInvites ? await adminApi.notifyEventInvites(created.id) : null
        return { created, invites, notSent: null }
      } catch (error) {
        return { created, invites: null, notSent: getErrorMessage(error) }
      }
    },
    onSuccess: ({ created, invites, notSent }) => {
      eventDraft.clear()
      if (invites) showInviteSent(invites)
      if (notSent) showToast(t('events.createdNotSent', { reason: notSent }), 'error')
      queryClient.invalidateQueries({ queryKey: ['admin', 'events'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'trainingRequests'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] })
      // A new event is a new session the pricing queue will ask about the day after it happens.
      queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })
      queryClient.invalidateQueries({ queryKey: ['calendar'] })
      queryClient.invalidateQueries({ queryKey: ['courseEvents'] })
      onCreated?.(created)
      onClose()
      setAllDay(true)
      setCourseId(undefined)
      setInvited([])
      setForm({
        title: '',
        description: '',
        location: '',
        eventType: 'TRAINING',
        startDate: todayInWarsaw(),
        endDate: todayInWarsaw(),
        maxParticipants: 4,
      })
    },
  })

  const isDirty = useDirty({ form, courseId, allDay, invited })

  // A plain create only: answering a proposal starts from that request, and an older draft
  // offered over it would muddle which event is being made.
  const eventDraft = useDraft<EventTextDraft>({
    scope: initial?.trainingRequestId ? null : 'event:new',
    value: eventText(form, !!courseId),
    dirty: eventTextChanged(eventText(form, !!courseId), { title: '', description: '', location: '' }),
  })
  const restoreDraft = () => {
    const data = eventDraft.restore()
    if (data) setForm((f) => applyEventText(f, data))
  }

  // ⚠️ Answering a proposal at other hours — see the same guard in CreateSlotModal. The proposal is
  // always one day with hours, so a range is a change too, and so is "all day" (ticking it clears
  // the times, which the comparison below then sees).
  const takesInvites = form.eventType !== 'UNAVAILABLE'
  const proposalMoved = !!initial?.trainingRequestId && takesInvites
    && (form.startDate !== initial.startDate || form.endDate !== form.startDate
      || form.startTime !== initial.startTime || form.endTime !== initial.endTime)
  const canSendInvites = !!initial?.trainingRequestId && takesInvites && invited.length > 0

  const handleSubmit = (e: React.FormEvent, sendInvites = false) => {
    e.preventDefault()
    const payload: CreateEventRequest = { ...form }
    if (allDay) {
      delete payload.startTime
      delete payload.endTime
    }
    if (courseId) payload.courseId = courseId
    payload.invitedUserIds = form.eventType === 'UNAVAILABLE' ? [] : invited.map((u) => u.userId)
    payload.trainingRequestId = initial?.trainingRequestId
    createMutation.mutate({ payload, sendInvites: sendInvites && canSendInvites })
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('events.addTitle')} confirmClose={isDirty}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DraftBanner offer={eventDraft.offer} onRestore={restoreDraft} onDiscard={eventDraft.discard} />
        <div>
          <label htmlFor="admin-event-create-course" className="block text-sm text-surface-400 mb-1">{t('events.selectCourse')}</label>
          <select
            id="admin-event-create-course"
            value={courseId ?? ''}
            onChange={(e) => {
              const val = e.target.value || undefined
              setCourseId(val)
              if (val) {
                const selected = courses?.find(c => c.id === val)
                if (selected) setForm(f => ({ ...f, title: selected.title }))
              } else {
                setForm(f => ({ ...f, title: '' }))
              }
            }}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
          >
            <option value="">{t('events.noCourse')}</option>
            {courses?.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
        </div>

        {!courseId && (
          <div>
            <label htmlFor="admin-event-create-title" className="block text-sm text-surface-400 mb-1">{t('events.titleLabel')}</label>
            <input
              id="admin-event-create-title"
              maxLength={255}
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
              required
            />
          </div>
        )}

        <EventTypePicker
          label={t('events.typeLabel')}
          value={form.eventType}
          onChange={(eventType) =>
            setForm({ ...form, eventType, maxParticipants: eventType === 'UNAVAILABLE' ? 0 : form.maxParticipants })
          }
        />

        <div>
          <label htmlFor="admin-event-create-description" className="block text-sm text-surface-400 mb-1">{t('events.descriptionLabel')}</label>
          <RichTextEditor
            id="admin-event-create-description"
            maxLength={20000}
            value={form.description ?? ''}
            onChange={(description) => setForm({ ...form, description })}
            inputClassName="w-full bg-surface-800 border border-surface-600 rounded-b px-4 py-2 text-surface-100 h-64 resize-y focus:outline-none focus:border-primary-500"
          />
        </div>

        <LocationField
          value={form.location ?? ''}
          onChange={(location) => setForm({ ...form, location })}
          enabled={isOpen}
        />

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="admin-event-create-date-from" className="block text-sm text-surface-400 mb-1">{t('events.dateFrom')}</label>
            <DateInput
              id="admin-event-create-date-from"
              value={form.startDate}
              onChange={(newStart) => {
                setForm({ ...form, startDate: newStart, endDate: form.endDate < newStart ? newStart : form.endDate })
              }}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
            />
          </div>
          <div>
            <label htmlFor="admin-event-create-date-to" className="block text-sm text-surface-400 mb-1">{t('events.dateTo')}</label>
            <DateInput
              id="admin-event-create-date-to"
              min={form.startDate}
              value={form.endDate}
              onChange={(endDate) => setForm({ ...form, endDate })}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-2">
            <input
              id="create-event-all-day"
              type="checkbox"
              checked={allDay}
              onChange={(e) => {
                setAllDay(e.target.checked)
                if (e.target.checked) {
                  setForm({ ...form, startTime: undefined, endTime: undefined })
                } else {
                  setForm({ ...form, startTime: '10:00', endTime: '17:00' })
                }
              }}
              className="w-4 h-4 rounded border-surface-700 bg-surface-800 text-primary-500 focus:ring-primary-500"
            />
            <label htmlFor="create-event-all-day" className="text-sm text-surface-300 cursor-pointer select-none">
              {t('events.allDayCheckbox')}
            </label>
          </div>

          {!allDay && (
            <div className="grid grid-cols-2 gap-4">
              <TimeScrollPicker
                label={t('events.from')}
                value={form.startTime || '10:00'}
                onChange={(v) => setForm({ ...form, startTime: v })}
              />
              <TimeScrollPicker
                label={t('events.to')}
                value={form.endTime || '17:00'}
                onChange={(v) => setForm({ ...form, endTime: v })}
              />
            </div>
          )}
        </div>

        {/* Answering a proposal — the same day check as the slot form. One day only: over a range
            there is no single day to show, and the proposal itself is always one. */}
        {initial?.trainingRequestId && form.startDate === form.endDate && (
          <DayAgendaPreview
            date={form.startDate}
            proposed={!allDay && form.startTime && form.endTime ? { start: form.startTime, end: form.endTime } : null}
          />
        )}

        <div>
          <label htmlFor="admin-event-create-max-participants" className="block text-sm text-surface-400 mb-1">{t('events.maxParticipantsLabel')}</label>
          <SeatsInput
            id="admin-event-create-max-participants"
            disabled={form.eventType === 'UNAVAILABLE'}
            value={form.eventType === 'UNAVAILABLE' ? 0 : form.maxParticipants}
            onChange={(maxParticipants) => setForm({ ...form, maxParticipants })}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100 disabled:opacity-50"
          />
        </div>

        {form.eventType !== 'UNAVAILABLE' && (
          <InvitedUsersPicker value={invited} onChange={setInvited} maxSeats={form.maxParticipants} />
        )}

        {proposalMoved && initial?.startDate && initial.startTime && initial.endTime && (
          <p className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {t('events.proposalMoved', {
              proposal: formatTerm({ date: initial.startDate, startTime: initial.startTime, endTime: initial.endTime }, dateLocale, ''),
            })}
          </p>
        )}

        <div className="flex flex-wrap gap-3 pt-4">
          <Button type="submit" loading={createMutation.isPending} className="flex-1">
            {t('events.createEvent')}
          </Button>
          {/* Through the modal's guard: a plain onClose here skipped the "discard changes?" question
              the cross, Escape and the backdrop all ask */}
          <ModalCancelButton onClose={onClose}>{t('events.cancel')}</ModalCancelButton>
          {canSendInvites && (
            <Button
              type="button"
              variant={proposalMoved ? 'primary' : 'secondary'}
              loading={createMutation.isPending}
              className="w-full"
              onClick={(e) => handleSubmit(e, true)}
            >
              {t('events.createAndSend')}
            </Button>
          )}
        </div>

        {createMutation.isError && (
          <p className="text-sm text-rose-400/80">
            {getErrorMessage(createMutation.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}
