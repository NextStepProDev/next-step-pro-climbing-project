import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Save, X } from 'lucide-react'
import { Button } from '../../../components/ui/Button'

/** The sticky bar under the editor: preview, discard, save, publish. */
export function SaveBar({
  saveError,
  isDirty,
  isSaving,
  published,
  onPreview,
  onCancel,
  onUnpublish,
  unpublishing,
  onSave,
  onPublish,
  publishing,
}: {
  saveError: string | null
  isDirty: boolean
  isSaving: boolean
  published: boolean
  onPreview: () => void
  onCancel: () => void
  onUnpublish: () => void
  unpublishing: boolean
  onSave: (options?: { goBack?: boolean }) => void
  onPublish: () => void
  publishing: boolean
}) {
  const { t } = useTranslation('admin')

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-surface-900/95 backdrop-blur border-t border-surface-700 px-6 py-4">
      <div className="max-w-5xl mx-auto flex items-center justify-end gap-4">
        <div className="flex items-center gap-3">
          {saveError && (
            <span className="text-sm text-red-400 max-w-xs truncate" title={saveError}>
              ⚠ {saveError}
            </span>
          )}
          {isDirty && !saveError && (
            <span className="text-xs text-amber-400 hidden sm:block">
              {t('courses.unsavedChanges')}
            </span>
          )}
          <Button
            variant="ghost"
            onClick={onPreview}
          >
            <Eye className="h-4 w-4 mr-1.5" />
            {t('courses.preview')}
          </Button>
          <Button
            variant="ghost"
            onClick={onCancel}
            disabled={!isDirty || isSaving}
          >
            <X className="h-4 w-4 mr-1.5" />
            {t('courses.cancel')}
          </Button>
          <span className="text-[10px] text-surface-500 hidden sm:block">{t('editorUi.publishAffectsAll')}</span>
          {published ? (
            <>
              <Button
                variant="secondary"
                onClick={onUnpublish}
                disabled={unpublishing || isSaving}
              >
                <EyeOff className="h-4 w-4 mr-1.5" />
                {t('courses.unpublish')}
              </Button>
              <Button
                onClick={() => onSave({ goBack: true })}
                disabled={!isDirty || isSaving}
                loading={isSaving}
              >
                <Save className="h-4 w-4 mr-1.5" />
                {t('courses.saveChanges')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() => onSave()}
                disabled={!isDirty || isSaving}
                loading={isSaving}
              >
                <Save className="h-4 w-4 mr-1.5" />
                {t('courses.saveDraft')}
              </Button>
              <Button
                onClick={onPublish}
                disabled={publishing || isSaving}
                loading={publishing || isSaving}
              >
                <Eye className="h-4 w-4 mr-1.5" />
                {t('courses.publish')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
