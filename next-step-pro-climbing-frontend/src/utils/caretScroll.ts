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

/**
 * Scrolls a textarea so the line holding its caret is visible.
 *
 * Needed after every edit the CODE makes (list continuation on Enter, toolbar formatting): the
 * browser keeps the caret in view only for input it performed itself. After a programmatic value
 * change plus `setSelectionRange`, Chrome leaves the scroll where it was, so in a full field the
 * new `• ` line opened by Enter sat under the bottom edge - only a clipped caret showed, and it
 * looked like the cursor had moved "not quite" to the next line.
 *
 * The caret has no geometry of its own in a textarea, so the text before it is laid out in an
 * invisible mirror with the same box and font, and a marker at its end gives the line's position.
 */
export function scrollCaretIntoView(ta: HTMLTextAreaElement): void {
  // Nothing to scroll: the whole text fits (also in jsdom, which has no layout - unless a test stubs the sizes).
  if (ta.scrollHeight <= ta.clientHeight) return

  const style = getComputedStyle(ta)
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
  // Measured from the mirror's padding edge - the same origin as the field's scrollTop.
  const lineTop = marker.offsetTop
  const lineBottom = lineTop + marker.offsetHeight
  mirror.remove()

  const paddingTop = parseFloat(style.paddingTop) || 0
  const paddingBottom = parseFloat(style.paddingBottom) || 0
  if (lineTop - paddingTop < ta.scrollTop) {
    ta.scrollTop = lineTop - paddingTop
  } else if (lineBottom + paddingBottom > ta.scrollTop + ta.clientHeight) {
    ta.scrollTop = lineBottom + paddingBottom - ta.clientHeight
  }
}
