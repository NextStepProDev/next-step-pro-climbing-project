import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Newspaper, Send, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import type { NewsAdmin } from '../../../types'

const LANG_ORDER = ['pl', 'en', 'es'] as const

export function TranslationGroupRow({
  groupArticles,
  onEdit,
  onDelete,
  onPublish,
  onUnpublish,
  onSendNewsletter,
  onCreateTranslation,
  isCreatingTranslation,
}: {
  groupArticles: NewsAdmin[]
  onEdit: (articleId: string) => void
  onDelete: (articleIds: string[]) => void
  onPublish: (articleId: string) => void
  onUnpublish: (articleId: string) => void
  onSendNewsletter: (articleId: string) => void
  onCreateTranslation: (sourceId: string, targetLang: string) => void
  isCreatingTranslation: boolean
}) {
  const { t, i18n } = useTranslation('admin')

  const langMap = new Map(groupArticles.map(a => [a.language, a]))

  const displayArticle = langMap.get('pl') ?? langMap.get('en') ?? langMap.get('es') ?? groupArticles[0]

  const firstExistingArticle = groupArticles[0]

  return (
    <div className="flex items-center gap-4 bg-surface-800 border border-surface-700 rounded-lg p-4">
      <div className="flex-shrink-0 w-16 h-16 bg-surface-700 rounded overflow-hidden">
        {displayArticle.thumbnailUrl ? (
          <img src={displayArticle.thumbnailUrl} alt={displayArticle.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Newspaper className="h-6 w-6 text-surface-500" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span
            className={clsx(
              'text-xs px-2 py-0.5 rounded-full',
              displayArticle.published
                ? 'bg-green-900/40 text-green-400'
                : 'bg-surface-700 text-surface-100'
            )}
          >
            {displayArticle.published ? t('news.published') : t('news.draft')}
          </span>
          {displayArticle.publishedAt && (
            <span className="text-xs text-surface-400">
              {new Date(displayArticle.publishedAt).toLocaleDateString(i18n.language)}
            </span>
          )}
        </div>
        <p className="font-medium text-surface-100 truncate">{displayArticle.title}</p>
        <div className="flex items-center gap-1.5 mt-1">
          {LANG_ORDER.map((lang) => {
            const article = langMap.get(lang)
            if (article) {
              return (
                <button
                  key={lang}
                  onClick={() => onEdit(article.id)}
                  title={`${t('news.edit')} (${lang.toUpperCase()})`}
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
                onClick={() => onCreateTranslation(firstExistingArticle.id, lang)}
                disabled={isCreatingTranslation}
                title={t('news.createTranslation', { lang: lang.toUpperCase() })}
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

      <div className="flex items-center gap-2 flex-shrink-0">
        {displayArticle.published && (
          <button
            onClick={() => onSendNewsletter(displayArticle.id)}
            title={t('news.newsletterSend')}
            className="p-2 text-surface-400 hover:text-primary-400 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
        <button
          onClick={() => displayArticle.published ? onUnpublish(displayArticle.id) : onPublish(displayArticle.id)}
          title={(displayArticle.published ? t('news.unpublish') : t('news.publish')) + ' ' + t('editorUi.allLanguages')}
          className={`p-2 transition-colors ${displayArticle.published ? 'text-green-400 hover:text-orange-400' : 'text-surface-400 hover:text-surface-100'}`}
        >
          {displayArticle.published ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
        <button
          onClick={() => onDelete(groupArticles.map(a => a.id))}
          title={t('news.delete')}
          className="p-2 text-surface-400 hover:text-red-400 transition-colors"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

// ==================== Edit view ====================
