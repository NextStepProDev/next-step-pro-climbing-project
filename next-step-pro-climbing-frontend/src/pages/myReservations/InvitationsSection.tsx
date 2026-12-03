import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { Calendar, Clock, MapPin, Sparkles } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { parseCalendarDate } from '../../utils/calendarDate'
import { InvitationMovedNotice } from '../../components/calendar/ProposalMovedNotice'
import type { MyInvitation } from '../../types'

/* ===============================
   Zaproszenia — trzymane miejsca
   =============================== */
export function InvitationsSection({
  invitations,
  onSlotClick,
  onEventClick,
}: {
  invitations: MyInvitation[]
  onSlotClick: (slotId: string) => void
  onEventClick: (eventId: string) => void
}) {
  const { t } = useTranslation('reservations')
  const { t: tc } = useTranslation('common')
  const locale = useDateLocale()

  return (
    <div className="mb-6 space-y-3">
      <h2 className="text-sm font-semibold text-primary-400 uppercase tracking-wider flex items-center gap-2">
        <Sparkles className="w-4 h-4" />
        {t('invitations.title')}
      </h2>
      {invitations.map((inv) => {
        const open = () => {
          if (inv.type === 'SLOT' && inv.slotId) onSlotClick(inv.slotId)
          else if (inv.eventId) onEventClick(inv.eventId)
        }
        return (
          <div
            key={`${inv.type}-${inv.slotId ?? inv.eventId}`}
            className="bg-primary-500/5 rounded-xl border-2 border-primary-500/30 p-4 sm:p-5 cursor-pointer hover:border-primary-500/50 transition-colors"
            onClick={open}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <Sparkles className="w-4 h-4 text-primary-400 shrink-0" />
                  {inv.eventType && (
                    <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-primary-500/20 text-primary-400">
                      {tc(`eventTypes.${inv.eventType}`)}
                    </span>
                  )}
                  <span className="font-medium text-surface-100 capitalize">
                    {inv.type === 'SLOT'
                      ? format(parseCalendarDate(inv.date), 'EEEE, d MMMM yyyy', { locale })
                      : inv.title}
                  </span>
                  {inv.type === 'SLOT' && inv.title && (
                    <span className="text-primary-400 text-sm">· {inv.title}</span>
                  )}
                </div>
                {inv.type === 'EVENT' && (
                  <div className="flex items-center gap-2 text-surface-400 text-sm">
                    <Calendar className="w-4 h-4" />
                    <span>
                      {format(parseCalendarDate(inv.date), 'd MMMM', { locale })}
                      {inv.endDate && inv.endDate !== inv.date ? (
                        <> – {format(parseCalendarDate(inv.endDate), 'd MMMM yyyy', { locale })}</>
                      ) : (
                        <> {format(parseCalendarDate(inv.date), 'yyyy', { locale })}</>
                      )}
                    </span>
                  </div>
                )}
                {inv.startTime && inv.endTime && (
                  <div className="flex items-center gap-2 text-surface-400 text-sm mt-0.5">
                    <Clock className="w-4 h-4" />
                    <span>{inv.startTime.slice(0, 5)} - {inv.endTime.slice(0, 5)}</span>
                  </div>
                )}
                {inv.location && (
                  <div className="flex items-center gap-2 text-surface-400 text-sm mt-0.5">
                    <MapPin className="w-4 h-4" />
                    <span>{inv.location}</span>
                  </div>
                )}
                {/* The "book" button sits right here, so this is the last place a client can still
                    notice they are booking other hours than the ones they asked for. */}
                {inv.proposedDate ? (
                  <InvitationMovedNotice invitation={inv} />
                ) : (
                  <p className="mt-2 text-primary-300/80 text-sm">{t('invitations.heldForYou')}</p>
                )}
              </div>
              <div className="flex items-center">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    open()
                  }}
                >
                  {t('invitations.book')}
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
