import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { getErrorMessage } from '../../../utils/errors'

/** Duplicating the course into a language it lacks, and deleting this one language version. */
export function TranslationSection({
  availableTargetLanguages,
  onDuplicate,
  duplicating,
  duplicateError,
  isDirty,
  hasTranslationSiblings,
  language,
  onDeleteVersion,
}: {
  availableTargetLanguages: readonly { code: string; label: string }[]
  onDuplicate: (targetLanguage: string) => void
  duplicating: boolean
  /** The failed duplication, or null — set only while the mutation is in its error state. */
  duplicateError: unknown
  isDirty: boolean
  hasTranslationSiblings: boolean
  language: string
  onDeleteVersion: () => void
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <div className="flex items-center gap-3 mb-3">
        <Globe className="h-5 w-5 text-surface-300" />
        <h3 className="text-lg font-semibold text-surface-100">{t('courses.duplicateAsTranslation')}</h3>
      </div>
      {availableTargetLanguages.length === 0 ? (
        <p className="text-sm text-surface-500">{t('courses.translationExists')}</p>
      ) : (
        <div className="flex items-center gap-2">
          {availableTargetLanguages.map((lang) => (
            <Button
              key={lang.code}
              variant="secondary"
              size="sm"
              onClick={() => onDuplicate(lang.code)}
              disabled={duplicating || isDirty}
              loading={duplicating}
            >
              <Globe className="h-4 w-4 mr-1.5" />
              {lang.label}
            </Button>
          ))}
        </div>
      )}
      {isDirty && availableTargetLanguages.length > 0 && (
        <p className="text-xs text-surface-500 mt-2">{t('courses.unsavedChanges')}</p>
      )}
      {duplicateError != null && (
        <p className="text-sm text-red-400 mt-2">
          {getErrorMessage(duplicateError)}
        </p>
      )}
      {hasTranslationSiblings && (
        <div className="mt-4 pt-4 border-t border-surface-600">
          <button
            onClick={() => onDeleteVersion()}
            className="text-sm text-red-400 hover:text-red-300 transition-colors"
          >
            {t('courses.deleteSingleVersion', { lang: language.toUpperCase() })}
          </button>
        </div>
      )}
    </section>
  )
}
