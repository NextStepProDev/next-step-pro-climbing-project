// Head-only prerendering for static/listing routes.
//
// Why: the app is a client-side SPA, so nginx serves the same generic index.html for every route.
// This gives the language-neutral routes their own <head> in the raw HTML: title, description,
// og: tags, <html lang>, canonical and hreflang. Body stays SPA-rendered.
//
// Each route is written four times, one file per URL Google may index:
//   dist/prerender/<route>.pl.html   for /<route>?language=pl   (and en, es)
//   dist/prerender/<route>.x.html    for the bare /<route>, the locale-adaptive x-default
// nginx picks the file from ?language= (map $prerender_lang in nginx.conf). The links follow the
// same rules as src/utils/seoLinks.ts (languageNeutralLinks) and the backend sitemap; the
// architecture test prerender.test.ts holds the three together.
//
// ⚠️ dist/index.html is NOT rewritten and must never carry a canonical. nginx serves it for every
// path without a file of its own (course, article, team member, login, unknown paths). This script
// once wrote the home page's head into it, so every one of those pages declared the home page as
// its canonical before React added the right one: two contradicting canonicals on every detail page.
//
// ⚠️ Injected tags carry data-prerendered, and main.tsx removes every such tag before the first
// render. react-helmet-async on React 19 renders native tags and adopts nothing already in <head>,
// so without that the page ends up with two canonicals, two hreflang sets and two descriptions.
//
// Resilient by design: any failure logs a warning and leaves the SPA fallback intact
// (exit code stays 0 so the build never breaks).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SITE_NAME = 'Next Step Pro Climbing'
export const BASE_URL = 'https://nextsteppro.pl'
export const LANGS = ['pl', 'en', 'es']
// File suffix for the bare URL (no ?language=); must match the map default in nginx.conf.
export const BARE = 'x'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

function escapeAttr(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeText(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// path -> meta read from that language's locale files. Keys mirror the <PageHead> props on each page.
export const ROUTES = [
  { path: '/', meta: l => ({ title: null, description: l.home.metaDescription }) },
  { path: '/calendar', meta: l => ({ title: l.calendar.title, description: l.calendar.metaDescription }) },
  { path: '/kursy', meta: l => ({ title: l.common.courses.title, description: l.common.courses.metaDescription }) },
  { path: '/aktualnosci', meta: l => ({ title: l.common.news.title, description: l.common.news.metaDescription }) },
  { path: '/team/instruktorzy', meta: l => ({ title: l.common.team.instructors, description: l.common.team.instructorsMetaDescription }) },
  { path: '/team/zawodnicy', meta: l => ({ title: l.common.team.competitors, description: l.common.team.competitorsMetaDescription }) },
  { path: '/galeria', meta: l => ({ title: l.common.gallery.title, description: l.common.gallery.metaDescription }) },
  { path: '/filmy', meta: l => ({ title: l.common.videos.title, description: l.common.videos.metaDescription }) },
  { path: '/kontakt', meta: l => ({ title: l.common.contact.title, description: l.common.contact.metaDescription }) },
  { path: '/faq', meta: l => ({ title: 'FAQ', description: l.faq.metaDescription }) },
]

/** Same rules as languageNeutralLinks in src/utils/seoLinks.ts. `lang` null = the bare URL. */
export function linksFor(path, lang) {
  const bare = `${BASE_URL}${path}`
  return {
    canonical: lang ? `${bare}?language=${lang}` : bare,
    alternates: [
      ...LANGS.map(l => ({ hrefLang: l, href: `${bare}?language=${l}` })),
      { hrefLang: 'x-default', href: bare },
    ],
  }
}

/** Where the variant is written, relative to dist/. nginx: /prerender$uri.$prerender_lang.html */
export function outputPath(path, lang) {
  const name = path === '/' ? 'index' : path.replace(/^\//, '')
  return `prerender/${name}.${lang ?? BARE}.html`
}

/**
 * The template with the route's head. `lang` null = the bare URL: Polish text (the school's own
 * language) under the x-default links.
 */
export function renderRoute(template, { path, title, description }, lang) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME
  const links = linksFor(path, lang)
  const desc = description ?? ''

  let html = template
  html = html.replace(/<html lang="[^"]*"/, `<html lang="${lang ?? 'pl'}"`)
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeText(fullTitle)}</title>`)
  html = html.replace(
    /<meta data-prerendered name="description" content="[^"]*"\s*\/?>/,
    `<meta data-prerendered name="description" content="${escapeAttr(desc)}" />`,
  )
  html = html.replace(
    /<meta data-prerendered property="og:title" content="[^"]*"\s*\/?>/,
    `<meta data-prerendered property="og:title" content="${escapeAttr(fullTitle)}" />`,
  )
  html = html.replace(
    /<meta data-prerendered property="og:description" content="[^"]*"\s*\/?>/,
    `<meta data-prerendered property="og:description" content="${escapeAttr(desc)}" />`,
  )

  let inject = `    <meta data-prerendered property="og:url" content="${escapeAttr(links.canonical)}" />\n`
  inject += `    <link data-prerendered rel="canonical" href="${escapeAttr(links.canonical)}" />\n`
  for (const alt of links.alternates) {
    inject += `    <link data-prerendered rel="alternate" hreflang="${alt.hrefLang}" href="${escapeAttr(alt.href)}" />\n`
  }
  return html.replace('</head>', `${inject}  </head>`)
}

export function loadLocales(lang) {
  const read = name => JSON.parse(readFileSync(join(root, 'src', 'locales', lang, `${name}.json`), 'utf-8'))
  return { home: read('home'), calendar: read('calendar'), faq: read('faq'), common: read('common') }
}

function main() {
  try {
    const template = readFileSync(join(root, 'dist', 'index.html'), 'utf-8')
    const locales = Object.fromEntries(LANGS.map(l => [l, loadLocales(l)]))

    let written = 0
    for (const route of ROUTES) {
      for (const lang of [...LANGS, null]) {
        const meta = route.meta(locales[lang ?? 'pl'])
        const outFile = join(root, 'dist', outputPath(route.path, lang))
        mkdirSync(dirname(outFile), { recursive: true })
        writeFileSync(outFile, renderRoute(template, { path: route.path, ...meta }, lang), 'utf-8')
        written++
      }
    }
    console.log(`[prerender] generated ${written} static route page(s)`)
  } catch (err) {
    console.warn(`[prerender] skipped (SPA fallback kept): ${err?.message ?? err}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
