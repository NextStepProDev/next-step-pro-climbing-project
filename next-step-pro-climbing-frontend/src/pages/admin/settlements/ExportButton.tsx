import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import { Download } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { adminSettlementsApi } from '../../../api/client'
import { parseCalendarDate, todayInWarsaw } from '../../../utils/calendarDate'
import { useDateLocale } from '../../../utils/dateFnsLocale'

/**
 * Pulls the year's line items and writes a spreadsheet.
 *
 * The rows are fetched on click rather than carried by the overview: the tab renders four cards
 * from aggregates, and making that read haul a year of lines would charge every visit for the one
 * time in January somebody exports.
 */
export function ExportButton({ year }: { year: number | null }) {
  const { t } = useTranslation('admin')
  const locale = useDateLocale()

  const run = useMutation({
    mutationFn: async () => {
      const [{ exportSettlements }, { lines: rows, payments }] = await Promise.all([
        // Two levels of laziness, like the logbook export: the module, and the library inside it.
        import('../settlementExport'),
        adminSettlementsApi.getExportRows(
          year === null ? 'all' : String(year),
          t('settlements.tab.export.kindClient'),
          t('settlements.tab.export.kindPayout'),
        ),
      ])
      await exportSettlements({
        rows,
        payments,
        year,
        labels: {
          summary: t('settlements.tab.export.summary', {
            year: year === null ? t('settlements.tab.allYears') : year,
            generated: format(parseCalendarDate(todayInWarsaw()), 'dd.MM.yyyy', { locale }),
            count: rows.length,
          }),
          columns: [
            t('settlements.tab.export.colKind'),
            t('settlements.tab.export.colDate'),
            t('settlements.tab.export.colTitle'),
            t('settlements.tab.export.colPayer'),
            t('settlements.tab.export.colAmount'),
            t('settlements.tab.export.colPaid'),
            t('settlements.tab.export.colSettledOn'),
          ],
          unpaid: t('settlements.tab.export.unpaid'),
          chargesSheet: t('settlements.tab.export.chargesSheet'),
          paymentsSheet: t('settlements.tab.export.paymentsSheet'),
          paymentColumns: [
            t('settlements.tab.export.colReceivedOn'),
            t('settlements.tab.export.colPayer'),
            t('settlements.tab.export.colPaymentAmount'),
            t('settlements.tab.export.colEnteredAt'),
          ],
        },
      })
    },
  })

  return (
    <div className="flex justify-end">
      <Button size="sm" variant="ghost" loading={run.isPending} onClick={() => run.mutate()}>
        <Download className="w-3.5 h-3.5 mr-1" />
        {t('settlements.tab.export.action')}
      </Button>
    </div>
  )
}
