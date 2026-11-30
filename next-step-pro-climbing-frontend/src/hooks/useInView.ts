import { useEffect, useRef, useState } from 'react'

/**
 * Returns a ref and a boolean that flips to true the first time the element
 * scrolls into view. Stays true afterwards (one-shot reveal).
 */
export function useInView<T extends HTMLElement = HTMLDivElement>(
  options: IntersectionObserverInit = { threshold: 0.25 }
) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  // Read once: callers pass a fresh object literal every render, which as a dependency would
  // tear the observer down and set it up again on each one.
  const [initialOptions] = useState(options)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true)
        observer.disconnect()
      }
    }, initialOptions)
    observer.observe(el)
    return () => observer.disconnect()
  }, [initialOptions])

  return { ref, inView }
}
