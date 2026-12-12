/**
 * The JSX runtime of the whole application (`jsxImportSource: "@typography/jsx"`
 * in vite.config.ts — an alias to this directory — and in tsconfig.app.json).
 *
 * React's own runtime with one addition: string children — of HTML elements
 * and components alike — go through `fixOrphans()`, so no one-letter Polish
 * word is ever left at the end of a line, in texts written in code and in data
 * from the API alike, without anyone remembering it. HTML set through
 * `dangerouslySetInnerHTML` (rich text from the API) is fixed between its tags.
 *
 * Not covered: text a library builds itself, with its own compiled JSX (it
 * imports `react/jsx-runtime` directly). Our text passed to a library component
 * IS covered — it is fixed here, as that component's children. `<Trans>` from
 * react-i18next builds its elements itself; translations are fixed by the
 * i18next post-processor in `src/i18n.ts` instead.
 */
import * as React from 'react/jsx-runtime'

import { withTypography } from './typographyProps'

export { Fragment } from 'react/jsx-runtime'
export type { JSX } from 'react/jsx-runtime'

export function jsx(type: Parameters<typeof React.jsx>[0], props: unknown, key?: string) {
  return React.jsx(type, withTypography(type, props), key)
}

export function jsxs(type: Parameters<typeof React.jsx>[0], props: unknown, key?: string) {
  return React.jsxs(type, withTypography(type, props), key)
}
