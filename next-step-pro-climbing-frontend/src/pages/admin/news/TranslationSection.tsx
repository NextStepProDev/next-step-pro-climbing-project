import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui/Button'
import { getErrorMessage } from '../../../utils/errors'

/** Duplicating the article into a language it lacks, and deleting this one language version. */
export function TranslationSection({
  availableTargetLanguages,
  onDuplicate,
  duplicating,
  duplicateError,
  hasTranslationSiblings,
  language,
  onDeleteVersion,
}: {
  availableTargetLanguages: readonly { code: string; label: string }[]
  onDuplicate: (targetLanguage: string) => void
  duplicating: boolean
  /** The failed duplication, or null — set only while the mutation is in its error state. */
  duplicateError: unknown
  hasTranslationSiblings: boolean
  language: string
  onDeleteVersion: () => void
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-surface-100 mb-3">{t('news.duplicateAsTranslation')}</h3>
      {availableTargetLanguages.length === 0 ? (
        <p className="text-sm text-surface-400">{t('news.translationExists')}</p>
      ) : (
        <div className="flex gap-2">
          {availableTargetLanguages.map((lang) => (
            <Button
              key={lang.code}
              variant="secondary"
              size="sm"
              onClick={() => onDuplicate(lang.code)}
              disabled={duplicating}
            >
              {lang.label}
            </Button>
          ))}
        </div>
      )}
      {duplicateError != null && (
        <p className="text-sm text-red-400 mt-2">{getErrorMessage(duplicateError)}</p>
      )}
      {hasTranslationSiblings && (
        <div className="mt-4 pt-4 border-t border-surface-600">
          <button
            onClick={() => onDeleteVersion()}
            className="text-sm text-red-400 hover:text-red-300 transition-colors"
          >
            {t('news.deleteSingleVersion', { lang: language.toUpperCase() })}
          </button>
        </div>
      )}
    </section>
  )
}
