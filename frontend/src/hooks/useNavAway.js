import { useEffect } from 'react'

const MOVE = 12 // px in one direction. Less is a finger that only rests on the glass.
const NEAR_THE_END = 64 // px. Nothing more comes, so the way to another page is welcome.
const MUCH_TO_COME = 240 // px. On a page that ends soon the bar would only twitch.

/**
 * On a phone the navigation leaves while somebody scrolls down, so the songs have the whole screen.
 * A small move up brings it back, and so do the end of the page and another page.
 * This hook only says when, with data-nav-away on <html>. The movement is in frame.css.
 */
export default function useNavAway(pathname) {
  useEffect(() => {
    const root = document.documentElement
    let place = Math.max(0, window.scrollY)
    // The page also moves by itself: it makes room for the player, or Back returns to an old place.
    let isByHand = false

    const onPress = () => { isByHand = false }
    const onDrag = () => { isByHand = true }
    const onScroll = () => {
      const now = Math.max(0, window.scrollY) // an iPhone swings past the top
      if (Math.abs(now - place) < MOVE) return

      const isDown = now > place
      const left = root.scrollHeight - window.innerHeight - now
      place = now
      if (!isDown || left < NEAR_THE_END) root.removeAttribute('data-nav-away')
      else if (isByHand && left > MUCH_TO_COME) root.setAttribute('data-nav-away', '')
    }

    window.addEventListener('pointerdown', onPress)
    window.addEventListener('touchmove', onDrag, { passive: true })
    window.addEventListener('wheel', onDrag, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPress)
      window.removeEventListener('touchmove', onDrag)
      window.removeEventListener('wheel', onDrag)
      window.removeEventListener('scroll', onScroll)
      root.removeAttribute('data-nav-away')
    }
  }, [pathname])
}
