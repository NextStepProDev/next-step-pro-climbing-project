import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { Calendar, Clock3, ListX } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { type WaitlistRow } from '../waitlistRows'

/** A mutation as the waitlist sections use it: started with an id, spinning while it runs. */
interface IdAction {
  mutate: (id: string) => void
  isPending: boolean
}

export function WaitlistPendingSection({
  rows,
  confirmMutation,
  leaveMutation,
}: {
  rows: WaitlistRow[]
  confirmMutation: IdAction
  leaveMutation: IdAction
}) {
  const { t } = useTranslation('reservations')

  return (
    <div className="mb-6 space-y-3">
      <h2 className="text-sm font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-2">
        <Clock3 className="w-4 h-4" />
        {t('waitlist.pending.title')}
      </h2>
      {rows.map((entry) => (
        <div
          key={entry.id}
          className="bg-amber-500/5 rounded-xl border-2 border-amber-500/30 p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Clock3 className="w-4 h-4 text-amber-400" />
                {entry.title}
              </div>
              <div className="flex items-center gap-2 text-surface-400 text-sm">
                <entry.whenIcon className="w-4 h-4" />
                {entry.when}
              </div>
              {entry.confirmationDeadline && (
                <p className="mt-2 text-amber-300/80 text-sm">
                  {t('waitlist.pending.deadline')}{' '}
                  <span className="font-semibold">
                    {format(new Date(entry.confirmationDeadline), 'dd.MM.yyyy HH:mm')}
                  </span>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                loading={confirmMutation.isPending}
                onClick={() => confirmMutation.mutate(entry.id)}
              >
                {t('waitlist.pending.confirm')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={leaveMutation.isPending}
                onClick={() => leaveMutation.mutate(entry.leaveId)}
              >
                {t('waitlist.pending.decline')}
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function WaitlistWaitingSection({
  rows,
  leaveMutation,
}: {
  rows: WaitlistRow[]
  leaveMutation: IdAction
}) {
  const { t } = useTranslation('reservations')

  return (
    <div className="mb-6 space-y-3">
      <h2 className="text-sm font-medium text-surface-400 uppercase tracking-wider flex items-center gap-2">
        <ListX className="w-4 h-4" />
        {t('waitlist.waiting.title')}
      </h2>
      {rows.map((entry) => (
        <div
          key={entry.id}
          className="bg-surface-900 rounded-xl border border-surface-800 p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Calendar className="w-4 h-4 text-surface-400" />
                {entry.title}
              </div>
              <div className="flex items-center gap-2 text-surface-400 text-sm">
                <entry.whenIcon className="w-4 h-4" />
                {entry.when}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={leaveMutation.isPending}
              onClick={() => leaveMutation.mutate(entry.leaveId)}
            >
              {t('waitlist.waiting.leave')}
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
