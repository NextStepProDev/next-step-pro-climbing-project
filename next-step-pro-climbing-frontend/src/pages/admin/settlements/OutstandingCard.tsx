import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { format } from 'date-fns'
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { useMoney } from '../../../components/admin/useMoney'
import { adminSettlementsApi } from '../../../api/client'
import { getErrorMessage } from '../../../utils/errors'
import { parseCalendarDate, todayInWarsaw } from '../../../utils/calendarDate'
import { useDateLocale } from '../../../utils/dateFnsLocale'
import { parseAmount } from '../../../utils/money'
import type { OutstandingItem, SettlementOverview } from '../../../types'
import { Card } from './Card'

// ---------- outstanding ----------

/**
 * Debts, oldest first — the useful order for a list of things owed is how long they have been owed.
 *
 * The header states in words that this section ignores the year picker above it. Without that line
 * a section that disobeys its own filter is indistinguishable from a filter that does not work.
 */
export function OutstandingCard({ overview }: { overview: SettlementOverview }) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const { outstanding } = overview

  // Grouped by payer, because that is how the money arrives: one person settles a month at a time,
  // and their four debts scattered among everybody else's by date cannot be acted on as one.
  //
  // No credit to net against any more: payments cover the oldest debt first on the server, so
  // nobody on this list is also holding money of yours, and every figure here is already net.
  const groups = useMemo(() => {
    const byPayer = new Map<string, PayerDebt>()
    for (const item of outstanding.items) {
      const key = `${item.payerType}:${item.payerId}`
      const group = byPayer.get(key) ?? { key, name: item.name, items: [], total: 0 }
      group.items.push(item)
      group.total += item.amount
      byPayer.set(key, group)
    }
    // Oldest debt first, same order as the flat list had — a backlog reads in the order it grew.
    return [...byPayer.values()]
  }, [outstanding.items])

  return (
    <Card
      title={t('settlements.tab.outstanding.title')}
      icon={AlertTriangle}
      aside={
        outstanding.count > 0 ? (
          <span className="text-sm text-surface-200 tabular-nums">
            <span className="font-semibold text-amber-500">{money(outstanding.total)}</span>
            <span className="text-surface-500">
              {' · '}
              {t('settlements.tab.outstanding.count', { count: outstanding.count })}
              {outstanding.oldest && (
                <>
                  {' · '}
                  {t('settlements.tab.outstanding.oldest', {
                    date: format(parseCalendarDate(outstanding.oldest), 'dd.MM.yyyy'),
                  })}
                </>
              )}
            </span>
          </span>
        ) : undefined
      }
    >
      {outstanding.count === 0 ? (
        <p className="text-sm text-surface-400">{t('settlements.tab.outstanding.none')}</p>
      ) : (
        <>
          <p className="text-xs text-surface-500">{t('settlements.tab.outstanding.ignoresYear')}</p>
          <ul className="divide-y divide-surface-800">
            {groups.map((group) => (
              <PayerDebtGroup key={group.key} group={group} />
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}

/** One payer's debts. */
interface PayerDebt {
  key: string
  name: string
  items: OutstandingItem[]
  total: number
}

/**
 * One person and everything they owe.
 *
 * ⚠️ The payment date defaults to TODAY here, not to the session's own day as the modal does — and
 * the difference is the point. In the modal money is usually handed over at that session. Here one
 * transfer covered a month of them, so the only date true of it is the day it arrived.
 *
 * The button records ONE payment for the person, with no session attached. Which debts it covers
 * is the server's split, oldest first — the same one the modal shows — so there is nothing to
 * choose here and nothing that can disagree with the modal afterwards.
 */
function PayerDebtGroup({ group }: { group: PayerDebt }) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const locale = useDateLocale()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [paidOn, setPaidOn] = useState(() => todayInWarsaw())
  // What actually changed hands, defaulting to what is owed — the common case is one click, and the
  // field is there for the times a note is bigger or smaller than the bill.
  //
  // ⚠️ `toFixed(2)`, never `String()`. The total is accumulated with `+=` over floats, so about
  // three groups in ten land on something like `671.1600000000001` — while the heading right beside
  // this field renders the same number as `671,16 zł` through `Intl`. A money screen that disagrees
  // with itself by eleven decimal places is not one anybody should have to trust.
  const [received, setReceived] = useState(() => group.total.toFixed(2))
  // ⚠️ Follows the debt when it changes. The row outlives a partial payment (same payer, same key),
  // and the field kept whatever was typed: 60 paid on 100 left "60" offered against the 40 still
  // owed, so a second click quietly turned 20 into an overpayment. Render-phase reset, like Modal.
  const [shownTotal, setShownTotal] = useState(group.total)
  if (group.total !== shownTotal) {
    setShownTotal(group.total)
    setReceived(group.total.toFixed(2))
  }
  // `parseAmount` with the settlement ceiling, NOT the payout one: a payment is capped like a
  // charge. The higher transfer ceiling would leave the button live on an amount the server refuses.
  const receivedAmount = parseAmount(received)

  const first = group.items[0]
  const backHere = location.pathname + location.search

  const settleAll = useMutation({
    mutationFn: () =>
      adminSettlementsApi.addPayment(first.payerType, first.payerId, receivedAmount ?? 0, paidOn, null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'settlements'] }),
  })

  return (
    <li className="py-2 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex flex-1 min-w-0 items-center gap-1.5 text-left text-sm text-surface-200 hover:text-surface-100 transition-colors"
        >
          {open ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
          <span className="truncate">{group.name}</span>
          <span className="text-surface-500 shrink-0">
            · {t('settlements.tab.outstanding.sessions', { count: group.items.length })}
          </span>
        </button>
        <div className="shrink-0 text-right tabular-nums">
          <div className="text-sm font-semibold text-amber-500">{money(group.total)}</div>
        </div>
      </div>

      {/* The controls get their own row. Sharing one wrapping row with the name and the figure put a
          native iOS date field beside them, and Safari draws that control wider than the box it is
          given — so it painted over the amount. `min-w-0` + a fixed width + `appearance-none` is
          what makes WebKit keep it inside its box. */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          inputMode="decimal"
          value={received}
          onChange={(e) => setReceived(e.target.value)}
          aria-label={t('settlements.tab.outstanding.receivedLabel', { name: group.name })}
          className="w-24 bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
        />
        <DateInput
          value={paidOn}
          onChange={setPaidOn}
          aria-label={t('settlements.tab.outstanding.paidOnLabel', { name: group.name })}
          className="w-36 min-w-0 appearance-none bg-surface-800 border border-surface-600 rounded px-2 py-1 text-sm text-surface-100 focus:outline-none focus:border-primary-500"
        />
        {/* The label names the money that ARRIVES, read from the field — it used to name the gross
            debt, so "Settle all — 100 zł" sat over a field holding 10. Zero is not a payment. */}
        <Button
          size="sm"
          variant="primary"
          loading={settleAll.isPending}
          disabled={paidOn === '' || receivedAmount === null || receivedAmount <= 0}
          onClick={() => settleAll.mutate()}
        >
          {t('settlements.tab.outstanding.settleAll', { amount: money(receivedAmount ?? 0) })}
        </Button>
      </div>

      {open && (
        <ul className="pl-6 space-y-1">
          {group.items.map((item) => (
            <li
              // ⚠️ The date belongs in the key. A standing fee has no calendar entry, so it
              // travels with a null targetId, and one person can hold several of them —
              // target alone collapses every month onto "month:null", and duplicate keys
              // among siblings let React reuse the wrong node on the next render.
              key={`${item.targetType}:${item.targetId}:${item.date}`}
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="w-24 shrink-0 text-surface-400 tabular-nums">
                {format(parseCalendarDate(item.date), 'dd.MM.yyyy', { locale })}
              </span>
              {/* A standing fee has no calendar entry behind it, so it is text — a link that goes
                  nowhere is worse than no link. */}
              {item.targetId === null ? (
                <span className="flex-1 min-w-0 truncate text-surface-300">
                  {t('settlements.tab.outstanding.untitled.month')}
                </span>
              ) : (
                <Link
                  to={`/calendar?date=${item.date}&${item.targetType}=${item.targetId}`}
                  state={{ returnTo: backHere }}
                  aria-label={t('settlements.tab.outstanding.open', {
                    name: item.name,
                    date: format(parseCalendarDate(item.date), 'dd.MM.yyyy'),
                  })}
                  className="flex-1 min-w-0 truncate text-surface-300 hover:text-primary-300 transition-colors"
                >
                  {item.title ?? t(`settlements.tab.outstanding.untitled.${item.targetType}`)}
                </Link>
              )}
              <span className="shrink-0 text-amber-500 tabular-nums">{money(item.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      {settleAll.isError && (
        <p className="text-sm text-rose-400/80">{getErrorMessage(settleAll.error)}</p>
      )}
    </li>
  )
}
