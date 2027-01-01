import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

interface AscentVisibilityPromptProps {
  isOpen: boolean
  /** Left without answering (the cross, Escape, the backdrop): nothing is saved or published. */
  onClose: () => void
  onAccept: () => void
  onDecline: () => void
  /** Where it is asked: saving the first ascent, or the switch in Settings. */
  context: 'firstAscent' | 'settings'
}

/**
 * Asks whether the climber's ascents may hang on the public list, under their name. Saying yes is
 * also the statement that they are at least 16, so the age is written on the button itself rather
 * than in a line somebody could miss. The server refuses to publish without it.
 */
export function AscentVisibilityPrompt({
  isOpen, onClose, onAccept, onDecline, context,
}: AscentVisibilityPromptProps) {
  const { t } = useTranslation('ascents')
  const { user } = useAuth()

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('visibilityPrompt.title')}>
      <div className="space-y-4">
        <p className="text-sm text-surface-300">{t('visibilityPrompt.where')}</p>
        <p className="text-sm text-surface-300">{t('visibilityPrompt.what')}</p>
        {/* The same yes opens the whole logbook to the coach, unless they read it anyway: see
            `User.isLogbookVisibleToCoach` on the server */}
        <p className="text-sm text-surface-300">
          {t(user?.isAthlete ? 'visibilityPrompt.coachAthlete' : 'visibilityPrompt.coach')}
        </p>
        <div className="flex flex-col gap-2">
          <Button onClick={onAccept}>{t('visibilityPrompt.accept')}</Button>
          <Button variant="secondary" onClick={onDecline}>
            {t(context === 'firstAscent' ? 'visibilityPrompt.decline' : 'visibilityPrompt.keepHidden')}
          </Button>
        </div>
        {context === 'firstAscent' && (
          <p className="text-xs text-surface-500">{t('visibilityPrompt.changeLater')}</p>
        )}
      </div>
    </Modal>
  )
}
