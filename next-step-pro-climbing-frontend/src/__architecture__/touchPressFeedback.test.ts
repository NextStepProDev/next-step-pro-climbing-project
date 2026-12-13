import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Every button must answer a tap on touch screens, and the rule doing it must stay intact.
 *
 * Almost all plain `<button>`s in the app carry `hover:` styles only, and Tailwind 4 gates
 * `hover:` behind `@media (hover: hover)` — so on a phone a tap changed nothing on screen. One
 * unlayered rule in `index.css` gives them all a press state; this gate pins the parts of it that
 * can be lost without anything looking wrong on a desktop, which is where it would be edited:
 *
 * 1. **Wrapping it in `@layer`** — `opacity-*` utilities would then win and the dim disappears.
 * 2. **Dropping `:not(:disabled)`** — a disabled button would look pressable.
 * 3. **Dropping the `active:` opt-out** — `<Button>` and the hand-tuned buttons would dim AND
 *    scale, a double animation on every primary action.
 * 4. **Adding `transition` to it** — unlayered, it replaces the element's own transition list.
 * 5. **Losing the `data-press="off"` opt-out** — calendar tiles drag on a long press (pointer
 *    events, not `draggable`), so iOS would hold them dimmed for the whole hold and stack the dim
 *    with the drag fade.
 */
const CSS = join(__dirname, '..', 'index.css')

/** Comments stripped first, so prose about the rule can never satisfy (or break) the gate. */
function source(): string {
  return readFileSync(CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Bodies of every `@media (pointer: coarse) { … }` block, with their start index. */
function coarseBlocks(css: string): Array<{ start: number; body: string }> {
  const blocks: Array<{ start: number; body: string }> = []
  const re = /@media\s*\(\s*pointer:\s*coarse\s*\)\s*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(css)) !== null) {
    const open = m.index + m[0].length - 1
    let depth = 0
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}' && --depth === 0) {
        blocks.push({ start: m.index, body: css.slice(open + 1, i) })
        break
      }
    }
  }
  return blocks
}

/** Ranges covered by every `@layer … { … }` block in the file. */
function layerRanges(css: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  const re = /@layer\b[^{;]*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(css)) !== null) {
    const open = m.index + m[0].length - 1
    let depth = 0
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}' && --depth === 0) {
        ranges.push([m.index, i])
        break
      }
    }
  }
  return ranges
}

/** The `{ selector } { declarations }` rule that styles a pressed button, inside a coarse block. */
function pressRule(css: string): { start: number; selector: string; declarations: string } | null {
  for (const block of coarseBlocks(css)) {
    const re = /([^{}]+)\{([^{}]*)\}/g
    let m: RegExpExecArray | null
    while ((m = re.exec(block.body)) !== null) {
      const selector = m[1].trim()
      if (/\bbutton\b/.test(selector) && /:active\s*$/.test(selector)) {
        return { start: block.start, selector, declarations: m[2] }
      }
    }
  }
  return null
}

describe('touch press feedback', () => {
  it('gives buttons a visible pressed state on a coarse pointer', () => {
    const rule = pressRule(source())
    expect(rule).not.toBeNull()
    expect(rule!.declarations).toMatch(/opacity:\s*0?\.\d+/)
  })

  it('leaves disabled buttons and buttons with their own press styling alone', () => {
    const rule = pressRule(source())!
    expect(rule.selector).toContain(':not(:disabled)')
    expect(rule.selector).toContain(':not([class*="active:"])')
  })

  it('selects exactly the buttons that have no press feedback of their own', () => {
    // `:active` is stripped: jsdom cannot press, but the rest of the selector is what decides
    // WHICH buttons dim, and a typo in an attribute selector would otherwise pass every check above.
    const selector = pressRule(source())!.selector.replace(/:active\s*$/, '')
    // The architecture project compiles without the DOM lib, so the jsdom global is typed here.
    type Probe = { matches(selector: string): boolean }
    type Host = { innerHTML: string; firstElementChild: Probe | null }
    const { document } = globalThis as unknown as { document: { createElement(tag: string): Host } }
    const make = (html: string) => {
      const host = document.createElement('div')
      host.innerHTML = html
      return host.firstElementChild!
    }

    expect(make('<button class="p-2 hover:bg-surface-800 transition-colors">x</button>').matches(selector)).toBe(true)
    expect(make('<div role="button">x</div>').matches(selector)).toBe(true)

    expect(make('<button class="enabled:active:scale-95">x</button>').matches(selector)).toBe(false)
    expect(make('<button class="hover:bg-surface-800" disabled>x</button>').matches(selector)).toBe(false)
    expect(make('<div role="button" aria-disabled="true">x</div>').matches(selector)).toBe(false)
    expect(make('<button data-press="off">x</button>').matches(selector)).toBe(false)
    expect(make('<button draggable="true">x</button>').matches(selector)).toBe(false)
    expect(make('<button class="opacity-0 group-hover:opacity-100">x</button>').matches(selector)).toBe(false)
  })

  it('does not override the element transition list', () => {
    const rule = pressRule(source())!
    expect(rule.declarations).not.toMatch(/\btransition\b/)
  })

  it('keeps the rule unlayered, which is the only reason it beats the opacity utilities', () => {
    const css = source()
    const rule = pressRule(css)!
    const inside = layerRanges(css).some(([from, to]) => rule.start > from && rule.start < to)
    expect(inside).toBe(false)
  })
})
