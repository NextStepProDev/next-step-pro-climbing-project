import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { Users } from 'lucide-react'
import { useMoney } from '../../../components/admin/useMoney'
import { parseCalendarDate } from '../../../utils/calendarDate'
import type { PersonRevenue } from '../../../types'
import { Card } from './Card'

// ---------- people ----------

export function PeopleCard({ people }: { people: PersonRevenue[] }) {
  const { t } = useTranslation('admin')
  const money = useMoney()

  if (people.length === 0) return null

  return (
    <Card title={t('settlements.tab.people.title')} icon={Users}>
      {/* The card above deliberately ignores the year picker and this one obeys it, so a debt from
          an earlier year shows there and not here. Unexplained, that reads as one of them lying. */}
      <p className="text-xs text-surface-500">{t('settlements.tab.people.scope')}</p>
      {/* relative: an sr-only cell inside a wide scroller resolves against the DOCUMENT without a
          positioned ancestor, and pushes the whole page sideways on a phone. */}
      <div className="relative overflow-x-auto">
        <table className="min-w-[34rem] w-full text-sm">
          <thead>
            <tr className="text-xs text-surface-500 text-left">
              <th className="py-1 font-normal">{t('settlements.tab.people.person')}</th>
              <th className="py-1 font-normal text-right">{t('settlements.tab.people.count')}</th>
              <th className="py-1 font-normal text-right">{t('settlements.tab.people.paid')}</th>
              <th className="py-1 font-normal text-right">{t('settlements.tab.people.owed')}</th>
              <th className="py-1 font-normal text-right">{t('settlements.tab.people.last')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-800">
            {people.map((person) => (
              <tr key={`${person.payerType}:${person.userId ?? person.name}`}>
                <td className="py-2 text-surface-200">
                  {/* A guest has no account, so there is no card to link to — the null userId IS
                      that signal, rather than a separate flag to keep in step. */}
                  {person.userId ? (
                    <Link
                      to={`/admin/users/${person.userId}`}
                      className="text-primary-400 hover:text-primary-300 transition-colors"
                    >
                      {person.name}
                    </Link>
                  ) : (
                    <>
                      {person.name}
                      <span className="text-surface-500"> · {t('settlements.line.guest')}</span>
                    </>
                  )}
                </td>
                <td className="py-2 text-right text-surface-400 tabular-nums">{person.paymentCount}</td>
                <td className="py-2 text-right text-surface-200 tabular-nums">
                  {person.paid > 0 ? money(person.paid) : '—'}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {person.outstanding > 0 ? (
                    <span className="text-amber-500">{money(person.outstanding)}</span>
                  ) : (
                    <span className="text-surface-500">—</span>
                  )}
                </td>
                <td className="py-2 text-right text-surface-400 tabular-nums">
                  {person.lastPayment
                    ? format(parseCalendarDate(person.lastPayment), 'dd.MM.yyyy')
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
