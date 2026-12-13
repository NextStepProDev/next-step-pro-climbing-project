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

  // Caret line 60-80 in a field scrolled by 20, so 40-60 below the field's top edge.
  const rectAt = (top: number) => ({ top }) as DOMRect

  it('scrolls a modal body when the field reaches past its bottom edge', () => {
    const ta = field(60, 20)
    const modal = document.createElement('div')
    modal.style.overflowY = 'auto'
    Object.defineProperty(modal, 'scrollHeight', { value: 1000 })
    Object.defineProperty(modal, 'clientHeight', { value: 200 })
    modal.getBoundingClientRect = () => rectAt(0)
    modal.appendChild(ta)
    document.body.appendChild(modal)
    ta.getBoundingClientRect = () => rectAt(300)
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})

    scrollCaretIntoView(ta)

    // Line bottom at 360 on screen, modal shows 0-200: 160 over, plus the 8 px gap.
    expect(modal.scrollTop).toBe(168)
  })

  it('scrolls the page when the field reaches below the screen', () => {
    const ta = field(60, 20)
    ta.getBoundingClientRect = () => rectAt(1000)
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})

    scrollCaretIntoView(ta)

    // Line bottom at 1060, jsdom's window is 768 tall: 292 over, plus the 8 px gap.
    expect(scrollBy).toHaveBeenCalledWith(0, 300)
  })

  it('scrolls the page up when the caret line sits above the screen', () => {
    const ta = field(60, 20)
    ta.getBoundingClientRect = () => rectAt(-500)
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})

    scrollCaretIntoView(ta)

    // Line top at -460: 460 above the screen, plus the 8 px gap.
    expect(scrollBy).toHaveBeenCalledWith(0, -468)
  })

  it('leaves the page alone when the caret line is on screen', () => {
    const ta = field(60, 20)
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})

    scrollCaretIntoView(ta)

    expect(scrollBy).not.toHaveBeenCalled()
  })
})
