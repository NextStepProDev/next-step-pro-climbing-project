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
 *    runtime's reach.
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
