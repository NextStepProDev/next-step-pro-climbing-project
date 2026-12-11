// Canonical and hreflang links. Every language version of a page is its own URL (?language=xx,
// read first by the i18next detector), so Google can index the English and Spanish pages instead
// of folding them into the Polish one. The backend sitemap (SitemapController) emits the same
// alternates; the two must agree, or Google ignores both.

export const BASE_URL = 'https://nextsteppro.pl'
export const SEO_LANGUAGES = ['pl', 'en', 'es'] as const
// Searchers in any other language get English rather than Polish.
const X_DEFAULT_LANGUAGE = 'en'

export type SeoLanguage = (typeof SEO_LANGUAGES)[number]

export interface HeadLinks {
  canonical: string
  alternates: { hrefLang: string; href: string }[]
}

export function isSeoLanguage(value: string | null | undefined): value is SeoLanguage {
  return (SEO_LANGUAGES as readonly string[]).includes(value ?? '')
}

export function withLanguage(path: string, language: string): string {
  return `${BASE_URL}${path}?language=${language}`
}

/**
 * A page whose content follows the interface language (home, FAQ, lists). Each ?language=xx URL
 * is canonical to itself; the bare URL picks the visitor's language, so it is the x-default, also
 * canonical to itself, as Google asks for locale-adaptive pages. Pointing ?language=en at the bare
 * URL instead is what kept the English and Spanish pages out of the index.
 */
export function languageNeutralLinks(path: string, urlLanguage: string | null): HeadLinks {
  return {
    canonical: isSeoLanguage(urlLanguage) ? withLanguage(path, urlLanguage) : `${BASE_URL}${path}`,
    alternates: [
      ...SEO_LANGUAGES.map(lang => ({ hrefLang: lang, href: withLanguage(path, lang) })),
      { hrefLang: 'x-default', href: `${BASE_URL}${path}` },
    ],
  }
}

/**
 * A CMS record (course, article, team member): one row per language, each at its own path.
 * The canonical pins the row's own language, so the interface around the content matches it
 * whatever the crawler's browser reports. Alternates are the rows of the same translation group.
 */
export function translatedRecordLinks(
  record: { path: string; language: string },
  translations: { path: string; language: string }[] = [],
): HeadLinks {
  const canonical = isSeoLanguage(record.language)
    ? withLanguage(record.path, record.language)
    : `${BASE_URL}${record.path}`

  const byLanguage = new Map<string, string>()
  for (const tr of [record, ...translations]) {
    if (isSeoLanguage(tr.language) && !byLanguage.has(tr.language)) {
      byLanguage.set(tr.language, withLanguage(tr.path, tr.language))
    }
  }
  if (byLanguage.size < 2) return { canonical, alternates: [] }

  const alternates = [...byLanguage].map(([hrefLang, href]) => ({ hrefLang, href }))
  const fallback = byLanguage.get(X_DEFAULT_LANGUAGE)
  if (fallback) alternates.push({ hrefLang: 'x-default', href: fallback })
  return { canonical, alternates }
}

// Paths a search engine may index. Everything else (login, password reset, account, admin, unknown
// addresses) gets noindex: those pages say nothing to a searcher, and an unknown address answers
// 200 from nginx, so noindex is what stops it from counting as a soft 404.
const INDEXABLE_SECTIONS = [
  'calendar',
  'events',
  'team',
  'galeria',
  'filmy',
  'aktualnosci',
  'kursy',
  'kontakt',
  'faq',
  'polityka-prywatnosci',
]

export function isIndexablePath(pathname: string): boolean {
  if (pathname === '/' || pathname === '') return true
  const firstSegment = pathname.split('/')[1]
  return INDEXABLE_SECTIONS.includes(firstSegment)
}
