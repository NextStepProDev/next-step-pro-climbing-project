import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, ImageIcon, Trash2, Type } from 'lucide-react'
import clsx from 'clsx'
import type { ContentBlockAdmin } from '../../../types'
import { RichTextEditor } from '../../../components/ui/RichTextEditor'

// ==================== Existing block editor ====================

export function BlockEditor({
  block,
  editState,
  onChange,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  block: ContentBlockAdmin
  editState: { content?: string; caption?: string }
  onChange: (edit: { content?: string; caption?: string }) => void
  isFirst: boolean
  isLast: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation('admin')

  const isModified =
    block.blockType === 'TEXT'
      ? editState.content !== (block.content ?? undefined)
      : editState.caption !== (block.caption ?? undefined)

  return (
    <div className={clsx(
      'border rounded-lg p-4',
      isModified ? 'border-amber-500/50' : 'border-surface-600'
    )}>
      {/* Header bloku */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className={clsx(
            'text-xs px-2 py-0.5 rounded-full',
            block.blockType === 'TEXT' ? 'bg-blue-900/40 text-blue-400' : 'bg-purple-900/40 text-purple-400'
          )}>
            {block.blockType === 'TEXT' ? (
              <><Type className="h-3 w-3 inline mr-1" />{t('courses.blockTypeText')}</>
            ) : (
              <><ImageIcon className="h-3 w-3 inline mr-1" />{t('courses.blockTypeImage')}</>
            )}
          </span>
          {isModified && (
            <span className="text-xs text-amber-400">{t('courses.modified')}</span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onMoveUp}
            disabled={isFirst}
            className="p-1 text-surface-400 hover:text-surface-100 disabled:opacity-30 transition-colors"
            title={t('courses.moveUp')}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            onClick={onMoveDown}
            disabled={isLast}
            className="p-1 text-surface-400 hover:text-surface-100 disabled:opacity-30 transition-colors"
            title={t('courses.moveDown')}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-1 text-surface-400 hover:text-red-400 transition-colors"
            title={t('courses.deleteBlock')}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      {block.blockType === 'TEXT' ? (
        <RichTextEditor
          value={editState.content ?? ''}
          onChange={(v) => onChange({ ...editState, content: v })}
        />
      ) : (
        <div className="space-y-2">
          {block.imageUrl && (
            <img
              src={block.imageUrl}
              alt={editState.caption ?? ''}
              className="max-w-full max-h-80 rounded"
            />
          )}
          <input
            type="text"
            value={editState.caption ?? ''}
            onChange={(e) => onChange({ ...editState, caption: e.target.value })}
            placeholder={t('courses.captionPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
        </div>
      )}
    </div>
  )
}
