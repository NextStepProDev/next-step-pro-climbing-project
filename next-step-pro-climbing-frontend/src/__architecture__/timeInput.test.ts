import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * `TimeScrollPicker` is how a time of day is picked; a raw `<input type="time">` is not allowed.
 *
 * On a computer the native field is a bare text box with nothing to pick from with the mouse:
 * Safari on macOS has no picker at all, Chrome hides one behind a small clock icon. Every time
 * field here already uses the wheels, which is exactly when a gate is cheapest — the twin apps
 * found the bare field in their forms only through manual testing. Same shape as `dateInput.test.ts`.
 */

const SRC_DIR = join(__dirname, '..')
const OWNER = join('components', 'ui', 'TimeScrollPicker.tsx')

function componentFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return componentFiles(path)
    // Tests may name the attribute while explaining what they simulate.
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : []
  })
}

/** Strips comments so commentary about time inputs never trips the gate. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

describe('time fields', () => {
  it('routes every time of day through TimeScrollPicker', () => {
    const offenders = componentFiles(SRC_DIR)
      .map((path) => relative(SRC_DIR, path))
      .filter((path) => /type=["']time["']/.test(stripComments(readFileSync(join(SRC_DIR, path), 'utf-8'))))

    expect(
      offenders,
      `A bare <input type="time"> gives a mouse nothing to pick from on a computer (Safari shows ` +
        `no picker at all). Use <TimeScrollPicker> from components/ui/TimeScrollPicker.\n` +
        offenders.join('\n'),
    ).toEqual([])
  })

  it('sees the files it is meant to guard', () => {
    // A walk that silently found nothing would make the gate above pass forever.
    const files = componentFiles(SRC_DIR).map((path) => relative(SRC_DIR, path))
    expect(files.length).toBeGreaterThan(50)
    expect(files).toContain(OWNER)
  })
})
