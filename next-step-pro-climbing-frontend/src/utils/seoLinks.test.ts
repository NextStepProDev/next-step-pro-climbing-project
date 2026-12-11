import { describe, expect, it } from 'vitest'
import { isIndexablePath, languageNeutralLinks, translatedRecordLinks } from './seoLinks'

const BASE = 'https://nextsteppro.pl'

describe('languageNeutralLinks', () => {
  it('should make each language URL canonical to itself, not to the bare URL', () => {
    // The old canonical pointed ?language=en at /kursy, which told Google the English page was a copy.
    expect(languageNeutralLinks('/kursy', 'en').canonical).toBe(`${BASE}/kursy?language=en`)
    expect(languageNeutralLinks('/kursy', 'es').canonical).toBe(`${BASE}/kursy?language=es`)
  })

  it('should keep the bare URL canonical to itself as the locale-adaptive default', () => {
    expect(languageNeutralLinks('/kursy', null).canonical).toBe(`${BASE}/kursy`)
    expect(languageNeutralLinks('/kursy', 'de').canonical).toBe(`${BASE}/kursy`)
  })

  it('should list all three languages plus the bare URL as x-default, whichever one is open', () => {
    const expected = [
      { hrefLang: 'pl', href: `${BASE}/?language=pl` },
      { hrefLang: 'en', href: `${BASE}/?language=en` },
      { hrefLang: 'es', href: `${BASE}/?language=es` },
      { hrefLang: 'x-default', href: `${BASE}/` },
    ]
    expect(languageNeutralLinks('/', 'pl').alternates).toEqual(expected)
    expect(languageNeutralLinks('/', null).alternates).toEqual(expected)
  })
})

describe('translatedRecordLinks', () => {
  it('should pin the canonical to the record language, so the interface matches the content', () => {
    expect(translatedRecordLinks({ path: '/kursy/a', language: 'pl' }).canonical)
      .toBe(`${BASE}/kursy/a?language=pl`)
  })

  it('should name every translation and use the English one as x-default', () => {
    const links = translatedRecordLinks(
      { path: '/kursy/a', language: 'pl' },
      [
        { path: '/kursy/a', language: 'pl' },
        { path: '/kursy/b', language: 'en' },
        { path: '/kursy/c', language: 'es' },
      ],
    )
    expect(links.alternates).toEqual([
      { hrefLang: 'pl', href: `${BASE}/kursy/a?language=pl` },
      { hrefLang: 'en', href: `${BASE}/kursy/b?language=en` },
      { hrefLang: 'es', href: `${BASE}/kursy/c?language=es` },
      { hrefLang: 'x-default', href: `${BASE}/kursy/b?language=en` },
    ])
  })

  it('should emit no alternates for a record without translations', () => {
    expect(translatedRecordLinks({ path: '/kursy/a', language: 'pl' }, [{ path: '/kursy/a', language: 'pl' }]).alternates)
      .toEqual([])
  })

  it('should leave out x-default when there is no English translation', () => {
    const links = translatedRecordLinks({ path: '/kursy/a', language: 'pl' }, [{ path: '/kursy/c', language: 'es' }])
    expect(links.alternates.map(a => a.hrefLang)).toEqual(['pl', 'es'])
  })
})

describe('isIndexablePath', () => {
  it.each(['/', '/kursy', '/kursy/abc', '/aktualnosci/abc', '/team/instruktorzy/x', '/faq', '/calendar'])(
    'should let %s be indexed', path => {
      expect(isIndexablePath(path)).toBe(true)
    },
  )

  it.each(['/login', '/register', '/resend-verification', '/reset-password', '/settings', '/admin/users', '/kursyx', '/nonsense'])(
    'should keep %s out of the index', path => {
      expect(isIndexablePath(path)).toBe(false)
    },
  )
})
