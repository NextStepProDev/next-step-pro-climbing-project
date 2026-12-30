import i18n, { type BackendModule, type ResourceKey } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { fixOrphans } from './utils/typography'
import { importWithReload } from './utils/lazyWithReload'
import LanguageDetector from 'i18next-browser-languagedetector'

const LANGUAGES = ['pl', 'en', 'es']

/** What every visitor may meet: one file per language, loaded before the first render. */
export const CORE_NAMESPACES = ['common', 'auth', 'calendar', 'reservations', 'settings', 'home', 'errors', 'faq'] as const
/**
 * Texts of parts most visitors never open, fetched by the first component that asks for them.
 * `admin` alone is as big as everything a visitor reads, so a screen open to visitors must not
 * ask for it (`__architecture__/adminTextsStayWithAdmins.test.ts`).
 */
export const ON_DEMAND_NAMESPACES = ['admin', 'training', 'ascents'] as const

const files = import.meta.glob<ResourceKey>('./locales/*/*.json', { import: 'default' })

// Only the language in use is downloaded. All three used to travel with every first visit.
const texts: BackendModule = {
  type: 'backend',
  init: () => {},
  read: (language, namespace, callback) => {
    const path = `./locales/${language}/${namespace}.json`
    const load = files[path]
    if (!load) {
      callback(new Error(`No translations at ${path}`), false)
      return
    }
    importWithReload(load, `texts-reload-attempted:${language}/${namespace}`)
      .then(data => callback(null, data))
      .catch(error => callback(error, false))
  },
}

// Polish typography for every translation, `<Trans>` included — it builds its
// elements itself, out of the JSX runtime's reach (see src/utils/typography.ts).
const typography = {
  type: 'postProcessor' as const,
  name: 'typography',
  process: (value: string) => fixOrphans(value),
}

/** Settles once the visitor's language is loaded; nothing may be rendered or translated before. */
export const i18nReady = i18n
  .use(texts)
  .use(LanguageDetector)
  .use(initReactI18next)
  .use(typography)
  .init({
    postProcess: ['typography'],
    // For a language the site does not have. The three it has fall back to nothing: a fallback is
    // downloaded too, and i18nParity.test.ts already keeps every key present in all of them.
    fallbackLng: (code?: string) => (code && LANGUAGES.includes(code) ? [] : ['en']),
    // ⚠️ The three codes the rest of the app compares against. Browsers report a region ("pl-PL"),
    // and passed through, that read as "not Polish" everywhere a code is compared: a Polish visitor
    // got the English news, courses and team pages, the wrong date-fns locale and no highlighted
    // language. Cut to two letters at detection (below), checked against this list here.
    supportedLngs: LANGUAGES,
    defaultNS: 'common',
    ns: [...CORE_NAMESPACES],
    interpolation: {
      escapeValue: false,
    },
    detection: {
      // 'querystring' must lead: PageHead emits hreflang alternates as
      // ?language=xx (NewsPage/CoursesPage/TeamPage), and without this, visiting
      // that URL rendered whatever localStorage/navigator picked — i.e. never the
      // language the link promised. Google flagged those alternates as soft 404s.
      order: ['querystring', 'localStorage', 'navigator'],
      lookupQuerystring: 'language',
      caches: ['localStorage'],
      // Also rewrites a regional code an earlier visit cached in localStorage.
      convertDetectedLanguage: (lng: string) => lng.split('-')[0].toLowerCase(),
      lookupLocalStorage: 'i18nextLng',
    },
  })

/**
 * The texts a signed-in person's screens may ask for at any moment. Loaded before the app learns who
 * is signed in, because a component that has to wait for its texts blanks the whole page meanwhile
 * (the Suspense boundary sits above the layout). Never rejects: missing texts must not end a login.
 */
export async function loadSignedInTexts(isAdmin: boolean): Promise<void> {
  try {
    await i18n.loadNamespaces(isAdmin ? [...ON_DEMAND_NAMESPACES] : ['training', 'ascents'])
  } catch {
    // The component that needs them will ask again.
  }
}

export default i18n
