import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { UserX } from 'lucide-react'
import { parseCalendarDate } from '../../../utils/calendarDate'
import type { UnassignedSummary } from '../../../types'
import { Card } from './Card'
import { SessionRow } from './SessionRow'

/**
 * Sessions that were worked and have nobody to bill at all.
 *
 * The one queue no other screen can stand in for: a session with zero people on it produces no
 * rows in the pricing queue's reads, is neither revenue nor debt, and is missing from the hourly
 * rate's denominator — so forgetting to name the payer makes the rate read high, silently and for
 * good. The row links into the same modal that already has "mark as settled in bulk" on it.
 */
export function UnassignedCard({ unassigned }: { unassigned: UnassignedSummary }) {
  const { t } = useTranslation('admin')

  if (unassigned.count === 0) return null

  return (
    <Card
      title={t('settlements.tab.unassigned.title')}
      icon={UserX}
      aside={
        <span className="text-sm font-semibold text-surface-200 tabular-nums">
          {t('settlements.tab.unassigned.count', { n: unassigned.count })}
        </span>
      }
    >
      {/* Three rules stated rather than guessed: what puts a session here, that the list disobeys
          the year picker, and where it stops. */}
      <p className="text-xs text-surface-500">
        {t('settlements.tab.unassigned.scope', { days: unassigned.windowDays })}
      </p>
      <div className="overflow-x-auto">
        <ul className="min-w-[28rem] divide-y divide-surface-800">
          {unassigned.sessions.map((session) => (
            <SessionRow
              key={`${session.targetType}:${session.targetId}`}
              targetType={session.targetType}
              targetId={session.targetId}
              date={session.date}
              title={session.title}
              openLabel={t('settlements.tab.unassigned.open', {
                date: format(parseCalendarDate(session.date), 'dd.MM.yyyy'),
              })}
              aside={session.upcoming ? t('settlements.tab.unassigned.upcoming') : undefined}
            />
          ))}
        </ul>
      </div>
    </Card>
  )
}
