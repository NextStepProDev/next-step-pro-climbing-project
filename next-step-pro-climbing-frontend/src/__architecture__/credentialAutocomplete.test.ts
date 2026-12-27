import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A password, e-mail or phone field has to say what it is (`autoComplete`). Without it a password
 * manager guesses from the markup: it offered the OLD password in the "new password" field and did
 * not offer to save the new one.
 */
const SRC = join(__dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : []
  })
}

function credentialInputs() {
  return sources(SRC).flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('<input')
      .slice(1)
      .map((rest) => rest.slice(0, rest.indexOf('/>')))
      .filter((tag) => /type="(password|email|tel)"/.test(tag))
      .map((tag) => ({ file: path.slice(SRC.length + 1), tag })),
  )
}

describe('credential fields', () => {
  it('should find the fields it guards', () => {
    expect(credentialInputs().length).toBeGreaterThan(10)
  })

  it('should all declare autoComplete', () => {
    const silent = credentialInputs().filter(({ tag }) => !tag.includes('autoComplete='))

    expect(silent.map(({ file, tag }) => `${file}: ${/id="[^"]+"|type="[^"]+"/.exec(tag)?.[0]}`)).toEqual([])
  })
})
