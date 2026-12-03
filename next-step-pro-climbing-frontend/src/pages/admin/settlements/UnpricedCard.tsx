import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { CircleHelp } from 'lucide-react'
import { parseCalendarDate } from '../../../utils/calendarDate'
import type { UnpricedSummary } from '../../../types'
import { Card } from './Card'
import { SessionRow } from './SessionRow'

// ---------- to be priced ----------

/**
 * Sessions that are over and were never priced at all.
 *
 * Grouped per session rather than per person: you collect money from a person, but you PRICE a
 * session, and the modal each row links to prices everyone on it in one go. The count of people
 * still to price is what says whether opening a row is one field or ten.
 */
export function UnpricedCard({ unpriced }: { unpriced: UnpricedSummary }) {
  const { t } = useTranslation('admin')

  if (unpriced.count === 0) return null

  return (
    <Card
      title={t('settlements.tab.unpriced.title')}
      icon={CircleHelp}
      aside={
        <span className="text-sm font-semibold text-surface-200 tabular-nums">
          {t('settlements.tab.unpriced.count', { n: unpriced.count })}
        </span>
      }
    >
      {/* Two rules at once, and both would otherwise be guessed: this list disobeys the year
          picker, and it stops at the window — so an older session missing from it is policy,
          not a bug. */}
      <p className="text-xs text-surface-500">
        {t('settlements.tab.unpriced.scope', { days: unpriced.windowDays })}
      </p>
      <div className="overflow-x-auto">
        <ul className="min-w-[28rem] divide-y divide-surface-800">
          {unpriced.sessions.map((session) => (
            <SessionRow
              key={`${session.targetType}:${session.targetId}`}
              targetType={session.targetType}
              targetId={session.targetId}
              date={session.date}
              title={session.title}
              openLabel={t('settlements.tab.unpriced.open', {
                date: format(parseCalendarDate(session.date), 'dd.MM.yyyy'),
              })}
              aside={t('settlements.tab.unpriced.people', { n: session.payerCount })}
            />
          ))}
        </ul>
      </div>
    </Card>
  )
}
