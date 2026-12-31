import { useEffect, useEffectEvent, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { isCalm } from '@/utils/motion'

/**
 * A new page starts at its top and comes in from just below.
 * Back and forward only show a page again: no movement, and the browser keeps the place.
 */
export default function usePageEnter() {
  const ref = useRef(null)
  const { pathname } = useLocation()
  const type = useNavigationType()

  // Only another path is another page. The search changes the address while somebody types.
  const enter = useEffectEvent(() => {
    if (type === 'POP') return
    window.scrollTo(0, 0)
    if (isCalm()) return
    ref.current?.animate?.(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  })

  useEffect(() => {
    enter()
  }, [pathname])

  return ref
}
