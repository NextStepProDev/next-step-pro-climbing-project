/**
 * Polish typography: a one-letter word must not be left at the end of a line
 * ("zawieszka"). After a, i, o, u, w, z (any case) the ordinary space becomes a
 * no-break space, so the letter wraps together with the next word.
 *
 * You do not call this by hand. It runs on its own for:
 *  • every string child in our JSX, of HTML elements and components alike —
 *    the JSX runtime in `src/jsx/` (`jsxImportSource` in vite.config.ts and
 *    tsconfig.app.json), texts in code, translations and API data alike,
 *  • every translation, through an i18next post-processor (`src/i18n.ts`) —
 *    that also covers `<Trans>`, which builds its elements out of the
 *    runtime's reach,
 *  • HTML set through `dangerouslySetInnerHTML` (rich text from the API) —
 *    the runtime runs it through `fixOrphansInHtml()`.
 * Applying it twice changes nothing: after the first pass no ordinary space
 * follows a one-letter word.
 */

// Written as an escape on purpose: a literal no-break space is invisible in the
// source, and an editor that "cleans up whitespace" would silently turn it back
// into an ordinary one. A test checks the code point.
const NBSP = '\u00A0'

// The letter must start a word: preceded by the start of the string,
// whitespace (a no-break space included) or an opening bracket/quote. After it
// one or more ordinary whitespace characters — collapsed into a single NBSP,
// as the browser would collapse them into one space anyway. A trailing space
// at the end of the string counts too: "Obozy i " + <a>wyjazdy</a>.
const ORPHAN = /(?<=^|[\s(„"'«[–—-])([aiouwzAIOUWZ])[ \t\r\n]+/g

export function fixOrphans(text: string): string {
  // Fast path: most strings have no one-letter word at all.
  if (text.length < 2) return text
  return text.replace(ORPHAN, `$1${NBSP}`)
}

// A tag or a comment. split() with a capturing group puts them at odd indexes,
// so the even ones are exactly the text between tags.
const HTML_TAG = /(<!--[\s\S]*?-->|<[^>]*>)/
// Elements whose content is not prose: CSS or a script would break on a
// no-break space, and code or preformatted text must stay as written.
const RAW_HTML = /^<(\/?)(script|style|code|pre|kbd|samp|textarea)\b/i

/**
 * `fixOrphans()` for an HTML string — rich text from the API rendered through
 * `dangerouslySetInnerHTML`. Only the text between tags changes; tags,
 * attributes, comments and the content of code, pre, script and style stay
 * exactly as they were. The JSX runtime calls it on every such prop.
 */
export function fixOrphansInHtml(html: string): string {
  const parts = html.split(HTML_TAG)
  let raw = 0
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const tag = RAW_HTML.exec(parts[i])
      if (tag && !parts[i].endsWith('/>')) raw = Math.max(0, raw + (tag[1] ? -1 : 1))
    } else if (raw === 0) {
      // Editors write a no-break space as an entity; as the character it renders
      // the same, and a one-letter word after it is then seen as a word start.
      // Entity names are case-sensitive (`&NBSP;` is shown as typed), numbers not.
      parts[i] = fixOrphans(parts[i].replace(/&nbsp;|&#0*160;|&#[xX]0*[aA]0;/g, NBSP))
    }
  }
  return parts.join('')
}
