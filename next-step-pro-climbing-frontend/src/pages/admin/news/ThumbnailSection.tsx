import { useTranslation } from 'react-i18next'
import { Crop, Images, Library, Upload } from 'lucide-react'
import { FocalPointEditor } from '../../../components/ui/FocalPointEditor'
import { CMS_IMAGE_ACCEPT } from '../../../utils/imageUtils'

/**
 * The article thumbnail: what is saved, what is chosen but not saved yet, and how it is framed.
 * A null focal point means "whole image on a blurred background"; a point means a crop.
 * Holds no state — the editor owns it, because saving reads all of it at once.
 */
export function ThumbnailSection({
  thumbnailUrl,
  preview,
  fromLibrary,
  hasFile,
  focalPoint,
  onFocalPointChange,
  onFileChosen,
  onClear,
  onPickLibrary,
  onPickGallery,
  onDelete,
  deleting,
}: {
  thumbnailUrl: string | null
  /** Object URL of a file chosen from the device and not saved yet. */
  preview: string | null
  /** URL chosen from the library or the gallery and not saved yet. */
  fromLibrary: string | null
  hasFile: boolean
  focalPoint: { x: number; y: number } | null
  onFocalPointChange: (point: { x: number; y: number } | null) => void
  onFileChosen: (file: File) => void
  onClear: () => void
  onPickLibrary: () => void
  onPickGallery: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const { t } = useTranslation('admin')
  const cropEnabled = focalPoint !== null

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-surface-100 mb-4">{t('news.sectionThumbnail')}</h3>

      {(preview || fromLibrary || thumbnailUrl) && (
        <div className="mb-4 relative max-w-sm">
          {cropEnabled ? (
            <FocalPointEditor
              imageUrl={preview ?? fromLibrary ?? thumbnailUrl ?? ''}
              value={focalPoint!}
              onChange={onFocalPointChange}
              aspectRatio="16/9"
            />
          ) : (
            <div className="relative rounded-lg overflow-hidden bg-surface-700 aspect-video">
              <div
                className="photo-backdrop"
                style={{
                  backgroundImage: `url(${preview ?? fromLibrary ?? thumbnailUrl ?? ''})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <img
                src={preview ?? fromLibrary ?? thumbnailUrl ?? ''}
                alt=""
                className="relative w-full h-full object-contain"
              />
            </div>
          )}
          {(preview || fromLibrary) && (
            <span className="absolute top-1 left-1 text-xs px-1.5 py-0.5 bg-primary-600 text-white rounded z-10 pointer-events-none">
              {t('news.pendingBadge')}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <label className="cursor-pointer">
          <input
            type="file"
            accept={CMS_IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (!file) return
              onFileChosen(file)
            }}
          />
          <span className="inline-flex items-center gap-2 px-3 py-2 bg-surface-700 border border-surface-600 rounded text-sm text-surface-200 hover:border-primary-500 transition-colors cursor-pointer">
            <Upload className="h-4 w-4" />
            {t('news.chooseThumbnail')}
          </span>
        </label>

        <button
          onClick={onPickLibrary}
          className="inline-flex items-center gap-2 px-3 py-2 bg-surface-700 border border-surface-600 rounded text-sm text-surface-200 hover:border-primary-500 transition-colors"
        >
          <Library className="h-4 w-4" />
          {t('mediaPicker.chooseThumbnailFromLibrary')}
        </button>

        <button
          onClick={onPickGallery}
          className="inline-flex items-center gap-2 px-3 py-2 bg-surface-700 border border-surface-600 rounded text-sm text-surface-200 hover:border-primary-500 transition-colors"
        >
          <Images className="h-4 w-4" />
          {t('galleryPicker.chooseFromGallery')}
        </button>

        {(preview || fromLibrary || thumbnailUrl) && (
          <button
            onClick={() =>
              onFocalPointChange(cropEnabled ? null : { x: 0.5, y: 0.5 })
            }
            className={`inline-flex items-center gap-2 px-3 py-2 border rounded text-sm transition-colors ${
              cropEnabled
                ? 'bg-primary-600/20 border-primary-500 text-primary-300 hover:bg-primary-600/30'
                : 'bg-surface-700 border-surface-600 text-surface-200 hover:border-primary-500'
            }`}
          >
            <Crop className="h-4 w-4" />
            {cropEnabled ? t('news.cropDisable') : t('news.cropEnable')}
          </button>
        )}

        {(hasFile || fromLibrary) && (
          <button
            onClick={onClear}
            className="text-sm text-surface-400 hover:text-surface-100 transition-colors"
          >
            {t('news.cancelThumbnail')}
          </button>
        )}

        {thumbnailUrl && !hasFile && !fromLibrary && (
          <button
            // Asks first, like every other image delete in the panel (team photo, gallery photo,
            // home-page image) — and it takes the thumbnail off every language version at once.
            onClick={onDelete}
            disabled={deleting}
            className="text-sm text-red-400 hover:text-red-300 transition-colors"
          >
            {t('news.deleteThumbnail')}
          </button>
        )}
      </div>
    </section>
  )
}
