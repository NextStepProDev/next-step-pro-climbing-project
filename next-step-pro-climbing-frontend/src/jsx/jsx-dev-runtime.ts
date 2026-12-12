/** The development counterpart of `jsx-runtime.ts` — see the comment there. */
import * as React from 'react/jsx-dev-runtime'

import { withTypography } from './typographyProps'

export { Fragment } from 'react/jsx-dev-runtime'
export type { JSX } from 'react/jsx-dev-runtime'

export function jsxDEV(
  type: Parameters<typeof React.jsxDEV>[0],
  props: unknown,
  key: string | undefined,
  isStatic: boolean,
  source?: React.JSXSource,
  self?: unknown,
) {
  return React.jsxDEV(type, withTypography(type, props), key, isStatic, source, self)
}
