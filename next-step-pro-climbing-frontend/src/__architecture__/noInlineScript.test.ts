/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'

/**
 * nginx.conf sends `script-src 'self'`: the browser refuses an inline script without a sound. The
 * theme script was one from May to December 2026, so a light-theme visitor saw a dark flash first.
 */
describe('index.html under the Content-Security-Policy', () => {
  it('has no inline script', () => {
    const scripts = html.match(/<script[^>]*>/g) ?? []
    expect(scripts.filter((tag) => !tag.includes('src='))).toEqual([])
  })

  it('sets the theme before the app loads', () => {
    expect(html).toContain('<script src="/theme-init.js"></script>')
    expect(html.indexOf('/theme-init.js')).toBeLessThan(html.indexOf('/src/main.tsx'))
  })
})
