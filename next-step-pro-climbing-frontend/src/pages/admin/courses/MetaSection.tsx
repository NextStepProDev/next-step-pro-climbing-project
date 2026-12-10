import { useTranslation } from 'react-i18next'
import clsx from 'clsx'

/** Title and price, with the publication and language badges. */
export function MetaSection({
  published,
  language,
  title,
  onTitleChange,
  price,
  onPriceChange,
}: {
  published: boolean
  language: string
  title: string
  onTitleChange: (title: string) => void
  price: string
  onPriceChange: (price: string) => void
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <div className="flex items-center gap-3 mb-4">
        <h3 className="text-lg font-semibold text-surface-100">{t('courses.sectionMeta')}</h3>
        <span className={clsx(
          'text-xs px-2.5 py-1 rounded-full',
          published ? 'bg-green-900/40 text-green-400' : 'bg-surface-700 text-surface-100'
        )}>
          {published ? t('courses.published') : t('courses.draft')}
        </span>
        <span
          className={clsx(
            'text-xs px-2.5 py-1 rounded-full font-medium',
            language === 'pl' && 'bg-blue-900/40 text-blue-400',
            language === 'en' && 'bg-green-900/40 text-green-400',
            language === 'es' && 'bg-purple-900/40 text-purple-400',
          )}
        >
          {language.toUpperCase()}
        </span>
      </div>
      <div className="space-y-4">
        <div>
          <label htmlFor="course-title" className="block text-sm text-surface-300 mb-1">{t('courses.titleLabel')}</label>
          <input
            id="course-title"
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </div>
        <div>
          <label htmlFor="course-price" className="block text-sm text-surface-300 mb-1">{t('courses.priceLabel')}</label>
          <input
            id="course-price"
            type="text"
            value={price}
            onChange={(e) => onPriceChange(e.target.value)}
            placeholder={t('courses.pricePlaceholder')}
            className="w-full bg-surface-700 border border-surface-600 rounded px-3 py-2 text-surface-100 focus:outline-none focus:border-primary-500"
          />
        </div>
      </div>
    </section>
  )
}
