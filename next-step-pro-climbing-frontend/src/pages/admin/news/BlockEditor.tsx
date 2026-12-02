import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import type { ContentBlockAdmin } from '../../../types'
import { RichTextEditor } from '../../../components/ui/RichTextEditor'
import { type BlockEdit, blockEditChanged } from './articleDraft'
import { BlockTypeBadge } from './BlockTypeBadge'
import { GalleryBlockFields } from './GalleryBlockFields'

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
  onPickAlbum,
}: {
  block: ContentBlockAdmin
  editState: BlockEdit
  onChange: (edit: BlockEdit) => void
  isFirst: boolean
  isLast: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
  onPickAlbum: () => void
}) {
  const { t } = useTranslation('admin')

  const isModified = blockEditChanged(block, editState)

  return (
    <div className={clsx(
      'border rounded-lg p-4',
      isModified ? 'border-amber-500/50' : 'border-surface-600'
    )}>
      {/* Block header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <BlockTypeBadge type={block.blockType} />
          {isModified && (
            <span className="text-xs text-amber-400">{t('news.modified')}</span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onMoveUp}
            disabled={isFirst}
            className="p-1 text-surface-400 hover:text-surface-100 disabled:opacity-30 transition-colors"
            title={t('news.moveUp')}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            onClick={onMoveDown}
            disabled={isLast}
            className="p-1 text-surface-400 hover:text-surface-100 disabled:opacity-30 transition-colors"
            title={t('news.moveDown')}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-1 text-surface-400 hover:text-red-400 transition-colors"
            title={t('news.deleteBlock')}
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
      ) : block.blockType === 'VIDEO_EMBED' ? (
        <div className="space-y-2">
          <input
            type="text"
            value={editState.content ?? ''}
            onChange={(e) => onChange({ ...editState, content: e.target.value })}
            placeholder={t('news.videoUrlPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
          <p className="text-xs text-surface-500">{t('news.videoUrlHint')}</p>
        </div>
      ) : block.blockType === 'GALLERY' ? (
        <GalleryBlockFields
          albumId={editState.albumId}
          caption={editState.caption ?? ''}
          onCaptionChange={(caption) => onChange({ ...editState, caption })}
          onPickAlbum={onPickAlbum}
        />
      ) : (
        <div className="space-y-2">
          {block.imageUrl && (
            <div className="flex justify-center">
              <img
                src={block.imageUrl}
                alt={editState.caption ?? ''}
                className="max-h-72 max-w-full w-auto h-auto rounded border border-surface-600"
              />
            </div>
          )}
          <input
            type="text"
            value={editState.caption ?? ''}
            onChange={(e) => onChange({ ...editState, caption: e.target.value })}
            placeholder={t('news.captionPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
        </div>
      )}
    </div>
  )
}

// ==================== Pending new block preview ====================
