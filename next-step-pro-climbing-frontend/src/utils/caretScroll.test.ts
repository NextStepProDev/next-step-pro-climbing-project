import { afterEach, describe, expect, it, vi } from 'vitest'

import { scrollCaretIntoView } from './caretScroll'

// jsdom has no layout, so the geometry is stubbed: a field 100 px tall with 300 px of text and
// 10 px padding, and a caret line whose position the mirror marker reports.
function field(markerTop: number, scrollTop: number) {
  const ta = document.createElement('textarea')
  ta.value = 'x'.repeat(50)
  ta.style.paddingTop = '10px'
  ta.style.paddingBottom = '10px'
  Object.defineProperty(ta, 'scrollHeight', { value: 300 })
  Object.defineProperty(ta, 'clientHeight', { value: 100 })
  Object.defineProperty(ta, 'clientWidth', { value: 400 })
  ta.scrollTop = scrollTop
  // Attached, or jsdom computes no padding for it.
  document.body.appendChild(ta)
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(markerTop)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
  return ta
}

describe('scrollCaretIntoView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('scrolls down when the caret line sits under the bottom edge', () => {
    // Line 200-220, visible 0-100: bottom + padding (230) must end at the field's bottom.
    const ta = field(200, 0)
    scrollCaretIntoView(ta)
    expect(ta.scrollTop).toBe(130)
  })

  it('scrolls up when the caret line sits above the top edge', () => {
    const ta = field(50, 150)
    scrollCaretIntoView(ta)
    expect(ta.scrollTop).toBe(40)
  })

  it('leaves the scroll alone when the caret line is already visible', () => {
    const ta = field(60, 20)
    scrollCaretIntoView(ta)
    expect(ta.scrollTop).toBe(20)
  })

  it('leaves no mirror behind in the document', () => {
    const ta = field(200, 0)
    scrollCaretIntoView(ta)
    expect([...document.body.children]).toEqual([ta])
  })
})
