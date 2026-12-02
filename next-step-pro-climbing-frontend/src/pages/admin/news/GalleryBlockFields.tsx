import { useTranslation } from 'react-i18next'
import { GalleryHorizontal } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { AdminGalleryBlockPreview } from '../../../components/gallery/AdminArticleGallery'

/** A gallery block in the editor: the grid as readers will see it, a way to swap the album, a caption. */
export function GalleryBlockFields({ albumId, caption, onCaptionChange, onPickAlbum }: {
  albumId: string | undefined
  caption: string
  onCaptionChange: (caption: string) => void
  onPickAlbum: () => void
}) {
  const { t } = useTranslation('admin')
  return (
    <div className="space-y-2">
      <AdminGalleryBlockPreview albumId={albumId} />
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={caption}
          onChange={(e) => onCaptionChange(e.target.value)}
          placeholder={t('news.captionPlaceholder')}
          maxLength={1000}
          // A block whose album was deleted has nothing to save a caption against (the endpoint
          // needs an album), so a caption typed here would read as unsaved work and then vanish.
          disabled={!albumId}
          className="flex-1 bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <Button variant="secondary" onClick={onPickAlbum}>
          <GalleryHorizontal className="h-4 w-4 mr-1.5" />
          {t('news.changeAlbum')}
        </Button>
      </div>
    </div>
  )
}
