import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * `fetchApi` is the only place allowed to call `fetch` directly.
 *
 * Nine multipart uploads used to hand-roll their own `fetch`, and so silently opted out of
 * everything fetchApi provides: the 401 refresh (an upload attempted after the access token
 * expired just failed), the 5xx retry that carries requests across a redeploy, the 30 s timeout,
 * and shared error normalisation. Nothing about a raw `fetch` looks wrong at the call site, which
 * is why the duplication survived several reviews — hence this gate rather than vigilance.
 */

const SRC = join(__dirname, '..')
const API_DIR = join(SRC, 'api')

/**
 * Every production source file, not only `api/`: the gate used to scan just that folder, so a
 * page that hand-rolled its own request (CalendarPage's unload revert, with a hard-coded `/api`
 * prefix and no token refresh) passed it untouched.
 */
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '__architecture__' || entry === 'test') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full))
    } else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

/**
 * client.ts owns the real fetch inside fetchApi plus `revertSlotMoveOnUnload`, which must send
 * synchronously during `beforeunload` (see its comment); auth.ts owns one for the refresh call,
 * which cannot go through fetchApi without recursing through the refresh itself.
 */
const ALLOWANCE: Record<string, number> = {
  'api/client.ts': 2,
  'api/auth.ts': 1,
}

/** `fetch(` occurrences, ignoring comments so commentary about fetch never trips the gate. */
function countFetchCalls(source: string): number {
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  return (withoutComments.match(/(?<![.\w])fetch\s*\(/g) ?? []).length
}

describe('api layer', () => {
  it('routes every request through fetchApi', () => {
    const offenders: string[] = []

    const files = sourceFiles(SRC)
    expect(files.length, 'Found almost no source files — the gate broke').toBeGreaterThan(100)

    for (const file of files) {
      const source = readFileSync(file, 'utf-8')
      const calls = countFetchCalls(source)
      const name = relative(SRC, file)
      const allowance = ALLOWANCE[name] ?? 0

      if (calls > allowance) {
        offenders.push(`${name}: ${calls} raw fetch() call(s), expected at most ${allowance}`)
      }
    }

    expect(
      offenders,
      `Raw fetch() bypasses fetchApi and therefore loses 401 refresh, 5xx retry, the 30 s timeout ` +
        `and error normalisation. Use fetchApi, or uploadApi for multipart bodies.\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('keeps a fetchApi-based helper for multipart uploads', () => {
    // Uploads need FormData left untouched so the browser sets its own boundary; uploadApi is how
    // that happens without reintroducing a bespoke fetch per call site.
    const client = readFileSync(join(API_DIR, 'client.ts'), 'utf-8')

    expect(client).toContain('async function uploadApi')
    expect(client).toMatch(/uploadApi[\s\S]{0,400}fetchApi</)
  })
})
