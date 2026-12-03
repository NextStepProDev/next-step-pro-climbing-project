import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { format } from 'date-fns'
import { parseCalendarDate } from '../../../utils/calendarDate'
import { useDateLocale } from '../../../utils/dateFnsLocale'
import type { SettlementTarget } from '../../../types'

// ---------- work queues ----------

/**
 * One row of either work queue: a date, a link into the session, and whatever the queue counts.
 *
 * Shared because the two lists differ in what is missing, not in how a row behaves — and the link
 * is the part worth writing once, since a wrong `targetType` in it opens the wrong modal and only
 * says so when somebody presses it.
 */
export function SessionRow({
  targetType,
  targetId,
  date,
  title,
  openLabel,
  aside,
}: {
  targetType: SettlementTarget
  targetId: string
  date: string
  title: string | null
  openLabel: string
  aside?: string
}) {
  const { t } = useTranslation('admin')
  const locale = useDateLocale()
  const location = useLocation()

  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-24 shrink-0 text-xs text-surface-400 tabular-nums">
        {format(parseCalendarDate(date), 'dd.MM.yyyy', { locale })}
      </span>
      <Link
        to={`/calendar?date=${date}&${targetType}=${targetId}`}
        state={{ returnTo: location.pathname + location.search }}
        aria-label={openLabel}
        className="flex-1 min-w-0 text-sm text-surface-300 truncate hover:text-primary-300 transition-colors"
      >
        {title ?? t(`settlements.tab.outstanding.untitled.${targetType}`)}
      </Link>
      {aside && (
        <span className="shrink-0 text-xs text-surface-500 tabular-nums">{aside}</span>
      )}
    </li>
  )
}
