import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Building2 } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { PayoutPeriodRow } from '../../../components/admin/PayoutPeriodRow'
import { useMoney } from '../../../components/admin/useMoney'
import { adminSettlementsApi } from '../../../api/client'
import { getErrorMessage } from '../../../utils/errors'
import { MAX_PAYOUT_AMOUNT, parseAmount } from '../../../utils/money'
import type { PayoutSource, PayoutsSummary } from '../../../types'
import { Card } from './Card'
import { SourceManager } from './SourceManager'

// ---------- bulk payouts ----------

/**
 * Work somebody else settles for a whole month at once.
 *
 * The table lists the union of both sides on purpose: a month with sessions and no transfer is the
 * invoice nobody has paid, and a transfer with no marked sessions says the calendar was not filled
 * in. Only when both halves are there is a rate shown — that figure is why this exists at all.
 */
export function PayoutsCard({ payouts }: { payouts: PayoutsSummary }) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)

  const active = payouts.sources.filter((source) => !source.archived)
  const awaiting = payouts.periods.filter((period) => period.status === 'AWAITING').length
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] })

  /**
   * ⚠️ This used to `return null`, and that hid the ONLY way to add a first contractor: the
   * manager that creates them lives inside this card. So the card disappeared exactly when it was
   * needed, and bulk payouts could not be started at all.
   *
   * The whole-tab empty state has a second copy of the manager, which is why this looked fixed.
   * It is not: that state requires the tab to be empty of *everything* — no settlement years, no
   * debts, nothing awaiting pricing — so it only ever helped a brand-new install. Anybody already
   * pricing sessions per participant (which is everybody using this) stayed locked out.
   *
   * Empty now means "introduce yourself once", not "hide". No table, no axis note — there is no
   * data for either; just the sentence explaining what this is for and the way in.
   */
  if (payouts.sources.length === 0 && payouts.periods.length === 0) {
    return (
      <Card title={t('settlements.tab.payouts.title')} icon={Building2}>
        <p className="text-xs text-surface-500">{t('settlements.tab.payouts.setupHint')}</p>
        <SourceManager sources={payouts.sources} onChanged={refresh} />
      </Card>
    )
  }

  return (
    <Card
      title={t('settlements.tab.payouts.title')}
      icon={Building2}
      aside={
        payouts.total > 0 ? (
          <span className="text-sm text-surface-200 tabular-nums">{money(payouts.total)}</span>
        ) : undefined
      }
    >
      <p className="text-xs text-surface-500">{t('settlements.tab.payouts.axis')}</p>

      {/* The one figure worth chasing, said once above the table rather than left for the reader to
          count amber rows. Counts only the rows shown, so it follows the year filter like them. */}
      {awaiting > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-amber-500">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {t('settlements.tab.payouts.awaitingCount', { count: awaiting })}
        </p>
      )}

      {payouts.periods.length > 0 && (
        <div className="relative overflow-x-auto">
          <table className="min-w-[40rem] w-full text-sm">
            <thead>
              <tr className="text-xs text-surface-500 text-left">
                <th className="py-1 font-normal">{t('settlements.tab.payouts.payer')}</th>
                <th className="py-1 font-normal">{t('settlements.tab.payouts.period')}</th>
                <th className="py-1 font-normal text-right">{t('settlements.tab.payouts.sessions')}</th>
                <th className="py-1 font-normal text-right">{t('settlements.tab.payouts.hours')}</th>
                <th className="py-1 pl-3 font-normal">{t('settlements.tab.payouts.statusHeader')}</th>
                <th className="py-1 font-normal text-right">{t('settlements.tab.payouts.amount')}</th>
                <th className="py-1 font-normal text-right">{t('settlements.tab.payouts.rate')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-800">
              {payouts.periods.map((period) => (
                <PayoutPeriodRow key={`${period.sourceId}:${period.month}`} period={period} onChanged={refresh} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding ? (
        <PayoutForm
          sources={active}
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            refresh()
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)} disabled={active.length === 0}>
            {t('settlements.tab.payouts.add')}
          </Button>
          <SourceManager sources={payouts.sources} onChanged={refresh} />
        </div>
      )}
    </Card>
  )
}

/** Two dates because they answer different questions — what the money is for, and when it landed. */
function PayoutForm({
  sources,
  onCancel,
  onSaved,
}: {
  sources: PayoutSource[]
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation('admin')
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '')
  const [periodMonth, setPeriodMonth] = useState('')
  const [amount, setAmount] = useState('')
  const [receivedOn, setReceivedOn] = useState('')

  const parsed = parseAmount(amount, MAX_PAYOUT_AMOUNT)
  const ready = sourceId !== '' && periodMonth !== '' && receivedOn !== '' && parsed !== null

  const create = useMutation({
    mutationFn: () =>
      adminSettlementsApi.createPayout(sourceId, periodMonth, parsed as number, receivedOn),
    onSuccess: onSaved,
  })

  return (
    <div className="space-y-2 rounded-lg border border-surface-800 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-surface-400">
          {t('settlements.tab.payouts.payer')}
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
          >
            {sources.map((source) => (
              <option key={source.id} value={source.id}>{source.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-surface-400">
          {/* Any day of it: the server snaps to the first, so this is a month picker without
              needing input[type=month], which desktop Safari does not implement. */}
          {t('settlements.tab.payouts.periodField')}
          <DateInput
            value={periodMonth}
            onChange={setPeriodMonth}
            className="bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-surface-400">
          {t('settlements.tab.payouts.amountField')}
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-28 bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-surface-400">
          {t('settlements.tab.payouts.receivedField')}
          <DateInput
            value={receivedOn}
            onChange={setReceivedOn}
            className="bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </label>
      </div>
      {create.isError && (
        <p className="text-sm text-rose-400/80">{getErrorMessage(create.error)}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t('settlements.section.cancel')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={!ready}
          loading={create.isPending}
          onClick={() => create.mutate()}
        >
          {t('settlements.actions.save')}
        </Button>
      </div>
    </div>
  )
}
