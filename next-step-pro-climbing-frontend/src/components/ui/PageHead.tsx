import { Helmet } from 'react-helmet-async'
import { useLocation } from 'react-router-dom'
import {
  BASE_URL,
  languageNeutralLinks,
  translatedRecordLinks,
  type HeadLinks,
} from '../../utils/seoLinks'

const SITE_NAME = 'Next Step Pro Climbing'

interface PageHeadProps {
  title?: string
  description?: string
  /** Path without query, e.g. `/kursy`. Without it the page gets no canonical. */
  path?: string
  ogImage?: string
  /**
   * Content follows the interface language (home, FAQ, lists): one indexable URL per language.
   * Ignored when `record` is given.
   */
  multilingual?: boolean
  /** A CMS row in one language; `translations` are the other rows of its group (may include itself). */
  record?: { language: string; translations?: { path: string; language: string }[] }
}

export function PageHead({ title, description, path, ogImage, multilingual, record }: PageHeadProps) {
  const { search } = useLocation()
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME
  const ogImageUrl = ogImage ?? `${BASE_URL}/og-image.jpg`

  let links: HeadLinks | null = null
  if (path && record) {
    links = translatedRecordLinks({ path, language: record.language }, record.translations)
  } else if (path && multilingual) {
    links = languageNeutralLinks(path, new URLSearchParams(search).get('language'))
  } else if (path) {
    links = { canonical: `${BASE_URL}${path}`, alternates: [] }
  }

  return (
    <Helmet>
      <title>{fullTitle}</title>
      {description && <meta name="description" content={description} />}
      {links && <link rel="canonical" href={links.canonical} />}

      <meta property="og:title" content={fullTitle} />
      {description && <meta property="og:description" content={description} />}
      <meta property="og:image" content={ogImageUrl} />
      <meta property="og:type" content="website" />
      {links && <meta property="og:url" content={links.canonical} />}

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      {description && <meta name="twitter:description" content={description} />}
      <meta name="twitter:image" content={ogImageUrl} />

      {links?.alternates.map(alt => (
        <link key={alt.hrefLang} rel="alternate" hrefLang={alt.hrefLang} href={alt.href} />
      ))}
    </Helmet>
  )
}
