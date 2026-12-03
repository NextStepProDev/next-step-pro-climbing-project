import { useTranslation } from 'react-i18next'
import { Images, Library, Upload } from 'lucide-react'
import { FocalPointEditor } from '../../../components/ui/FocalPointEditor'
import { CMS_IMAGE_ACCEPT } from '../../../utils/imageUtils'

/**
 * The course thumbnail: what is saved, what is chosen but not saved yet, and the focal point.
 * Holds no state — the editor owns it, because saving reads all of it at once.
 */
export function ThumbnailSection({
  thumbnailUrl,
  thumbnailFilename,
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
  thumbnailFilename: string | null
  /** Object URL of a file chosen from the device and not saved yet. */
  preview: string | null
  /** URL chosen from the library or the gallery and not saved yet. */
  fromLibrary: string | null
  hasFile: boolean
  focalPoint: { x: number; y: number }
  onFocalPointChange: (point: { x: number; y: number }) => void
  onFileChosen: (file: File) => void
  onClear: () => void
  onPickLibrary: () => void
  onPickGallery: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-surface-100 mb-4">{t('courses.sectionThumbnail')}</h3>

      {(preview || fromLibrary || thumbnailUrl) && (() => {
        const isFromLibrary = fromLibrary !== null ||
          (!preview && !fromLibrary && thumbnailFilename === null)
        const imageUrl = preview ?? fromLibrary ?? thumbnailUrl ?? ''
        return (
          <div className="mb-4 relative">
            {isFromLibrary ? (
              <div className="w-48 rounded-lg overflow-hidden ring-2 ring-primary-500/40" style={{ aspectRatio: '3/2' }}>
                <img src={imageUrl} alt="" className="w-full h-full object-contain" />
              </div>
            ) : (
              <FocalPointEditor
                imageUrl={imageUrl}
                value={focalPoint}
                onChange={onFocalPointChange}
                aspectRatio="3/2"
                className="w-48"
              />
            )}
            {(preview || fromLibrary) && (
              <span className="absolute top-1 left-1 text-xs px-1.5 py-0.5 bg-primary-600 text-white rounded z-10 pointer-events-none">
                {t('courses.pendingBadge')}
              </span>
            )}
          </div>
        )
      })()}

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
            {t('courses.chooseThumbnail')}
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

        {(hasFile || fromLibrary) && (
          <button
            onClick={onClear}
            className="text-sm text-surface-400 hover:text-surface-100 transition-colors"
          >
            {t('courses.cancelThumbnail')}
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
            {t('courses.deleteThumbnail')}
          </button>
        )}
      </div>
    </section>
  )
}
