import { useTranslation } from 'react-i18next'
import { GalleryHorizontal, ImageIcon, Type, Video } from 'lucide-react'
import clsx from 'clsx'
import type { ContentBlockAdmin } from '../../../types'
import type { PendingBlock } from './articleDraft'

export function BlockTypeBadge({ type }: { type: PendingBlock['type'] | ContentBlockAdmin['blockType'] }) {
  const { t } = useTranslation('admin')
  return (
    <span className={clsx(
      'text-xs px-2 py-0.5 rounded-full',
      type === 'TEXT' ? 'bg-blue-900/40 text-blue-400'
      : type === 'VIDEO_EMBED' ? 'bg-orange-900/40 text-orange-400'
      : type === 'GALLERY' ? 'bg-emerald-900/40 text-emerald-400'
      : 'bg-purple-900/40 text-purple-400'
    )}>
      {type === 'TEXT' ? (
        <><Type className="h-3 w-3 inline mr-1" />{t('news.blockTypeText')}</>
      ) : type === 'VIDEO_EMBED' ? (
        <><Video className="h-3 w-3 inline mr-1" />{t('news.blockTypeVideo')}</>
      ) : type === 'GALLERY' ? (
        <><GalleryHorizontal className="h-3 w-3 inline mr-1" />{t('news.blockTypeGallery')}</>
      ) : (
        <><ImageIcon className="h-3 w-3 inline mr-1" />{t('news.blockTypeImage')}</>
      )}
    </span>
  )
}

