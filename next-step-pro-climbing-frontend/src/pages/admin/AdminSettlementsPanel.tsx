import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { adminSettlementsApi } from '../../api/client'
import { ExportButton } from './settlements/ExportButton'
import { UnassignedCard } from './settlements/UnassignedCard'
import { UnpricedCard } from './settlements/UnpricedCard'
import { OutstandingCard } from './settlements/OutstandingCard'
import { CreditsCard } from './settlements/CreditsCard'
import { RevenueCard } from './settlements/RevenueCard'
import { PayoutsCard } from './settlements/PayoutsCard'
import { SourceManager } from './settlements/SourceManager'
import { PeopleCard } from './settlements/PeopleCard'

/**
 * The Settlements tab: what is owed, what came in, and from whom.
 *
 * Everything is drawn from one server response, the same discipline as the user-base statistics:
 * the figures share denominators, and recomputing any of them here would put two counts from two
 * moments on one screen.
 *
 * Two axes, and the screen NAMES them — revenue is counted on the payment date, debt on the
 * session's own date, because an unpaid row has no payment date to be counted on. In practice they
 * agree, since the default payment date is the session date; they part only when the admin
 * overrides it, and then neither figure is lying.
 *
 * Charts are plain divs, like the user statistics and the training ones: a handful of bars is not
 * worth a charting dependency.
 */
export function AdminSettlementsPanel() {
  const { t } = useTranslation('admin')
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  // No parameter = the newest year holding data, decided by the server. An empty January of a new
  // year looks exactly like lost history, so "current year" is the wrong default.
  const year = searchParams.get('year') ?? undefined

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'settlements', 'overview', year ?? 'default'],
    queryFn: () => adminSettlementsApi.getOverview(year),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })

  const selectYear = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'default') params.delete('year')
    else params.set('year', next)
    setSearchParams(params, { replace: true })
  }

  if (isLoading) return <div className="py-16 flex justify-center"><LoadingSpinner /></div>
  if (isError || !data) return <QueryError error={error} onRetry={() => refetch()} />

  // Every source of content, not just settlements: a tab used only for bulk work has no settlement
  // years and no debts, and would otherwise announce itself as empty over a full payouts table.
  const nothingAtAll =
    data.years.length === 0 && data.outstanding.count === 0 && data.unpriced.count === 0
    && data.unassigned.count === 0
    && data.payouts.periods.length === 0 && data.payouts.sources.length === 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-surface-100">{t('settlements.tab.title')}</h2>
        {data.years.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-surface-400">
            {t('settlements.tab.year')}
            <select
              value={data.year === null ? 'all' : String(data.year)}
              onChange={(e) => selectYear(e.target.value)}
              className="bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
            >
              {data.years.map((available) => (
                <option key={available} value={available}>{available}</option>
              ))}
              <option value="all">{t('settlements.tab.allYears')}</option>
            </select>
          </label>
        )}
      </div>

      {!nothingAtAll && <ExportButton year={data.year} />}

      {nothingAtAll ? (
        <div className="bg-surface-900 rounded-xl border border-surface-800 p-8 space-y-4 text-center text-surface-400">
          <p>{t('settlements.tab.empty')}</p>
          <p className="text-xs text-surface-500">{t('settlements.tab.payouts.setupHint')}</p>
          <div className="flex justify-center">
            <SourceManager sources={data.payouts.sources} onChanged={refresh} />
          </div>
        </div>
      ) : (
        <>
          {/* First, because it is the furthest out of reach: a session nobody priced is at least
              known to the pricing queue through the people on it, while one with nobody on it is
              not visible to any other screen in the app. */}
          <UnassignedCard unassigned={data.unassigned} />
          {/* Then the half that cannot ask for itself either: an unpaid amount at least exists as
              a debt, a session nobody priced is invisible everywhere else. */}
          <UnpricedCard unpriced={data.unpriced} />
          <OutstandingCard overview={data} />
          <CreditsCard credits={data.credits} />
          <RevenueCard overview={data} />
          <PayoutsCard payouts={data.payouts} />
          <PeopleCard people={data.people} />
        </>
      )}
    </div>
  )
}
