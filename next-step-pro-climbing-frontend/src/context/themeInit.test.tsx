/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ThemeProvider } from './ThemeContext'
import script from '../../public/theme-init.js?raw'

/**
 * public/theme-init.js sets the theme before the first paint, ThemeContext a moment later. Whenever
 * the two disagree the visitor sees a flash: a first visit under a light system got light, then dark.
 */
describe('theme-init.js agrees with ThemeContext', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.unstubAllGlobals()
    delete document.documentElement.dataset.theme
  })

  const stored = [null, 'light', 'dark', 'system', 'nonsense']
  it.each(stored.flatMap((s) => [true, false].map((light) => [s, light] as const)))(
    'stored %s, light system %s',
    (choice, light) => {
      vi.stubGlobal('matchMedia', () => ({ matches: light, addEventListener() {}, removeEventListener() {} }))
      if (choice) localStorage.setItem('nsp-theme', choice)

      new Function(script)()
      const first = document.documentElement.dataset.theme
      render(<ThemeProvider>{null}</ThemeProvider>)

      expect(first).toBe(document.documentElement.dataset.theme)
    },
  )
})
