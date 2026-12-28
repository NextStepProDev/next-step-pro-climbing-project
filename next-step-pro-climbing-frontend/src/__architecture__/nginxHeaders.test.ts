import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * nginx's `add_header` inheritance, which reads as the opposite of what it does: a location with ANY
 * `add_header` of its own drops EVERY `add_header` inherited from the server block. `/assets/` added
 * one line for caching and silently shipped all JS and CSS without `nosniff` and without the CSP
 * (found by the 2026-10-18 audit). Nothing looks wrong in the file, so the rule is asserted here.
 *
 * A location that wants caching without that trap uses `expires` (which sets Cache-Control without
 * add_header) — see `location /`.
 */
const NGINX = join(__dirname, '..', '..', 'nginx.conf')

const REQUIRED = [
  'X-Frame-Options',
  'X-Content-Type-Options',
  'Referrer-Policy',
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'Permissions-Policy',
  'Cross-Origin-Opener-Policy',
]

function locations(source: string): { name: string; body: string }[] {
  const found: { name: string; body: string }[] = []
  const pattern = /location\s+([^{]+)\{/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source)) !== null) {
    let depth = 1
    let i = pattern.lastIndex
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++
      if (source[i] === '}') depth--
      i++
    }
    found.push({ name: match[1].trim(), body: source.slice(pattern.lastIndex, i - 1) })
  }
  return found
}

describe('nginx security headers', () => {
  const source = readFileSync(NGINX, 'utf8').replace(/^\s*#.*$/gm, '')

  it('finds the locations it guards', () => {
    expect(locations(source).some((l) => l.name === '/assets/')).toBe(true)
  })

  it('repeats every security header in a location that adds a header of its own', () => {
    const offenders = locations(source)
      .filter((l) => /\badd_header\b/.test(l.body))
      .flatMap((l) => REQUIRED.filter((h) => !l.body.includes(h)).map((h) => `${l.name}: missing ${h}`))
    expect(offenders).toEqual([])
  })

  // Hiding it would take the "sandbox" off private training files.
  it('never hides the CSP the backend sends', () => {
    expect(source).not.toMatch(/proxy_hide_header\s+Content-Security-Policy/i)
  })

  // The same inheritance trap as add_header: one of its own drops the whole server-level list.
  it('hides duplicated backend headers only at server level', () => {
    expect(locations(source).filter((l) => /\bproxy_hide_header\b/.test(l.body)).map((l) => l.name)).toEqual([])
  })

  // Without a kept-alive upstream every proxied request opened a new connection that nginx
  // closed itself, holding a local port in TIME_WAIT for 60 s: ~470 req/s to the backend, then
  // 502 "Address not available" (measured 2026-12-04 with the real backend image).
  it('proxies to the backend only through the kept-alive upstream', () => {
    expect(source).toMatch(/upstream\s+nsp_backend\s*\{[^}]*\bkeepalive\s+\d+;[^}]*\bkeepalive_timeout\s+[1-4]s;/)
    const offenders = locations(source)
      .filter((l) => /\bproxy_pass\b/.test(l.body))
      .filter(
        (l) =>
          !/proxy_pass\s+http:\/\/nsp_backend[/;]/.test(l.body) ||
          !/proxy_http_version\s+1\.1;/.test(l.body) ||
          !/proxy_set_header\s+Connection\s+"";/.test(l.body),
      )
      .map((l) => l.name)
    expect(offenders).toEqual([])
  })

  it('never passes a client-chosen X-Forwarded-Host to the backend', () => {
    const proxied = locations(source).filter((l) => /\bproxy_pass\b/.test(l.body) && /proxy_set_header\s+Host/.test(l.body))
    const offenders = proxied.filter((l) => !/proxy_set_header\s+X-Forwarded-Host\s+\$host;/.test(l.body)).map((l) => l.name)
    expect(offenders).toEqual([])
  })
})
