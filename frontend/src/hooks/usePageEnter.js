import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * A new page starts at its top and comes in from just below.
 * Back and forward only show a page again: no movement, and the browser keeps the place.
 */
export default function usePageEnter() {
  const ref = useRef(null)
  const { pathname } = useLocation()
  const type = useNavigationType()

  useEffect(() => {
    if (type === 'POP') return
    window.scrollTo(0, 0)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    ref.current?.animate?.(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [pathname, type])

  return ref
}
