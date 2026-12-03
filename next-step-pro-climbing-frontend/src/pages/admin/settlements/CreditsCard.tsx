import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { format } from 'date-fns'
import { ChevronDown, ChevronRight, PiggyBank } from 'lucide-react'
import { useMoney } from '../../../components/admin/useMoney'
import { parseCalendarDate } from '../../../utils/calendarDate'
import { useDateLocale } from '../../../utils/dateFnsLocale'
import type { CreditItem, CreditsSummary } from '../../../types'
import { Card } from './Card'

// ---------- credits ----------

/** One person and every payment of theirs with an unused part. */
interface PayerCredit {
  key: string
  name: string
  isGuest: boolean
  payerId: string
  items: CreditItem[]
  total: number
}

/**
 * People holding money of yours that no charge has used yet — the other half of the ledger.
 *
 * Nobody here owes anything: payments cover the oldest debt first, so credit only exists once all
 * of a person's sessions are paid. It is spent on its own the moment their next session is priced.
 *
 * ⚠️ Neutral, never green or amber. Amber is work to do and this is not work; green means "done"
 * and a credit is not done either. The WORD carries the meaning here, the colour only says whether
 * something is a task.
 *
 * Read-only: each row is the unused part of one payment, named by when it arrived and linked to
 * the session it was typed in at — where it can be deleted if it was a mistake.
 */
export function CreditsCard({ credits }: { credits: CreditsSummary | undefined }) {
  const { t } = useTranslation('admin')
  const money = useMoney()

  // Grouped by payer, same routine as the debt list and on the same key: the server sends flat
  // items so that two lists about the same money have one shape on the wire.
  const groups = useMemo(() => {
    const byPayer = new Map<string, PayerCredit>()
    // ⚠️ Defensive on a field the type says is always there, and here the exposure is worse than
    // on the debt list: `credits` is a WHOLE new top-level field, so a browser holding the new
    // bundle while the previous backend still answers gets `undefined` rather than an empty list —
    // and dereferencing it inside a useMemo is a white screen, not a missing card.
    for (const item of credits?.items ?? []) {
      const key = `${item.payerType}:${item.payerId}`
      const group = byPayer.get(key) ?? {
        key,
        name: item.name,
        isGuest: item.payerType === 'guest',
        payerId: item.payerId,
        items: [],
        total: 0,
      }
      group.items.push(item)
      group.total += item.amount
      byPayer.set(key, group)
    }
    // Server order is biggest credit first — the one worth remembering when pricing the next
    // session. Kept, not recomputed: re-sorting here on a float sum is how the card and the
    // heading start disagreeing about who is top of the list.
    return [...byPayer.values()]
  }, [credits?.items])

  // Same reason as the loop above: an absent field is not a zero, and both have to draw nothing.
  if (!credits || credits.payers === 0) return null

  return (
    <Card
      title={t('settlements.tab.credits.title')}
      icon={PiggyBank}
      aside={
        <span className="text-sm text-surface-200 tabular-nums">
          <span className="font-semibold">{money(credits.total)}</span>
          <span className="text-surface-500">
            {' · '}
            {t('settlements.tab.credits.payers', { count: credits.payers })}
          </span>
        </span>
      }
    >
      <p className="text-xs text-surface-500">{t('settlements.tab.credits.ignoresYear')}</p>
      <ul className="divide-y divide-surface-800">
        {groups.map((group) => (
          <PayerCreditGroup key={group.key} group={group} />
        ))}
      </ul>
    </Card>
  )
}

function PayerCreditGroup({ group }: { group: PayerCredit }) {
  const { t } = useTranslation('admin')
  const money = useMoney()
  const locale = useDateLocale()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  const backHere = location.pathname + location.search

  return (
    <li className="py-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex flex-1 min-w-0 items-center gap-1.5 text-left text-sm text-surface-200 hover:text-surface-100 transition-colors"
        >
          {open ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
          <span className="truncate">{group.name}</span>
          <span className="text-surface-500 shrink-0">
            {group.isGuest && <> · {t('settlements.line.guest')}</>}
            {' · '}
            {t('settlements.tab.credits.payments', { count: group.items.length })}
          </span>
        </button>
        <span className="shrink-0 text-sm font-semibold text-surface-200 tabular-nums">
          {money(group.total)}
        </span>
      </div>

      {open && (
        <ul className="pl-6 space-y-1">
          {group.items.map((item, index) => (
            <li
              // Two payments can share a day and a session, so the position breaks the tie — the
              // list is rebuilt from the server on every change, never reordered in place.
              key={`${item.targetId}:${item.date}:${index}`}
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              {/* When the money arrived — that is what the owner remembers ("the 200 from the 2nd"). */}
              <span className="w-24 shrink-0 text-surface-400 tabular-nums">
                {format(parseCalendarDate(item.date), 'dd.MM.yyyy', { locale })}
              </span>
              {/* Taken from the outstanding list, so not typed in at any session: text, because a
                  link that goes nowhere is worse than no link. */}
              {item.targetId === null || item.targetType === null || item.targetDate === null ? (
                <span className="flex-1 min-w-0 truncate text-surface-300">
                  {t('settlements.tab.credits.noSession')}
                </span>
              ) : (
                <Link
                  to={`/calendar?date=${item.targetDate}&${item.targetType}=${item.targetId}`}
                  state={{ returnTo: backHere }}
                  aria-label={t('settlements.tab.credits.open', {
                    name: item.name,
                    date: format(parseCalendarDate(item.targetDate), 'dd.MM.yyyy'),
                  })}
                  className="flex-1 min-w-0 truncate text-surface-300 hover:text-primary-300 transition-colors"
                >
                  {item.title ?? t(`settlements.tab.credits.untitled.${item.targetType}`)}
                </Link>
              )}
              <span className="shrink-0 text-surface-300 tabular-nums">{money(item.amount)}</span>
            </li>
          ))}
          {/* A guest has no card to open — the session above is the only place their payment can be
              corrected, which is what a guest is: a booking with no continuity behind it. */}
          {!group.isGuest && (
            <li className="pt-1">
              <Link
                to={`/admin/users/${group.payerId}`}
                className="text-xs text-primary-400 hover:text-primary-300 transition-colors"
              >
                {t('settlements.tab.credits.openUser')}
              </Link>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}
