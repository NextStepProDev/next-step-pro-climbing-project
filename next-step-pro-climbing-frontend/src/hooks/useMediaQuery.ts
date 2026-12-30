import { useCallback, useSyncExternalStore } from 'react'

/**
 * Whether a CSS media query matches, kept live. For behaviour that cannot be expressed in CSS
 * (a JS animation loop that must not run at all), not for styling.
 *
 * useSyncExternalStore rather than useEffect + useState so the subscription and the read
 * cannot disagree: a change landing between render and effect is not missed.
 *
 * Falls back to `false` on the server and wherever matchMedia is missing (jsdom), so callers
 * phrase the query as the condition that ENABLES the extra behaviour.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    [query],
  )
  const read = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  return useSyncExternalStore(subscribe, read, () => false)
}
