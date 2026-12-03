import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { RichTextEditor } from '../../../components/ui/RichTextEditor'
import type { PendingBlock } from './articleDraft'
import { BlockTypeBadge } from './BlockTypeBadge'
import { GalleryBlockFields } from './GalleryBlockFields'

export function PendingBlockItem({
  block,
  onChange,
  onDelete,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onPickAlbum,
}: {
  block: PendingBlock
  onChange: (updated: Partial<PendingBlock>) => void
  onDelete: () => void
  isFirst: boolean
  isLast: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onPickAlbum: () => void
}) {
  const { t } = useTranslation('admin')

  return (
    <div className="border border-primary-500/40 rounded-lg p-4 bg-primary-950/10">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <BlockTypeBadge type={block.type} />
          <span className="text-xs text-primary-400">{t('news.pendingBadge')}</span>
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

      {block.type === 'TEXT' ? (
        <RichTextEditor
          value={block.content}
          onChange={(v) => onChange({ content: v })}
        />
      ) : block.type === 'VIDEO_EMBED' ? (
        <div className="space-y-2">
          <input
            type="text"
            value={block.url}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder={t('news.videoUrlPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
          <p className="text-xs text-surface-500">{t('news.videoUrlHint')}</p>
        </div>
      ) : block.type === 'GALLERY' ? (
        <GalleryBlockFields
          albumId={block.albumId}
          caption={block.caption}
          onCaptionChange={(caption) => onChange({ caption })}
          onPickAlbum={onPickAlbum}
        />
      ) : (
        <div className="space-y-2">
          {(block.imageUrl ?? block.preview) && (
            <div className="flex justify-center">
              <img
                src={block.imageUrl ?? block.preview}
                alt={block.caption}
                className="max-h-72 max-w-full w-auto h-auto rounded border border-surface-600"
              />
            </div>
          )}
          <input
            type="text"
            value={block.caption}
            onChange={(e) => onChange({ caption: e.target.value })}
            placeholder={t('news.captionPlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm"
          />
        </div>
      )}
    </div>
  )
}

// ==================== Shared block pieces ====================
