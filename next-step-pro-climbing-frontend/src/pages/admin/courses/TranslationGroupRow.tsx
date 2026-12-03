import { useTranslation } from 'react-i18next'
import { BookOpen, ChevronDown, ChevronUp, Eye, EyeOff, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import type { CourseAdmin } from '../../../types'

const LANG_ORDER = ['pl', 'en', 'es'] as const

// ==================== Translation group row in the list ====================

export function TranslationGroupRow({
  groupCourses,
  isFirst,
  isLast,
  moveDisabled,
  onMoveUp,
  onMoveDown,
  onEdit,
  onDelete,
  onPublish,
  onUnpublish,
  onCreateTranslation,
  isCreatingTranslation,
}: {
  groupCourses: CourseAdmin[]
  isFirst: boolean
  isLast: boolean
  moveDisabled: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onEdit: (courseId: string) => void
  onDelete: (courseIds: string[]) => void
  onPublish: (courseId: string) => void
  onUnpublish: (courseId: string) => void
  onCreateTranslation: (sourceId: string, targetLang: string) => void
  isCreatingTranslation: boolean
}) {
  const { t, i18n } = useTranslation('admin')

  const langMap = new Map(groupCourses.map(c => [c.language, c]))
  const displayCourse = langMap.get('pl') ?? langMap.get('en') ?? langMap.get('es') ?? groupCourses[0]
  const firstExistingCourse = groupCourses[0]

  return (
    <div className="flex items-center gap-4 bg-surface-800 border border-surface-700 rounded-lg p-4">
      <div className="flex-shrink-0 w-16 h-16 bg-surface-700 rounded overflow-hidden">
        {displayCourse.thumbnailUrl ? (
          <img src={displayCourse.thumbnailUrl} alt={displayCourse.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <BookOpen className="h-6 w-6 text-surface-500" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span
            className={clsx(
              'text-xs px-2 py-0.5 rounded-full',
              displayCourse.published
                ? 'bg-green-900/40 text-green-400'
                : 'bg-surface-700 text-surface-100'
            )}
          >
            {displayCourse.published ? t('courses.published') : t('courses.draft')}
          </span>
          {displayCourse.publishedAt && (
            <span className="text-xs text-surface-400">
              {new Date(displayCourse.publishedAt).toLocaleDateString(i18n.language)}
            </span>
          )}
        </div>
        <p className="font-medium text-surface-100 truncate">{displayCourse.title}</p>
        {displayCourse.price && (
          <p className="text-sm text-surface-400 truncate">{displayCourse.price}</p>
        )}
        <div className="flex items-center gap-1.5 mt-1">
          {LANG_ORDER.map((lang) => {
            const course = langMap.get(lang)
            if (course) {
              return (
                <button
                  key={lang}
                  onClick={() => onEdit(course.id)}
                  title={`${t('courses.edit')} (${lang.toUpperCase()})`}
                  className={clsx(
                    'text-[10px] font-bold uppercase px-2 py-0.5 rounded border cursor-pointer transition-colors',
                    lang === 'pl' && 'bg-blue-900/40 text-blue-400 border-blue-700 hover:bg-blue-900/60',
                    lang === 'en' && 'bg-green-900/40 text-green-400 border-green-700 hover:bg-green-900/60',
                    lang === 'es' && 'bg-purple-900/40 text-purple-400 border-purple-700 hover:bg-purple-900/60',
                  )}
                >
                  {lang}
                </button>
              )
            }
            return (
              <button
                key={lang}
                onClick={() => onCreateTranslation(firstExistingCourse.id, lang)}
                disabled={isCreatingTranslation}
                title={t('courses.createTranslation', { lang: lang.toUpperCase() })}
                className={clsx(
                  'text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-dashed cursor-pointer transition-colors',
                  'border-surface-500 text-surface-400 hover:border-surface-300 hover:text-surface-200',
                  isCreatingTranslation && 'opacity-50 cursor-wait',
                )}
              >
                +{lang}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onMoveUp}
          disabled={isFirst || moveDisabled}
          title={t('courses.moveUp')}
          className="p-2 text-surface-400 hover:text-surface-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <button
          onClick={onMoveDown}
          disabled={isLast || moveDisabled}
          title={t('courses.moveDown')}
          className="p-2 text-surface-400 hover:text-surface-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
        <button
          onClick={() => displayCourse.published ? onUnpublish(displayCourse.id) : onPublish(displayCourse.id)}
          title={(displayCourse.published ? t('courses.unpublish') : t('courses.publish')) + ' ' + t('editorUi.allLanguages')}
          className={`p-2 transition-colors ${displayCourse.published ? 'text-green-400 hover:text-orange-400' : 'text-surface-400 hover:text-surface-100'}`}
        >
          {displayCourse.published ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
        <button
          onClick={() => onDelete(groupCourses.map(c => c.id))}
          title={t('courses.delete')}
          className="p-2 text-surface-400 hover:text-red-400 transition-colors"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
