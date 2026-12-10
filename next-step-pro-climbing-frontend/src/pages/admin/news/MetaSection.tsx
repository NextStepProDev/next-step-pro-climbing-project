import { useTranslation } from 'react-i18next'
import { CalendarClock } from 'lucide-react'
import clsx from 'clsx'
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner'
import { RichTextEditor } from '../../../components/ui/RichTextEditor'
import { dateTimeLocalChanged, toDateTimeLocalValue } from '../../../utils/dateTimeLocal'

function LanguageBadge({ lang }: { lang: string }) {
  const colors: Record<string, string> = {
    pl: 'bg-blue-900/40 text-blue-400 border-blue-700',
    en: 'bg-green-900/40 text-green-400 border-green-700',
    es: 'bg-purple-900/40 text-purple-400 border-purple-700',
  }
  return (
    <span className={clsx('text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border', colors[lang] ?? 'bg-surface-600 text-surface-400 border-surface-500')}>
      {lang}
    </span>
  )
}

/**
 * Title, excerpt and — once the article has been published — its publication date, which is
 * saved on its own the moment it changes rather than with the rest of the editor.
 */
export function MetaSection({
  published,
  language,
  title,
  onTitleChange,
  excerpt,
  onExcerptChange,
  publishedAt,
  onPublishedAtChange,
  publishedAtSaving,
}: {
  published: boolean
  language: string
  title: string
  onTitleChange: (title: string) => void
  excerpt: string
  onExcerptChange: (excerpt: string) => void
  publishedAt: string | null
  onPublishedAtChange: (isoInstant: string) => void
  publishedAtSaving: boolean
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <div className="flex items-center gap-3 mb-4">
        <h3 className="text-lg font-semibold text-surface-100">{t('news.sectionMeta')}</h3>
        <LanguageBadge lang={language} />
        <span className={clsx(
          'text-xs px-2.5 py-1 rounded-full',
          published ? 'bg-green-900/40 text-green-400' : 'bg-surface-700 text-surface-100'
        )}>
          {published ? t('news.published') : t('news.draft')}
        </span>
      </div>
      <div className="space-y-4">
        <div>
          <label htmlFor="news-title" className="block text-sm text-surface-300 mb-1">{t('news.titleLabel')}</label>
          <input
            id="news-title"
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </div>
        <div>
          <label htmlFor="news-excerpt" className="block text-sm text-surface-300 mb-1">{t('news.excerptLabel')}</label>
          <RichTextEditor
            id="news-excerpt"
            value={excerpt}
            onChange={onExcerptChange}
            rows={3}
          />
        </div>
        {publishedAt && (
          <div>
            <label htmlFor="news-published-at" className="block text-sm text-surface-300 mb-1">{t('news.publishedAtLabel')}</label>
            <div className="flex items-center gap-2">
              <input
                // Remounted when the saved date changes: the field is uncontrolled, so after "now"
                // it kept showing the old date — and the next blur read that as an edit and wrote
                // the old date straight back.
                key={publishedAt}
                id="news-published-at"
                type="datetime-local"
                defaultValue={toDateTimeLocalValue(publishedAt)}
                onBlur={(e) => {
                  if (!e.target.value || !publishedAt) return
                  if (dateTimeLocalChanged(e.target.value, publishedAt)) {
                    onPublishedAtChange(new Date(e.target.value).toISOString())
                  }
                }}
                className="bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 text-sm focus:outline-none focus:border-primary-500"
              />
              <button
                type="button"
                onClick={() => onPublishedAtChange(new Date().toISOString())}
                title={t('news.publishedAtNow')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded border border-surface-600 bg-surface-700 text-surface-300 hover:text-surface-100 hover:border-surface-500 transition-colors"
              >
                <CalendarClock className="h-4 w-4" />
                {t('news.publishedAtNow')}
              </button>
              {publishedAtSaving && (
                <LoadingSpinner size="sm" />
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
