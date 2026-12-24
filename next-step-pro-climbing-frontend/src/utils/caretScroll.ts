/** Box and text properties that decide where the field wraps its lines. */
const MIRRORED = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'lineHeight',
  'textTransform',
  'wordSpacing',
  'textIndent',
  'tabSize',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'overflowWrap',
  'wordBreak',
] as const

/** Breathing room kept between the caret line and the edge of a container or the screen. */
const EDGE_GAP = 8

/**
 * Breathing room kept between the caret line and the field's own edge: at most this many pixels,
 * and never more than this share of the field's height. ⚠️ The same numbers as the
 * `scroll-padding-block` of `textarea` in index.css, which covers the scrolls the browser does
 * itself. When the two differ, the text jumps on the first letter typed after an edit made here;
 * __architecture__/textareaCaretGap.test.ts compares them.
 */
const FIELD_GAP_MAX = 20
const FIELD_GAP_SHARE = 0.25

/**
 * Scrolls so the line holding a textarea's caret is visible: first inside the field, then in every
 * scrolling container around it (a modal body), then the page.
 *
 * Needed after every edit the CODE makes (list continuation on Enter, toolbar formatting): the
 * browser keeps the caret in view only for input it performed itself. After a programmatic value
 * change plus `setSelectionRange`, Chrome leaves every scroll where it was, so in a full field the
 * new `• ` line opened by Enter sat under the bottom edge - only a clipped caret showed, and it
 * looked like the cursor had moved "not quite" to the next line. The outer levels matter when the
 * field itself reaches past the visible area (a short laptop screen, a field dragged taller): the
 * line is inside the field, but the field's lower part is off screen.
 *
 * The caret has no geometry of its own in a textarea, so the text before it is laid out in an
 * invisible mirror with the same box and font, and a marker at its end gives the line's position.
 */
export function scrollCaretIntoView(ta: HTMLTextAreaElement): void {
  const style = getComputedStyle(ta)
  const { lineTop, lineBottom } = measureCaretLine(ta, style)

  if (ta.scrollHeight > ta.clientHeight) {
    // The last term is the room there is: in a one-row field a larger gap could not hold on both
    // sides, and consecutive edits would move the text up and down.
    const room = Math.max(0, (ta.clientHeight - (lineBottom - lineTop)) / 2)
    const gap = Math.min(FIELD_GAP_MAX, ta.clientHeight * FIELD_GAP_SHARE, room)
    if (lineTop - gap < ta.scrollTop) {
      ta.scrollTop = lineTop - gap
    } else if (lineBottom + gap > ta.scrollTop + ta.clientHeight) {
      ta.scrollTop = lineBottom + gap - ta.clientHeight
    }
  }

  // Where the line is on screen now. Outer scrolls move the field and the line together, so the
  // line's offset from the field's top stays valid for every level below.
  const offsetInField = (parseFloat(style.borderTopWidth) || 0) + lineTop - ta.scrollTop
  const lineHeight = lineBottom - lineTop
  const lineOnScreen = () => {
    const top = ta.getBoundingClientRect().top + offsetInField
    return { top, bottom: top + lineHeight }
  }

  for (let el = ta.parentElement; el && el !== document.body; el = el.parentElement) {
    const overflowY = getComputedStyle(el).overflowY
    if ((overflowY !== 'auto' && overflowY !== 'scroll') || el.scrollHeight <= el.clientHeight) continue
    const boxTop = el.getBoundingClientRect().top + el.clientTop
    const { top, bottom } = lineOnScreen()
    const shift = overshoot(top, bottom, boxTop, boxTop + el.clientHeight)
    if (shift !== 0) el.scrollTop += shift
  }

  // The page, measured against the VISUAL viewport, which on iOS excludes the on-screen keyboard.
  const viewport = window.visualViewport
  const visibleTop = viewport ? viewport.offsetTop : 0
  const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
  const { top, bottom } = lineOnScreen()
  const shift = overshoot(top, bottom, visibleTop, visibleBottom)
  if (shift !== 0) window.scrollBy(0, shift)
}

/** How far to scroll so [top, bottom] sits inside [viewTop, viewBottom]; 0 when it already does. */
function overshoot(top: number, bottom: number, viewTop: number, viewBottom: number): number {
  if (top < viewTop) return top - viewTop - EDGE_GAP
  if (bottom > viewBottom) return bottom - viewBottom + EDGE_GAP
  return 0
}

/** The caret line's top and bottom in the field's scroll coordinates (padding-edge origin). */
function measureCaretLine(ta: HTMLTextAreaElement, style: CSSStyleDeclaration) {
  const mirror = document.createElement('div')
  for (const prop of MIRRORED) mirror.style[prop] = style[prop]
  // clientWidth = the text area inside the borders and WITHOUT the scrollbar, so lines wrap
  // exactly where they wrap in the field.
  mirror.style.boxSizing = 'border-box'
  mirror.style.width = `${ta.clientWidth}px`
  mirror.style.whiteSpace = 'pre-wrap'
  mirror.style.position = 'absolute'
  mirror.style.visibility = 'hidden'
  mirror.style.top = '0'
  mirror.style.left = '-9999px'

  mirror.textContent = ta.value.slice(0, ta.selectionEnd)
  const marker = document.createElement('span')
  marker.textContent = '\u200B'
  // inline-block: its box is the whole line box (line-height), not just the glyph height, so the
  // measurement covers the line as the field draws it.
  marker.style.display = 'inline-block'
  mirror.appendChild(marker)
  document.body.appendChild(mirror)
  try {
    // Measured from the mirror's padding edge - the same origin as the field's scrollTop.
    const lineTop = marker.offsetTop
    return { lineTop, lineBottom: lineTop + marker.offsetHeight }
  } finally {
    mirror.remove()
  }
}
