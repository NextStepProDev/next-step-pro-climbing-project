// Types for prerender.mjs, so the architecture test can import it under strict TypeScript.

interface Locales {
  home: Record<string, unknown>
  calendar: Record<string, unknown>
  faq: Record<string, unknown>
  common: Record<string, unknown>
}

interface RouteMeta {
  title: string | null
  description: string | undefined
}

export const BASE_URL: string
export const LANGS: string[]
export const BARE: string
export const ROUTES: { path: string; meta: (locales: Locales) => RouteMeta }[]
export function linksFor(
  path: string,
  lang: string | null,
): { canonical: string; alternates: { hrefLang: string; href: string }[] }
export function outputPath(path: string, lang: string | null): string
export function renderRoute(
  template: string,
  route: { path: string; title: string | null; description: string | undefined },
  lang: string | null,
): string
export function loadLocales(lang: string): Locales
