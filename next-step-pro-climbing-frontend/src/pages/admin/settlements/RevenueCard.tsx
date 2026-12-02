import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { TrendingUp } from 'lucide-react'
import { STATS_FILL } from '../../../components/admin/userstats/statsPalette'
import { useMoney } from '../../../components/admin/useMoney'
import { parseCalendarDate } from '../../../utils/calendarDate'
import { useDateLocale } from '../../../utils/dateFnsLocale'
import type { MonthlyRevenue, SettlementOverview } from '../../../types'
import { Card } from './Card'

// ---------- revenue ----------

export function RevenueCard({ overview }: { overview: SettlementOverview }) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const { revenue } = overview

  const tiles: { key: string; value: number }[] = [
    { key: 'total', value: revenue.total },
    ...(revenue.monthlyAverage !== null ? [{ key: 'average', value: revenue.monthlyAverage }] : []),
  ]

  // Only when there is something to compare against: a year with no predecessor would otherwise
  // read as "-100%", which says the business collapsed rather than that it had not started.
  const comparable = revenue.previousMonths.length > 0 && revenue.previousTotal > 0
  const change = comparable
    ? Math.round(((revenue.total - revenue.previousTotal) / revenue.previousTotal) * 100)
    : null

  return (
    <Card
      title={t('settlements.tab.revenue.title')}
      icon={TrendingUp}
      aside={<span className="text-xs text-surface-500">{t('settlements.tab.revenue.axis')}</span>}
    >
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <div key={tile.key} className="bg-surface-800/50 rounded-lg p-3">
            <div className="text-xl font-bold text-surface-100 tabular-nums">{money(tile.value)}</div>
            <div className="text-xs text-surface-400">{t(`settlements.tab.revenue.${tile.key}`)}</div>
          </div>
        ))}
      </div>

      {change !== null && (
        <p className="text-xs text-surface-400">
          {/* Against the SAME months a year earlier, never against last month: climbing is
              seasonal, so a month-over-month arrow is a confident wrong reading. */}
          <span className={change >= 0 ? 'text-green-400' : 'text-amber-500'}>
            {change >= 0 ? '▲' : '▼'} {Math.abs(change)}%
          </span>{' '}
          {t('settlements.tab.revenue.vsLastYear', {
            previous: money(revenue.previousTotal),
          })}
        </p>
      )}

      <RevenueChart months={revenue.months} previousMonths={revenue.previousMonths} />

      {/* ⚠️ ALL FIVE sources, and one row each rather than one stacked bar.
          Two reasons. The split is read against the headline total, so a source left out is an
          unexplained gap in it — bulk transfers were computed and never drawn, and a retainer was
          counted as slot income, which claims session earnings for a client whose sessions are
          deliberately unpriced. The fifth, credit, is money that arrived ahead of the work it pays
          for — it is revenue by date and has no session to be filed under yet. And five categories
          would need five fills that hold up in BOTH themes, which the three-fill semantic palette
          does not have and must not be guessed at (see statsPalette). A row per source carries
          identity in the label, so colour is left saying only "money in". */}
      {revenue.total > 0 && (
        <div className="space-y-1.5">
          {([
            ['fromSlots', revenue.fromSlots],
            ['fromEvents', revenue.fromEvents],
            ['fromSubscriptions', revenue.fromSubscriptions],
            ['fromPayouts', revenue.fromPayouts],
            // `?? 0`: during a deploy the new bundle can meet the previous backend for a few
            // seconds, and the row would otherwise render NaN.
            ['fromCredit', revenue.fromCredit ?? 0],
          ] as const)
            .filter(([, value]) => value > 0)
            .map(([key, value]) => (
              <div key={key} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0 truncate text-surface-400">
                  {t(`settlements.tab.revenue.${key}`)}
                </span>
                <span className="flex-1 h-2 rounded-full bg-surface-800 overflow-hidden">
                  <span
                    className={`block h-full ${STATS_FILL.done}`}
                    style={{ width: `${(100 * value) / revenue.total}%` }}
                  />
                </span>
                <span className="w-24 shrink-0 text-right text-surface-200 tabular-nums">
                  {money(value)}
                </span>
              </div>
            ))}
        </div>
      )}
    </Card>
  )
}

/**
 * Twelve buckets, always.
 *
 * Empty months are drawn as a baseline tick rather than left out: a missing column reads as missing
 * data, a flat tick reads as a month when nothing came in — which is the fact.
 */
function RevenueChart({
  months,
  previousMonths,
}: {
  months: MonthlyRevenue[]
  previousMonths: MonthlyRevenue[]
}) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const locale = useDateLocale()
  // Both years share one scale, or the comparison bar would lie about its own height.
  const max = Math.max(
    1,
    ...months.map((bucket) => bucket.amount),
    ...previousMonths.map((bucket) => bucket.amount),
  )

  return (
    <>
      <div className="flex items-end gap-1 h-32">
        {months.map((bucket, index) => {
          const month = parseCalendarDate(bucket.month)
          const previous = previousMonths[index]
          return (
            <div
              key={bucket.month}
              className="group relative flex-1 h-full flex flex-col justify-end"
              role="img"
              aria-label={`${format(month, 'LLLL yyyy', { locale })}: ${money(bucket.amount)}`}
            >
              <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block z-10 px-2 py-1 rounded-md bg-surface-800 border border-surface-700 text-xs text-surface-200 whitespace-nowrap shadow-lg">
                <span className="font-medium">{format(month, 'LLLL yyyy', { locale })}</span>
                {' · '}
                {money(bucket.amount)}
                {previous !== undefined && (
                  <span className="text-surface-400">
                    {' · '}
                    {t('settlements.tab.revenue.lastYearTooltip', { amount: money(previous.amount) })}
                  </span>
                )}
              </div>
              {/* Last year as a faint ghost behind this one: a second full bar would double the
                  chart's density for a number that is context, not the subject. */}
              {previous !== undefined && previous.amount > 0 && (
                <div
                  className="absolute inset-x-0 bottom-0 rounded-t bg-surface-700"
                  style={{ height: `${(previous.amount / max) * 100}%` }}
                />
              )}
              {bucket.amount > 0 ? (
                <div
                  className={`relative rounded-t ${STATS_FILL.done}`}
                  style={{ height: `${(bucket.amount / max) * 100}%` }}
                />
              ) : (
                <div className="relative h-0.5 rounded-full bg-surface-800" />
              )}
            </div>
          )
        })}
      </div>
      <div className="flex gap-1">
        {months.map((bucket) => (
          <div key={bucket.month} className="flex-1 text-center text-[10px] text-surface-500">
            {format(parseCalendarDate(bucket.month), 'LLL', { locale })}
          </div>
        ))}
      </div>
    </>
  )
}
