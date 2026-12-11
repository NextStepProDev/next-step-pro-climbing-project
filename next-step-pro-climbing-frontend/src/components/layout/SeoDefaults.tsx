import { useEffect, useRef } from 'react'
import { Helmet } from 'react-helmet-async'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { isIndexablePath } from '../../utils/seoLinks'

// Head tags every page needs, whatever the page itself renders:
// - <html lang> follows the interface language. index.html hard-codes "pl", so a search engine
//   read every English and Spanish page as Polish.
// - noindex outside the public sections (login, password reset, account, admin, unknown paths).
export function SeoDefaults() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { i18n } = useTranslation()
  const navigateRef = useRef(navigate)
  useEffect(() => { navigateRef.current = navigate }, [navigate])

  // ⚠️ ?language= is read before the stored choice (it is how a link from Google opens the right
  // version). Left in the URL after the visitor picks another language, it would win again on the
  // next reload and quietly undo that choice.
  // Deferred and read from window.location, not the render's location: pages listen to the same
  // event and navigate too (TeamPage rewrites ?lang= from its own stale copy of the query), so
  // running first would see the param put right back. ⚠️ The pending clean-up is NOT cancelled
  // when the effect re-runs: a language change re-runs it before the timer fires (measured in a
  // driven browser), and cancelling there made the whole clean-up a no-op.
  useEffect(() => {
    const dropStaleLanguageParam = (lng: string) => {
      setTimeout(() => {
        const params = new URLSearchParams(window.location.search)
        const fromUrl = params.get('language')
        if (!fromUrl || fromUrl === lng) return
        params.delete('language')
        const search = params.toString()
        navigateRef.current(
          { pathname: window.location.pathname, search: search ? `?${search}` : '', hash: window.location.hash },
          { replace: true, state: (window.history.state as { usr?: unknown } | null)?.usr },
        )
      }, 0)
    }
    i18n.on('languageChanged', dropStaleLanguageParam)
    return () => { i18n.off('languageChanged', dropStaleLanguageParam) }
  }, [i18n])

  return (
    <Helmet htmlAttributes={{ lang: i18n.resolvedLanguage ?? i18n.language }}>
      {!isIndexablePath(pathname) && <meta name="robots" content="noindex" />}
    </Helmet>
  )
}
