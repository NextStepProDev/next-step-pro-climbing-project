import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The gap around the caret in a textarea is kept by two mechanisms, and they must agree.
 *
 * The browser scrolls after plain typing and respects `scroll-padding` from index.css; our own
 * `scrollCaretIntoView` scrolls after edits the code makes (a list continued on Enter). With
 * different numbers nothing fails - the text just jumps by the difference on the first letter
 * typed after such an edit.
 *
 * The rule has to be in px: the helper counts in px, and a `rem` value grows with the reader's
 * browser font size, so the two would agree only at the default 16 px.
 */
const source = (...path: string[]) =>
  readFileSync(join(__dirname, '..', ...path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

describe('textarea caret gap', () => {
  it('should be the same in index.css and in utils/caretScroll', () => {
    const rule = source('index.css').match(/textarea\s*\{\s*scroll-padding-block:\s*min\(([\d.]+)px,\s*([\d.]+)%\)/)
    expect(rule, 'index.css has no `textarea { scroll-padding-block: min(<px>, <%>) }`').not.toBeNull()

    const helper = source('utils', 'caretScroll.ts')
    const constant = (name: string) => Number(helper.match(new RegExp(`const ${name} = ([\\d.]+)`))?.[1])
    expect(constant('FIELD_GAP_MAX')).toBe(Number(rule![1]))
    expect(constant('FIELD_GAP_SHARE')).toBe(Number(rule![2]) / 100)
  })
})
