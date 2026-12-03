import { useTranslation } from 'react-i18next'
import { ImageIcon, Trash2, Type } from 'lucide-react'
import clsx from 'clsx'
import { RichTextEditor } from '../../../components/ui/RichTextEditor'
import type { PendingBlock } from './courseDraft'

// ==================== Pending new block preview ====================

export function PendingBlockItem({
  block,
  onChange,
  onDelete,
}: {
  block: PendingBlock
  onChange: (updated: Partial<PendingBlock>) => void
  onDelete: () => void
}) {
  const { t } = useTranslation('admin')

  return (
    <div className="border border-primary-500/40 rounded-lg p-4 bg-primary-950/10">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className={clsx(
            'text-xs px-2 py-0.5 rounded-full',
            block.type === 'TEXT' ? 'bg-blue-900/40 text-blue-400' : 'bg-purple-900/40 text-purple-400'
          )}>
            {block.type === 'TEXT' ? (
              <><Type className="h-3 w-3 inline mr-1" />{t('courses.blockTypeText')}</>
            ) : (
              <><ImageIcon className="h-3 w-3 inline mr-1" />{t('courses.blockTypeImage')}</>
            )}
          </span>
          <span className="text-xs text-primary-400">{t('courses.pendingBadge')}</span>
        </div>
        <button
          onClick={onDelete}
          className="p-1 text-surface-400 hover:text-red-400 transition-colors"
          title={t('courses.deleteBlock')}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {block.type === 'TEXT' ? (
        <RichTextEditor
          value={block.content}
          onChange={(v) => onChange({ content: v })}
        />
      ) : (
        <div className="space-y-2">
          {(block.imageUrl ?? block.preview) && (
            <img
              src={block.imageUrl ?? block.preview}
              alt={block.caption}
              className="max-w-full max-h-80 rounded border border-surface-600"
            />
          )}
          <input
            type="text"
            value={block.caption}
            onChange={(e) => onChange({ caption: e.target.value })}
            placeholder={t('courses.captionPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
        </div>
      )}
    </div>
  )
}
