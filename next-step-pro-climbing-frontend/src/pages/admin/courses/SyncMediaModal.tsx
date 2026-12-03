import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'

/**
 * Asked when a save adds new images and other language versions exist: copy the media to them
 * too, save without copying, or go back.
 */
export function SyncMediaModal({
  isOpen,
  onClose,
  saveError,
  isSaving,
  syncing,
  onSave,
}: {
  isOpen: boolean
  onClose: () => void
  saveError: string | null
  isSaving: boolean
  syncing: boolean
  onSave: (syncMedia: boolean) => void
}) {
  const { t } = useTranslation('admin')

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('courses.syncMediaModalTitle')}
    >
      <p className="text-surface-300 text-sm mb-6">{t('courses.syncMediaModalMessage')}</p>
      {saveError && (
        <p className="text-sm text-red-400 mb-4">{saveError}</p>
      )}
      <div className="flex justify-end gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          disabled={isSaving}
        >
          {t('courses.syncMediaCancel')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onSave(false)}
          disabled={isSaving}
          loading={isSaving && !syncing}
        >
          {t('courses.syncMediaSkip')}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => onSave(true)}
          disabled={isSaving}
          loading={syncing}
        >
          {t('courses.syncMediaConfirm')}
        </Button>
      </div>
    </Modal>
  )
}
