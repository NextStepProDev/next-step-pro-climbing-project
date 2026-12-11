import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BARE, LANGS, ROUTES, linksFor, loadLocales, outputPath, renderRoute } from '../../scripts/prerender.mjs'
import { languageNeutralLinks } from '../utils/seoLinks'

/**
 * The canonical and hreflang links of a language-neutral page are written in three places: the
 * prerendered raw HTML (scripts/prerender.mjs + nginx.conf), the head React sets after rendering
 * (utils/seoLinks.ts) and the backend sitemap. Google ignores the annotations when they disagree,
 * and nothing on screen shows it, so they are held together here.
 *
 * The prerender once wrote the home page's canonical into index.html, the fallback nginx serves
 * for every path without a file of its own, and every course and article page declared itself a
 * copy of the home page in its raw HTML.
 */
const FRONTEND = join(__dirname, '..', '..')
const INDEX_HTML = readFileSync(join(FRONTEND, 'index.html'), 'utf-8')
const NGINX = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf-8')
const SITEMAP = readFileSync(
  join(FRONTEND, '..', 'next-step-pro-climbing-backend', 'src', 'main', 'java', 'pl', 'nextsteppro', 'climbing', 'api', 'sitemap', 'SitemapController.java'),
  'utf-8',
)
const VARIANTS: (string | null)[] = [...LANGS, null]

function tags(html: string, pattern: RegExp): string[] {
  return html.match(pattern) ?? []
}

describe('prerendered heads', () => {
  it('should keep the fallback index.html free of anything that names a URL', () => {
    const markup = INDEX_HTML.replace(/<!--[\s\S]*?-->/g, '')
    expect(markup).not.toMatch(/rel="canonical"/)
    expect(markup).not.toMatch(/hreflang/)
    expect(markup).not.toMatch(/og:url/)
  })

  it.each(ROUTES.flatMap(r => VARIANTS.map(lang => [r.path, lang] as const)))(
    'should give %s (%s) the same links React sets', (path, lang) => {
      expect(linksFor(path, lang)).toEqual(languageNeutralLinks(path, lang))
    },
  )

  it.each(ROUTES.flatMap(r => VARIANTS.map(lang => [r.path, lang ?? 'bare', r, lang] as const)))(
    'should render one removable canonical and the localized head for %s (%s)', (_path, _label, route, lang) => {
      const meta = route.meta(loadLocales(lang ?? 'pl'))
      const html = renderRoute(INDEX_HTML, { path: route.path, ...meta }, lang)
      const links = linksFor(route.path, lang)
      const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      const fullTitle = meta.title ? `${meta.title} | Next Step Pro Climbing` : 'Next Step Pro Climbing'

      // Attribute names are matched after whitespace: a lost space once glued the marker onto the
      // next attribute (data-prerenderedrel="canonical"), which a browser reads as no rel at all.
      const canonicals = tags(html, /<link\s[^>]*\brel="canonical"[^>]*>/g)
      expect(canonicals).toHaveLength(1)
      expect(canonicals[0]).toContain(` href="${links.canonical}"`)
      const alternates = tags(html, /<link\s[^>]*\srel="alternate"[^>]*>/g)
      expect(alternates).toHaveLength(links.alternates.length)
      // Without the marker main.tsx leaves these in place and React adds its own copy next to them.
      for (const tag of [...canonicals, ...alternates, ...tags(html, /<meta\s[^>]*\s(name="description"|property="og:[a-z]+")[^>]*>/g)]) {
        expect(tag).toMatch(/^<(link|meta) data-prerendered\s/)
      }
      expect(html).toContain(`<html lang="${lang ?? 'pl'}"`)
      // Each replacement matches the template by exact markup, so a reordered attribute in
      // index.html silently leaves the generic Polish text in place; every replaced tag is checked.
      expect(html).toContain(`<meta data-prerendered name="description" content="${attr(meta.description ?? '')}" />`)
      expect(html).toContain(`<meta data-prerendered property="og:title" content="${attr(fullTitle)}" />`)
      expect(html).toContain(`<meta data-prerendered property="og:description" content="${attr(meta.description ?? '')}" />`)
      expect(tags(html, /\sname="description"/g)).toHaveLength(1)
      expect(tags(html, /\sproperty="og:(title|description)"/g)).toHaveLength(2)
      expect(html).toContain(`<meta data-prerendered property="og:url" content="${links.canonical}" />`)
    },
  )

  it('should write the files where nginx looks for them', () => {
    expect(NGINX).toMatch(new RegExp(`map \\$arg_language \\$prerender_lang \\{[^}]*default ${BARE};`))
    for (const lang of LANGS) {
      expect(NGINX).toMatch(new RegExp(`map \\$arg_language \\$prerender_lang \\{[^}]*\\b${lang} ${lang};`))
    }
    expect(NGINX).toContain('try_files $uri /prerender$uri.$prerender_lang.html')
    expect(NGINX).toContain('try_files /prerender/index.$prerender_lang.html /index.html')
    expect(outputPath('/', 'en')).toBe('prerender/index.en.html')
    expect(outputPath('/team/zawodnicy', null)).toBe(`prerender/team/zawodnicy.${BARE}.html`)
  })

  it('should prerender exactly the pages the sitemap lists as language-neutral', () => {
    const inSitemap = [...SITEMAP.matchAll(/addLanguageNeutral\(sb, "([^"]+)"/g)].map(m => m[1])
    expect(inSitemap.length).toBeGreaterThan(0)
    expect(ROUTES.map(r => r.path).sort()).toEqual(inSitemap.sort())
  })
})
