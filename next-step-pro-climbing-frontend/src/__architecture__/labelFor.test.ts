import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Every `<label>` names a form field: either through `htmlFor` or by wrapping the field itself.
 *
 * A label sitting next to its input without `htmlFor` looks right on screen, which is why it goes
 * unnoticed. To a screen reader the field has no name at all ("edit text, blank"), and clicking the
 * label does not focus the field. 91 labels in this app shipped like that, client forms included.
 * Text that only heads a group of controls (each with its own name) is not a label: use a `<span>`.
 */

const SRC = join(__dirname, '..')

function sourceFiles(dir: string = SRC): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name !== '__architecture__' && name !== 'test') out.push(...sourceFiles(full))
    } else if (name.endsWith('.tsx') && !name.endsWith('.test.tsx')) {
      out.push(full)
    }
  }
  return out
}

const sources: Record<string, string> = Object.fromEntries(
  sourceFiles().map(file => [relative(SRC, file), readFileSync(file, 'utf8')]),
)

/** Strips comments so commentary about labels never trips the gate. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

/**
 * A wrapped field: a native control, a component (capitalised tag) that renders one, or `{children}`
 * in a wrapper such as `<Field>` whose callers pass the control in.
 */
const WRAPS_A_FIELD = /<(input|select|textarea|[A-Z])|\{children\}/

export function unlinkedLabels(source: string): string[] {
  const found: string[] = []
  for (const match of stripComments(source).matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)) {
    const [whole, attributes, content] = match
    if (/\bhtmlFor=/.test(attributes) || WRAPS_A_FIELD.test(content)) continue
    found.push(whole.replace(/\s+/g, ' ').slice(0, 120))
  }
  return found
}

describe('form labels', () => {
  it('ties every label to its field', () => {
    const offenders = Object.entries(sources)
      .flatMap(([path, source]) => unlinkedLabels(source).map(label => `${path}: ${label}`))

    expect(
      offenders,
      `A <label> without htmlFor that does not wrap its field leaves the field unnamed for screen ` +
        `readers. Add htmlFor + id, wrap the field, or use a <span> for a heading over several controls.\n` +
        offenders.join('\n'),
    ).toEqual([])
  })

  it('recognises the shapes it is meant to catch and allow', () => {
    expect(unlinkedLabels('<label className="x">{t("a")}</label><input />')).toHaveLength(1)
    expect(unlinkedLabels('<label htmlFor="a">{t("a")}</label><input id="a" />')).toEqual([])
    expect(unlinkedLabels('<label className="x"><input type="checkbox" /> {t("a")}</label>')).toEqual([])
    expect(unlinkedLabels('<label>\n  <Checkbox />\n</label>')).toEqual([])
    expect(unlinkedLabels('<label className="x"><span>{label}</span>{children}</label>')).toEqual([])
  })

  it('sees the files it is meant to guard', () => {
    // A glob that silently matches nothing would make the gate above pass forever.
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })
})
