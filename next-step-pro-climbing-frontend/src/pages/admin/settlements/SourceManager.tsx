import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui/Button'
import { adminSettlementsApi } from '../../../api/client'
import { getErrorMessage } from '../../../utils/errors'
import type { PayoutSource } from '../../../types'

/**
 * Adding, renaming, archiving and restoring payers, inline — a separate admin screen for a list of
 * three names would cost more navigation than it saves.
 *
 * Archived ones stay listed and restorable. Archiving is otherwise a one-way door, and the only way
 * back would be creating a namesake, which orphans the history under the old row.
 */
export function SourceManager({ sources, onChanged }: { sources: PayoutSource[]; onChanged: () => void }) {
  const { t } = useTranslation('admin')
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const create = useMutation({
    mutationFn: () => adminSettlementsApi.createSource(name.trim()),
    onSuccess: () => {
      setName('')
      onChanged()
    },
  })
  const rename = useMutation({
    mutationFn: (sourceId: string) => adminSettlementsApi.renameSource(sourceId, draft.trim()),
    onSuccess: () => {
      setEditing(null)
      onChanged()
    },
  })
  const setArchived = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      adminSettlementsApi.setSourceArchived(id, archived),
    onSuccess: onChanged,
  })

  return (
    <div className="flex flex-wrap items-center gap-2">
      {sources.map((source) =>
        editing === source.id ? (
          <span key={source.id} className="inline-flex items-center gap-1">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={t('settlements.tab.payouts.rename', { name: source.name })}
              className="w-40 bg-surface-800 border border-surface-600 rounded px-2 py-1 text-xs text-surface-100 focus:outline-none focus:border-primary-500"
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={draft.trim() === ''}
              loading={rename.isPending}
              onClick={() => rename.mutate(source.id)}
            >
              {t('settlements.actions.save')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
              {t('settlements.section.cancel')}
            </Button>
          </span>
        ) : (
          <span
            key={source.id}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
              source.archived
                ? 'border-surface-800 text-surface-500'
                : 'border-surface-700 text-surface-300'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setEditing(source.id)
                setDraft(source.name)
              }}
              className="hover:text-primary-300 transition-colors"
            >
              {source.name}
            </button>
            <button
              type="button"
              onClick={() => setArchived.mutate({ id: source.id, archived: !source.archived })}
              aria-label={t(
                source.archived
                  ? 'settlements.tab.payouts.restore'
                  : 'settlements.tab.payouts.archive',
                { name: source.name },
              )}
              className="text-surface-500 hover:text-rose-400 transition-colors"
            >
              {source.archived ? '↩' : '×'}
            </button>
          </span>
        ),
      )}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t('settlements.tab.payouts.newPayer')}
        aria-label={t('settlements.tab.payouts.newPayer')}
        className="w-40 bg-surface-800 border border-surface-600 rounded px-2 py-1 text-xs text-surface-100 focus:outline-none focus:border-primary-500"
      />
      <Button
        size="sm"
        variant="ghost"
        disabled={name.trim() === ''}
        loading={create.isPending}
        onClick={() => create.mutate()}
      >
        {t('settlements.tab.payouts.addPayer')}
      </Button>
      {(create.isError || rename.isError) && (
        <span className="text-xs text-rose-400/80">
          {getErrorMessage(create.error ?? rename.error)}
        </span>
      )}
    </div>
  )
}
