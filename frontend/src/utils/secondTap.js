// The second tap of a double one. When a song starts, the player opens and the page moves: what is under the finger now
// is another song, a link or the key that stops the music. Nobody has seen it yet, so nobody has meant it.
const TOO_SOON_MS = 500 // the longest double click of Windows
const SAME_PLACE_PX = 40

let changedAt = -Infinity
let last = { x: Infinity, y: Infinity } // no tap yet, and no place is near to it

/** The page changes under the finger in this moment. */
export const expectSecondTap = () => {
  const now = () => { changedAt = performance.now() }
  now()
  // A slow phone shows it much later, and until then people tap again. This is after the next picture.
  requestAnimationFrame(() => setTimeout(now))
}

// A press of Enter is a click too, but without a place, and it is never dropped.
// The time of the finger and not of this call: a slow phone tells of a tap late.
const isSecondTap = ({ clientX: x, clientY: y, detail, timeStamp }) => (
  Boolean(detail) && timeStamp - changedAt < TOO_SOON_MS && Math.hypot(x - last.x, y - last.y) < SAME_PLACE_PX
)

/** Listens before all others. */
export const dropSecondTap = (event) => {
  if (isSecondTap(event)) {
    event.preventDefault()
    event.stopImmediatePropagation()
  } else last = { x: event.clientX, y: event.clientY }
}

const PRESSES = ['pointerdown', 'mousedown', 'touchstart']

/**
 * For the ref of a slider. It moves as soon as the mouse or the finger comes down, before there is a click. Listened to
 * by hand, because the touch events of React cannot stop the browser.
 */
export const guardSlider = (slider) => {
  const drop = (event) => {
    const { clientX, clientY } = event.changedTouches?.[0] || event
    if (!isSecondTap({ clientX, clientY, detail: 1, timeStamp: event.timeStamp })) return
    event.preventDefault()
    event.stopPropagation()
  }
  PRESSES.forEach((press) => slider.addEventListener(press, drop, { passive: false }))
  return () => PRESSES.forEach((press) => slider.removeEventListener(press, drop))
}
