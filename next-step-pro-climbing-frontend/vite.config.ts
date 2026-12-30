import { readFileSync } from 'fs'
import { resolve } from 'path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const version = (() => {
  try {
    return readFileSync(resolve(__dirname, '../VERSION'), 'utf-8').trim()
  } catch {
    return process.env.VITE_APP_VERSION ?? 'dev'
  }
})()

export default defineConfig({
  // Polish typography: our JSX runtime (src/jsx/) glues one-letter words to
  // the next word. The alias gives it a package-like name, which
  // jsxImportSource requires; tsconfig.app.json maps the same name for types.
  plugins: [react({ jsxImportSource: '@typography/jsx' }), tailwindcss()],
  resolve: {
    alias: {
      '@typography/jsx': fileURLToPath(new URL('./src/jsx', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: ['e2e/**', 'node_modules/**'],
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    rollupOptions: {
      output: {
        // Vite 8 bundles with Rolldown, which only accepts the function form of
        // manualChunks. Order matters: more specific packages are matched before
        // the generic react/* fallthrough (e.g. react-i18next -> i18n, not vendor).
        manualChunks: (id) => {
          // Everything a visitor reads in one language is one file; the rest stays split
          // (ON_DEMAND_NAMESPACES in src/i18n.ts).
          const locale = /\/src\/locales\/([a-z]{2})\/(\w+)\.json$/.exec(id)
          if (locale) {
            return ['admin', 'training', 'ascents'].includes(locale[2]) ? undefined : `texts-${locale[1]}`
          }
          if (!id.includes('node_modules')) return
          if (id.includes('@tanstack')) return 'query'
          if (id.includes('i18next')) return 'i18n'
          if (id.includes('lucide-react')) return 'icons'
          if (id.includes('date-fns')) return 'dates'
          if (
            id.includes('react-router') ||
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('scheduler')
          ) {
            return 'vendor'
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/oauth2': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/login/oauth2': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
