import { fixOrphans, fixOrphansInHtml } from '../utils/typography'

/**
 * Elements whose text is not prose: CSS or a script would break on a no-break
 * space, and code or preformatted text must stay exactly as written.
 */
const RAW_TEXT = new Set(['script', 'style', 'code', 'pre', 'kbd', 'samp', 'textarea'])

/**
 * Returns `props` with Polish typography applied to string children (see
 * `lib/typography.ts`). Components too, not only HTML elements: a library
 * component renders our text with its own compiled JSX, which this runtime does
 * not reach — `<Link href="/obozy">Obozy i wyjazdy</Link>` stayed unfixed in
 * the menu until components were covered. Returns the same object when nothing
 * changes, so most elements cost one `typeof` check.
 */
export function withTypography(type: unknown, props: unknown): unknown {
  if (typeof type === 'string' && RAW_TEXT.has(type)) return props
  if (props === null || typeof props !== 'object') return props

  // Rich text from the API arrives as HTML. Its text between tags gets the same
  // typography; an element with inner HTML has no children to look at.
  const inner = (props as { dangerouslySetInnerHTML?: { __html?: unknown } }).dangerouslySetInnerHTML
  if (inner && typeof inner.__html === 'string') {
    const html = fixOrphansInHtml(inner.__html)
    return html === inner.__html ? props : { ...props, dangerouslySetInnerHTML: { ...inner, __html: html } }
  }

  if (!('children' in props)) return props

  const children = (props as { children: unknown }).children
  if (typeof children === 'string') {
    const fixed = fixOrphans(children)
    return fixed === children ? props : { ...props, children: fixed }
  }
  if (Array.isArray(children)) {
    let changed = false
    const fixed = children.map((child: unknown) => {
      if (typeof child !== 'string') return child
      const text = fixOrphans(child)
      if (text !== child) changed = true
      return text
    })
    return changed ? { ...props, children: fixed } : props
  }
  return props
}
